//! Adresse publique des serveurs par playit.gg, quand la box n'ouvre pas leur port (`upnp`). L'agent tourne dans le launcher (bibliothèque
//! officielle `playit-agent-core`) : ni service système, ni port à ouvrir sur la box, et l'adresse
//! IP du joueur reste cachée. Le launcher est associé une fois au compte playit.gg du joueur (page
//! ouverte dans le navigateur) ; chaque serveur public reçoit un tunnel « Minecraft Java » dont
//! l'adresse (`….joinmc.link`) ne change plus d'un lancement à l'autre.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use playit_agent_core::network::origin_lookup::OriginLookup;
use playit_agent_core::playit_agent::{PlayitAgent, PlayitAgentSettings};
use playit_api_client::api::{
    AgentRunDataV1, AgentTunnelV1, ApiError, AssignedAgentCreate, ClaimAgentType, ClaimExchangeError, ClaimSetupError, ClaimSetupResponse, PortType, ReqClaimExchange,
    ReqClaimSetup, ReqTunnelsCreate, ReqTunnelsDelete, TunnelOriginCreate, TunnelType,
};
use playit_api_client::PlayitApi;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tauri_plugin_opener::OpenerExt;

use crate::game::Paths;

const API: &str = "https://api.playit.gg";
/// Clé de l'agent, dans un fichier lisible du seul joueur.
const SECRET_FILE: &str = "playit.secret";
/// Temps laissé au joueur pour valider l'association dans son navigateur.
const CLAIM_TIMEOUT: Duration = Duration::from_secs(600);
/// Fréquence de relecture des tunnels de l'agent pendant qu'il tourne.
const REFRESH: Duration = Duration::from_secs(30);
/// Le client de playit.gg n'a pas de délai : une API figée bloquerait « Démarrer ».
const CALL_TIMEOUT: Duration = Duration::from_secs(20);
/// Mesure de l'aller-retour par le tunnel, avant le démarrage du serveur.
const ROUND_TRIP_TIMEOUT: Duration = Duration::from_secs(8);

/// Tunnel d'un serveur et l'adresse à donner aux joueurs.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tunnel {
    pub id: String,
    pub address: String,
    /// Créé par le launcher : supprimé avec le serveur. Un tunnel fait à la main sur playit.gg et
    /// repris par le serveur reste sur le compte.
    #[serde(default)]
    pub owned: bool,
}

/// Appel à playit.gg borné par `CALL_TIMEOUT`, erreur en français.
async fn call<T, E: std::fmt::Debug>(request: impl std::future::Future<Output = Result<T, E>>) -> Result<T, String> {
    tokio::time::timeout(CALL_TIMEOUT, request)
        .await
        .map_err(|_| "playit.gg ne répond pas : réessaie dans un instant.".to_owned())?
        .map_err(refused)
}

fn secret_path(root: &Path) -> PathBuf {
    root.join("servers").join(SECRET_FILE)
}

pub fn secret(root: &Path) -> Option<String> {
    std::fs::read_to_string(secret_path(root)).ok().map(|text| text.trim().to_owned()).filter(|text| !text.is_empty())
}

fn save_secret(root: &Path, secret: &str) -> std::io::Result<()> {
    let path = secret_path(root);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    #[cfg(unix)]
    {
        use std::io::Write;
        use std::os::unix::fs::OpenOptionsExt;
        std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&path)?.write_all(secret.as_bytes())
    }
    #[cfg(not(unix))]
    std::fs::write(&path, secret)
}

fn refused(error: impl std::fmt::Debug) -> String {
    let detail = format!("{error:?}");
    if detail.contains("RequiresVerifiedAccount") {
        return "Vérifie l'adresse e-mail de ton compte playit.gg, puis réessaie.".into();
    }
    format!("playit.gg a refusé la demande ({detail}).")
}

/// Port local vers lequel pointe un tunnel (champ `local_port` de sa configuration).
fn local_port(tunnel: &AgentTunnelV1) -> Option<u16> {
    tunnel.agent_config.fields.iter().find(|field| field.name == "local_port").and_then(|field| field.value.trim().parse().ok())
}

