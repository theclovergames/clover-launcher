//! Serveur public annoncé au site avec son code d'invitation : les amis le voient dans leur liste
//! et le rejoignent en pair à pair sans taper le code. Redit avec le statut, chaque minute ; le
//! site l'oublie après 3 minutes sans nouvelle (launcher fermé).

use std::sync::Arc;

use tauri::{AppHandle, Manager};

use super::{p2p, Kind, Servers};
use crate::messages::site_request;
use crate::notifications::SiteTokens;
use crate::CurrentSession;

const UNAVAILABLE: &str = "Partage aux amis pas encore disponible.";

pub(super) enum Publisher {
    Launcher,
    World(Arc<CurrentSession>),
}

impl Publisher {
    fn session<'a>(&'a self, launcher: &'a CurrentSession) -> &'a CurrentSession {
        match self {
            Self::Launcher => launcher,
            Self::World(owner) => owner,
        }
    }
}

/// Annonce le serveur ouvert aux amis, ou retire l'annonce quand il n'y en a plus.
pub async fn publish<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let (current, tokens) = (app.state::<CurrentSession>(), app.state::<SiteTokens>());
    let servers = app.state::<Servers>();
    let mut announced = servers.announced.lock().await;
    let shared = servers.shared();
    // Retirer l'annonce avec le même compte, même après la fermeture du jeu.
    if let Some(previous) = announced.as_ref() {
        let same = shared.as_ref().is_some_and(|(_, _, next)| std::ptr::eq(previous.session(&current), next.session(&current)));
        if !same {
            let previous = announced.take().expect("annonce");
            site_request(previous.session(&current), &tokens, UNAVAILABLE, |http, base| http.delete(format!("{base}/api/launcher/hosting"))).await?;
        }
    }
    if let Some((code, info, owner)) = shared {
        let payload = announce(&code, &info, matches!(owner, Publisher::World(_)));
        site_request(owner.session(&current), &tokens, UNAVAILABLE, |http, base| http.post(format!("{base}/api/launcher/hosting")).json(&payload)).await?;
        *announced = Some(owner);
    }
    Ok(())
}

/// `publish` sans attendre : au lancement et à l'arrêt d'un serveur.
pub fn publish_later<R: tauri::Runtime>(app: &AppHandle<R>) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Err(error) = publish(&app).await {
            eprintln!("[serveurs] hébergement non annoncé : {error}");
        }
    });
}

/// Corps de `POST /api/launcher/hosting`, aux longueurs que le site accepte.
fn announce(code: &str, info: &p2p::Info, world: bool) -> serde_json::Value {
    let loader = match info.kind {
        Kind::Fabric => Some("fabric"),
        Kind::Forge => Some("forge"),
        Kind::NeoForge => Some("neoforge"),
        Kind::Vanilla | Kind::Paper => None,
    };
    let short = |text: &str| text.trim().chars().take(64).collect::<String>();
    serde_json::json!({
        "code": code,
        "name": short(&info.name),
        "minecraft": info.minecraft,
        "loader": loader,
        "modpack": info.modpack.as_deref().map(short).filter(|modpack| !modpack.is_empty()),
        "world": world,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn announces_the_loader_family_within_site_limits() {
        let info = p2p::Info { name: format!("  {}", "a".repeat(80)), kind: Kind::Fabric, minecraft: "1.21.1".into(), loader: Some("0.16.9".into()), modpack: Some(" ".into()) };
        let body = announce("7K2M9QXR", &info, false);
        assert_eq!(body["name"].as_str().unwrap().len(), 64);
        assert_eq!(body["loader"], "fabric");
        assert!(body["modpack"].is_null());
        assert_eq!(body["world"], false);
    }
}