/// Tunnel du serveur parmi ceux de l'agent : celui déjà noté s'il pointe toujours vers `port`,
/// sinon un tunnel Minecraft Java vers ce port (créé à la main sur playit.gg, par exemple).
fn find(data: &AgentRunDataV1, known: Option<&Tunnel>, port: u16) -> Option<Tunnel> {
    let points_here = |tunnel: &&AgentTunnelV1| local_port(tunnel) == Some(port) && tunnel.disabled_reason.is_none();
    let found = |tunnel: &AgentTunnelV1, owned: bool| Tunnel { id: tunnel.id.to_string(), address: tunnel.display_address.clone(), owned };
    known
        .and_then(|known| data.tunnels.iter().filter(points_here).find(|tunnel| tunnel.id.to_string() == known.id).map(|tunnel| found(tunnel, known.owned)))
        // Hors tunnels du launcher : celui d'un serveur supprimé reste listé le temps que playit.gg
        // l'efface, et un serveur neuf sur le même port le reprendrait.
        .or_else(|| {
            data.tunnels.iter().filter(points_here).find(|tunnel| tunnel.tunnel_type.as_deref() == Some("minecraft-java") && !made_by_launcher(&tunnel.name)).map(|tunnel| found(tunnel, false))
        })
}

/// Nom donné par `tunnel_name`.
fn made_by_launcher(name: &str) -> bool {
    name == "Clover" || name.starts_with("Clover ")
}

/// Nom du tunnel sur playit.gg : ASCII court, faute de quoi la création est refusée.
fn tunnel_name(name: &str) -> String {
    let ascii: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '-' | '_')).take(24).collect();
    let ascii = ascii.trim();
    if ascii.is_empty() { "Clover".into() } else { format!("Clover {ascii}") }
}

/// Tunnel prêt pour le serveur `name` qui écoute sur `port` : retrouvé, ou créé.
pub async fn ensure(secret: &str, name: &str, port: u16, known: Option<&Tunnel>) -> Result<Tunnel, String> {
    let api = PlayitApi::create(API.into(), Some(secret.into()));
    let data = call(api.v1_agents_rundata()).await?;
    if let Some(tunnel) = find(&data, known, port) {
        return Ok(tunnel);
    }
    // Port changé depuis : l'ancien tunnel du launcher ne sert plus.
    if let Some(known) = known.filter(|known| known.owned) {
        delete(secret, known).await;
    }
    // La route v1 refuse le corps de `ReqTunnelsCreateV1` (« failed to parse body », API au
    // 9 décembre 2026) : l'ancienne route, qui veut un agent déjà connecté (`Agent::open`).
    let request = || ReqTunnelsCreate {
        name: Some(tunnel_name(name)),
        tunnel_type: Some(TunnelType::MinecraftJava),
        port_type: PortType::Tcp,
        port_count: 1,
        origin: TunnelOriginCreate::Agent(AssignedAgentCreate { agent_id: data.agent_id, local_ip: [127, 0, 0, 1].into(), local_port: Some(port) }),
        enabled: true,
        alloc: None,
        firewall_id: None,
        proxy_protocol: None,
    };
    let mut attempt = 0;
    let created = loop {
        match call(api.tunnels_create(request())).await {
            // Version de l'agent pas encore connue de playit.gg juste après sa première connexion.
            Err(error) if error.contains("AgentVersionTooOld") && attempt < 15 => attempt += 1,
            // Création refusée (compte sans droit, quota de tunnels…) : un tunnel fait à la main sur
            // playit.gg vers ce port est repris au prochain démarrage par `find`.
            result => break result.map_err(|error| format!("{error} Tu peux aussi créer sur playit.gg un tunnel « Minecraft Java » vers 127.0.0.1:{port}, il sera repris au prochain démarrage."))?,
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    };
    // L'adresse est attribuée juste après la création.
    for _ in 0..20 {
        tokio::time::sleep(Duration::from_secs(1)).await;
        let data = call(api.v1_agents_rundata()).await?;
        if let Some(tunnel) = data.tunnels.iter().find(|tunnel| tunnel.id == created.id) {
            return Ok(Tunnel { id: tunnel.id.to_string(), address: tunnel.display_address.clone(), owned: true });
        }
    }
    Err("playit.gg n'a pas encore attribué d'adresse à ce serveur : relance-le dans un instant.".into())
}

/// Aller-retour d'un joueur proche du PC à travers le tunnel `address` : un écho écoute sur `port`
/// (serveur pas encore lancé) et playit.gg relaie jusqu'à lui. `None` sans mesure possible (port
/// pris, tunnel pas encore relayé, tunnel fait à la main vers une autre adresse que 127.0.0.1).
pub async fn round_trip(address: &str, port: u16) -> Option<Duration> {
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await.ok()?;
    let echo = async move {
        let (mut stream, _) = listener.accept().await?;
        let mut byte = [0];
        loop {
            stream.read_exact(&mut byte).await?;
            stream.write_all(&byte).await?;
        }
        #[allow(unreachable_code)]
        Ok::<(), std::io::Error>(())
    };
    let measure = async {
        let (host, port) = crate::status::target(address).await;
        let mut stream = tokio::net::TcpStream::connect((host.as_str(), port)).await.ok()?;
        let mut byte = [0];
        let mut best: Option<Duration> = None;
        // Le premier échange ouvre aussi le chemin jusqu'à l'agent : le meilleur des quatre.
        for _ in 0..4 {
            let sent = Instant::now();
            stream.write_all(&[1]).await.ok()?;
            stream.read_exact(&mut byte).await.ok()?;
            best = Some(best.map_or(sent.elapsed(), |best| best.min(sent.elapsed())));
        }
        best
    };
    tokio::pin!(echo);
    let measured = tokio::time::timeout(ROUND_TRIP_TIMEOUT, async {
        tokio::select! {
            measured = measure => (measured, false),
            _ = &mut echo => (None, true),
        }
    })
    .await;
    let (measured, echo_done) = measured.unwrap_or((None, false));
    // L'agent referme sa connexion le premier : le port du serveur ne reste pas en TIME_WAIT.
    if !echo_done {
        let _ = tokio::time::timeout(Duration::from_secs(1), echo).await;
    }
    measured
}

/// Supprime le tunnel d'un serveur supprimé ; sans conséquence s'il n'existe plus.
pub async fn delete(secret: &str, tunnel: &Tunnel) {
    let Ok(tunnel_id) = tunnel.id.parse() else { return };
    let api = PlayitApi::create(API.into(), Some(secret.into()));
    if let Err(error) = call(api.tunnels_delete(ReqTunnelsDelete { tunnel_id })).await {
        eprintln!("[serveurs] tunnel playit.gg non supprimé : {error}");
    }
}

#[derive(Default)]
struct Running {
    users: usize,
    lookup: Option<Arc<OriginLookup>>,
    stop: Option<Box<dyn FnOnce() + Send>>,
}

/// Agent playit.gg partagé par les serveurs publics lancés : démarré avec le premier, arrêté avec
/// le dernier.
#[derive(Default)]
pub struct Agent(tokio::sync::Mutex<Running>);

impl Agent {
    pub async fn acquire(&self, secret: &str) -> Result<(), String> {
        // Lu avant le verrou : un playit.gg lent ne retient pas l'arrêt des autres serveurs.
        let api = PlayitApi::create(API.into(), Some(secret.into()));
        let data = call(api.v1_agents_rundata()).await?;
        let mut running = self.0.lock().await;
        if let Some(lookup) = &running.lookup {
            // Agent déjà lancé : il apprend le tunnel du serveur qui arrive.
            lookup.update_from_run_data(&data).await;
        } else {
            let lookup = Arc::new(OriginLookup::default());
            lookup.update_from_run_data(&data).await;
            let settings = PlayitAgentSettings { api_url: API.into(), secret_key: secret.into(), tcp_settings: Default::default(), udp_settings: Default::default() };
            let agent = tokio::time::timeout(CALL_TIMEOUT, PlayitAgent::new(settings, lookup.clone()))
                .await
                .map_err(|_| "playit.gg ne répond pas : réessaie dans un instant.".to_owned())?
                .map_err(|error| format!("Connexion à playit.gg impossible ({error:?})."))?;
            let token = agent.cancellation_token();
            tauri::async_runtime::spawn(agent.run());
            let (refresh_token, refresh_lookup) = (token.clone(), lookup.clone());
            tauri::async_runtime::spawn(async move {
                loop {
                    tokio::select! {
                        () = refresh_token.cancelled() => break,
                        () = tokio::time::sleep(REFRESH) => {
                            if let Ok(data) = call(api.v1_agents_rundata()).await {
                                refresh_lookup.update_from_run_data(&data).await;
                            }
                        }
                    }
                }
            });
            running.lookup = Some(lookup);
            running.stop = Some(Box::new(move || token.cancel()));
        }
        running.users += 1;
        Ok(())
    }

    /// Agent lancé puis tunnel du serveur prêt (retrouvé ou créé), relais compris : l'agent doit
    /// s'être connecté pour que playit.gg accepte de créer un tunnel.
    pub async fn open(&self, secret: &str, name: &str, port: u16, known: Option<&Tunnel>) -> Result<Tunnel, String> {
        self.acquire(secret).await?;
        let tunnel = match ensure(secret, name, port, known).await {
            Ok(tunnel) => tunnel,
            Err(error) => {
                self.release().await;
                return Err(error);
            }
        };
        // Sans attendre la relecture périodique : le relais connaît tout de suite le tunnel neuf.
        let api = PlayitApi::create(API.into(), Some(secret.into()));
        if let (Ok(data), Some(lookup)) = (call(api.v1_agents_rundata()).await, self.0.lock().await.lookup.clone()) {
            lookup.update_from_run_data(&data).await;
        }
        Ok(tunnel)
    }

    pub async fn release(&self) {
        let mut running = self.0.lock().await;
        running.users = running.users.saturating_sub(1);
        if running.users == 0 {
            if let Some(stop) = running.stop.take() {
                stop();
            }
            running.lookup = None;
        }
    }
}

/// Le launcher est-il associé à un compte playit.gg ?
#[tauri::command]
pub fn playit_linked(app: AppHandle) -> Result<bool, String> {
    Ok(secret(&Paths::new(&app).map_err(|e| e.to_string())?.root).is_some())
}

/// Associe le launcher au compte playit.gg du joueur : la page de validation s'ouvre dans le
/// navigateur, la commande rend la main une fois l'association acceptée.
#[tauri::command]
pub async fn link_playit(app: AppHandle) -> Result<(), String> {
    let root = Paths::new(&app).map_err(|e| e.to_string())?.root;
    let code = claim_code();
    app.opener().open_url(format!("https://playit.gg/claim/{code}"), None::<&str>).map_err(|e| e.to_string())?;
    claim(&root, &code).await
}

/// Code d'association, dans l'adresse `https://playit.gg/claim/<code>` ouverte au joueur.
pub(crate) fn claim_code() -> String {
    format!("{:010x}", rand::random::<u64>() & 0xff_ffff_ffff)
}

/// Attend que le joueur valide le code sur playit.gg, puis enregistre la clé de l'agent.
pub(crate) async fn claim(root: &Path, code: &str) -> Result<(), String> {
    let api = PlayitApi::create(API.into(), None);
    let deadline = Instant::now() + CLAIM_TIMEOUT;
    let timed_out = || "L'association à playit.gg n'a pas été validée à temps : recommence.".to_owned();
    loop {
        let setup = ReqClaimSetup { code: code.to_owned(), agent_type: ClaimAgentType::SelfManaged, version: concat!("Clover Launcher ", env!("CARGO_PKG_VERSION")).into() };
        match tokio::time::timeout(CALL_TIMEOUT, api.claim_setup(setup)).await {
            Ok(Ok(ClaimSetupResponse::UserAccepted)) => break,
            Ok(Ok(ClaimSetupResponse::UserRejected)) => return Err("Association refusée sur playit.gg.".into()),
            Ok(Ok(_)) => {}
            Ok(Err(ApiError::Fail(ClaimSetupError::CodeExpired))) => return Err(timed_out()),
            Ok(Err(ApiError::Fail(error))) => return Err(refused(error)),
            // Réseau ou API momentanément indisponibles : on réessaie jusqu'au délai.
            Ok(Err(error)) => eprintln!("[playit] attente de l'association : {error:?}"),
            Err(_) => eprintln!("[playit] attente de l'association : pas de réponse"),
        }
        if Instant::now() > deadline {
            return Err(timed_out());
        }
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
    loop {
        match tokio::time::timeout(CALL_TIMEOUT, api.claim_exchange(ReqClaimExchange { code: code.to_owned() })).await {
            Ok(Ok(key)) => return save_secret(root, &key.secret_key).map_err(|e| format!("Clé playit.gg non enregistrée : {e}")),
            Ok(Err(ApiError::Fail(ClaimExchangeError::UserRejected))) => return Err("Association refusée sur playit.gg.".into()),
            Ok(Err(ApiError::Fail(ClaimExchangeError::CodeExpired))) => return Err(timed_out()),
            // Pas encore acceptée, réseau ou API momentanément indisponibles : on attend encore.
            _ if Instant::now() < deadline => tokio::time::sleep(Duration::from_secs(2)).await,
            _ => return Err(timed_out()),
        }
    }
}

/// Oublie l'association et supprime les tunnels créés par le launcher. playit.gg n'offre pas de
/// suppression de l'agent : le joueur le retire lui-même de son compte (page Agents).
#[tauri::command]
pub async fn unlink_playit(app: AppHandle, agent: State<'_, Agent>) -> Result<(), String> {
    if agent.0.lock().await.users > 0 {
        return Err("Arrête d'abord les serveurs publics.".into());
    }
    let root = Paths::new(&app).map_err(|e| e.to_string())?.root;
    if let Some(secret) = secret(&root) {
        for (mut server, _) in super::list(&root) {
            let Some(tunnel) = server.tunnel.take() else { continue };
            if tunnel.owned {
                delete(&secret, &tunnel).await;
            }
            super::write(&super::servers_dir(&root).join(&server.id), &server)?;
        }
    }
    match std::fs::remove_file(secret_path(&root)) {
        Err(error) if error.kind() != std::io::ErrorKind::NotFound => Err(error.to_string()),
        _ => Ok(()),
    }
}

/// Identifiants des tunnels de l'agent, pour vérifier une suppression.
#[cfg(test)]
pub(crate) async fn tunnel_ids(secret: &str) -> Result<Vec<String>, String> {
    let api = PlayitApi::create(API.into(), Some(secret.into()));
    Ok(call(api.v1_agents_rundata()).await?.tunnels.iter().map(|tunnel| tunnel.id.to_string()).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tunnel_names_stay_short_and_ascii() {
        assert_eq!(tunnel_name("Survie de Léa 🍀"), "Clover Survie de La");
        assert_eq!(tunnel_name("🍀"), "Clover");
        assert!(tunnel_name(&"a".repeat(100)).len() <= 31);
        for name in ["Survie de Léa 🍀", "🍀", "Clover"] {
            assert!(made_by_launcher(&tunnel_name(name)));
        }
        assert!(!made_by_launcher("Minecraft") && !made_by_launcher("Cloverfield"));
    }

    /// Mesure sans tunnel (l'adresse est l'écho lui-même) : le port reste libre pour le serveur.
    #[tokio::test]
    async fn measures_a_round_trip_and_frees_the_port() {
        let port = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap().local_addr().unwrap().port();
        let measured = round_trip(&format!("127.0.0.1:{port}"), port).await.expect("aller-retour mesuré");
        assert!(measured < Duration::from_millis(100), "{measured:?}");
        std::net::TcpListener::bind(("0.0.0.0", port)).expect("port libéré");
        assert_eq!(round_trip("127.0.0.1:1", port).await, None);
    }

    /// Vérifie le dialogue avec l'API réelle : un code neuf attend la visite du joueur.
    #[tokio::test]
    #[ignore = "réseau"]
    async fn a_fresh_claim_waits_for_the_player() {
        let api = PlayitApi::create(API.into(), None);
        let code = format!("{:010x}", rand::random::<u64>() & 0xff_ffff_ffff);
        let setup = ReqClaimSetup { code, agent_type: ClaimAgentType::SelfManaged, version: "Clover Launcher test".into() };
        assert_eq!(api.claim_setup(setup).await.unwrap(), ClaimSetupResponse::WaitingForUserVisit);
    }
}

