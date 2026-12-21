//! API locale du jeu lancé par le launcher, pour le mod Clover : port local pour rejoindre le
//! serveur d'un ami, monde solo ouvert aux amis et invitation par message, skins de la
//! bibliothèque et capes du compte à porter, acceptation des conditions, comptes du launcher. Amis et messages passent par le site, sans
//! le launcher (`Site.java` dans le mod). Une requête JSON par ligne sur 127.0.0.1, avec le jeton tiré au lancement de la partie. Il passe par la variable
//! `CLOVER_LAUNCHER` (`127.0.0.1:<port>:<jeton>`) : un argument se lirait dans la liste des processus.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};

use super::{hosting, p2p, Kind, Servers, World};
use crate::{auth, AppState, CurrentSession};

/// Une requête plus longue est refusée : la plus grande est un nom de monde.
const LINE_MAX: u64 = 4096;
const NAME_MAX: usize = 64;

#[derive(Default)]
pub struct Bridge {
    port: OnceLock<u16>,
    /// Jeton → partie lancée.
    games: Mutex<HashMap<String, Game>>,
    /// Connexion Microsoft demandée par le jeu : une seule à la fois, abandonnable.
    login: Mutex<Option<std::sync::Arc<tokio::sync::Notify>>>,
}

#[derive(Clone)]
struct Game {
    instance: String,
    minecraft: String,
    player: Player,
    pending: Option<Player>,
}

#[derive(Clone)]
struct Player {
    uuid: String,
    current: Arc<CurrentSession>,
}

impl Player {
    fn new(session: auth::Session) -> Self {
        Self { uuid: session.profile.uuid.clone(), current: Arc::new(CurrentSession(tokio::sync::Mutex::new(Some(session)), Default::default())) }
    }
}

#[derive(Deserialize)]
struct Request {
    token: String,
    /// UUID effectivement installé dans Minecraft, absent sur les anciens mods.
    player: Option<String>,
    #[serde(flatten)]
    command: Command,
}

#[derive(Deserialize)]
#[serde(tag = "cmd", rename_all = "lowercase")]
enum Command {
    Join { code: String },
    Host { port: u16, name: String },
    Unhost,
    /// Message d'invitation au monde ouvert, à l'ami `friend` (UUID).
    Invite { friend: String },
    Skins,
    /// Porte le skin `id` de la bibliothèque, cape inchangée.
    Skin { id: String },
    /// Capes du compte connecté, avec leur texture.
    Capes,
    /// Porte la cape `id` du compte, ou l'enlève (`None`), skin inchangé.
    Cape { id: Option<String> },
    /// Skin porté par le compte connecté (`null` : skin par défaut), pour l'aperçu des capes.
    Look,
    /// Version des conditions (CGU et confidentialité du site) acceptée par le compte connecté.
    Terms,
    /// Le compte connecté accepte la version `version` des conditions, dans le menu Clover.
    Accept { version: u32 },
    /// Version des règles du chat acceptée par le compte connecté, en jeu ou au launcher.
    Rules,
    /// Le compte connecté accepte la version `version` des règles du chat, en jeu.
    AcceptRules { version: u32 },
    /// Comptes Minecraft ajoutés au launcher, l'actif signalé.
    Accounts,
    /// Fenêtre du launcher au premier plan, pour y gérer ses comptes.
    Show,
    /// Ajoute un compte (connexion Microsoft dans le navigateur) ; le jeu garde le sien.
    Login,
    /// Prépare le compte de cette partie. Le mod confirme son installation par le champ `player`.
    Prepare { uuid: String },
    /// Ancien mod sans confirmation.
    Switch { uuid: String },
    /// Retire le compte `uuid` du launcher.
    Remove { uuid: String },
    /// Abandonne la connexion Microsoft en cours (`Login`).
    Cancel,
}

/// Acceptations des conditions et des règles du chat, par UUID de compte, dans `terms.json` à la
/// racine du launcher : le jeu et le launcher les partagent.
#[derive(Default, Deserialize, Serialize)]
struct Accepted {
    /// Version des conditions du menu Clover, 0 si pas encore acceptées.
    #[serde(default)]
    version: u32,
    /// Date de l'acceptation, en secondes Unix.
    at: u64,
    /// Version des règles du chat, 0 si pas encore acceptées.
    #[serde(default)]
    chat: u32,
}

const TERMS_FILE: &str = "terms.json";

fn accepted(root: &std::path::Path) -> HashMap<String, Accepted> {
    std::fs::read(root.join(TERMS_FILE)).ok().and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default()
}

/// Modifie l'acceptation de `uuid` dans `terms.json`, les autres comptes intacts.
fn accept(root: &std::path::Path, uuid: String, change: impl FnOnce(&mut Accepted)) -> Result<(), String> {
    let mut all = accepted(root);
    let entry = all.entry(uuid).or_default();
    change(entry);
    entry.at = crate::instances::now();
    let bytes = serde_json::to_vec_pretty(&all).map_err(|e| e.to_string())?;
    std::fs::write(root.join(TERMS_FILE), bytes).map_err(|e| e.to_string())
}

/// Version des règles du chat acceptée par le compte connecté (0 : jamais), pour le launcher.
#[tauri::command]
pub async fn chat_rules(app: AppHandle) -> Result<u32, String> {
    let uuid = account(&app).await?;
    Ok(accepted(&app.state::<AppState>().root).get(&uuid).map_or(0, |terms| terms.chat))
}

/// Le compte connecté accepte la version `version` des règles du chat, au launcher.
#[tauri::command]
pub async fn accept_chat_rules(app: AppHandle, version: u32) -> Result<(), String> {
    let uuid = account(&app).await?;
    accept(&app.state::<AppState>().root, uuid, |terms| terms.chat = terms.chat.max(version))
}

/// Compte du launcher, tel que le menu Clover le liste.
#[derive(Debug, PartialEq, Serialize)]
struct Account {
    uuid: String,
    name: String,
    active: bool,
}

fn accounts(stored: &crate::store::Stored) -> Vec<Account> {
    stored.accounts.iter().map(|account| Account { uuid: account.uuid.clone(), name: account.name.clone(), active: stored.active_account.as_deref() == Some(account.uuid.as_str()) }).collect()
}

/// Ouvre l'API sur un port libre de 127.0.0.1.
pub fn start(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let listener = match TcpListener::bind(("127.0.0.1", 0)).await {
            Ok(listener) => listener,
            Err(error) => return eprintln!("[bridge] API locale non ouverte : {error}"),
        };
        let Ok(address) = listener.local_addr() else { return };
        let _ = app.state::<Bridge>().port.set(address.port());
        while let Ok((stream, _)) = listener.accept().await {
            tauri::async_runtime::spawn(serve(app.clone(), stream));
        }
    });
}

impl Bridge {
    /// Valeur de `CLOVER_LAUNCHER` pour la partie de `instance` en `minecraft` ; `None` sans API.
    pub fn env(&self, instance: &str, minecraft: &str, session: &auth::Session) -> Option<String> {
        let port = self.port.get()?;
        let token = format!("{:032x}", rand::random::<u128>());
        let game = Game { instance: instance.to_owned(), minecraft: minecraft.to_owned(), player: Player::new(session.clone()), pending: None };
        self.games.lock().expect("bridge").insert(token.clone(), game);
        Some(format!("127.0.0.1:{port}:{token}"))
    }

    fn game(&self, token: &str, player: Option<&str>) -> Result<Game, String> {
        let mut games = self.games.lock().expect("bridge");
        let game = games.get_mut(token).ok_or("Jeton inconnu.")?;
        if let Some(uuid) = player {
            if game.pending.as_ref().is_some_and(|next| next.uuid == uuid) {
                game.player = game.pending.take().expect("compte préparé");
            } else if game.player.uuid != uuid {
                return Err("Le compte de cette partie a changé.".into());
            } else {
                // La file du mod a repris avec l'ancien UUID, Minecraft a refusé la bascule.
                game.pending = None;
            }
        }
        Ok(game.clone())
    }

    fn prepare(&self, token: &str, session: auth::Session, legacy: bool) -> Result<(), String> {
        let mut games = self.games.lock().expect("bridge");
        let game = games.get_mut(token).ok_or("Partie terminée.")?;
        if game.player.uuid == session.profile.uuid {
            // Session rechargée : même joueur, son monde partagé et ses invitations restent valides.
            if let Ok(mut current) = game.player.current.0.try_lock() {
                *current = Some(session);
            }
            game.pending = None;
        } else if legacy {
            game.player = Player::new(session);
            game.pending = None;
        } else {
            game.pending = Some(Player::new(session));
        }
        Ok(())
    }

    fn close(&self, instance: &str) {
        self.games.lock().expect("bridge").retain(|_, game| game.instance != instance);
    }

    fn uses(&self, uuid: &str) -> bool {
        self.games.lock().expect("bridge").values().any(|game| game.player.uuid == uuid || game.pending.as_ref().is_some_and(|p| p.uuid == uuid))
    }

    pub(crate) async fn update_profile(&self, profile: &auth::Profile) {
        let sessions: Vec<_> = self.games.lock().expect("bridge").values()
            .flat_map(|game| std::iter::once(&game.player).chain(&game.pending))
            .filter(|player| player.uuid == profile.uuid)
            .map(|player| player.current.clone()).collect();
        for session in sessions {
            session.update_profile(profile).await;
        }
    }
}

/// Partie de `instance` fermée : son jeton ne sert plus, son monde n'est plus ouvert aux amis.
pub fn game_closed(app: &AppHandle, instance: &str) {
    app.state::<Bridge>().close(instance);
    let servers = app.state::<Servers>();
    let mut world = servers.world.lock().expect("serveurs");
    if world.as_ref().is_some_and(|world| world.instance == instance) {
        *world = None;
        drop(world);
        hosting::publish_later(app);
    }
}

async fn serve(app: AppHandle, stream: TcpStream) {
    let (read, mut write) = stream.into_split();
    let mut lines = BufReader::new(read.take(LINE_MAX));
    let mut line = String::new();
    while matches!(lines.read_line(&mut line).await, Ok(1..)) {
        let reply = match answer(&app, &line).await {
            Ok(value) => serde_json::json!({ "ok": value }),
            Err(error) => serde_json::json!({ "error": error }),
        };
        line.clear();
        if write.write_all(format!("{reply}\n").as_bytes()).await.is_err() {
            break;
        }
    }
}

async fn answer(app: &AppHandle, line: &str) -> Result<Value, String> {
    let request: Request = serde_json::from_str(line).map_err(|_| "Requête invalide.".to_owned())?;
    let bridge = app.state::<Bridge>();
    let game = bridge.game(&request.token, request.player.as_deref())?;
    let current = &game.player.current;
    match request.command {
        Command::Join { code } => {
            let code = p2p::normalize(&code).ok_or("Code d'invitation invalide.")?;
            let port = app.state::<Servers>().guest(code).await?;
            Ok(format!("localhost:{port}").into())
        }
        Command::Host { port, name } => {
            if port == 0 {
                return Err("Port invalide.".into());
            }
            let name = Some(crate::messages::clean(&name, NAME_MAX, false)).filter(|name| !name.trim().is_empty()).unwrap_or_else(|| "Monde solo".into());
            let instance = crate::instances::resolve(&app.state::<AppState>().snapshot(), Some(&game.instance)).map_err(|e| e.to_string())?;
            let info = p2p::Info { name, kind: world_kind(instance.kind), minecraft: game.minecraft, loader: None, modpack: instance.modpack };
            let invite = p2p::Invite::new();
            let code = invite.code.clone();
            let host = p2p::host(invite, info.clone(), port);
            *app.state::<Servers>().world.lock().expect("serveurs") = Some(World { instance: game.instance, owner: current.clone(), code: code.clone(), info, _host: host });
            hosting::publish_later(app);
            Ok(code.into())
        }
        Command::Unhost => {
            app.state::<Servers>().world.lock().expect("serveurs").take_if(|world| world.instance == game.instance);
            hosting::publish_later(app);
            Ok(Value::Null)
        }
        Command::Invite { friend } => {
            let servers = app.state::<Servers>();
            let body = {
                let world = servers.world.lock().expect("serveurs");
                let world = world.as_ref().filter(|world| Arc::ptr_eq(&world.owner, current)).ok_or("Ouvre d'abord ton monde à tes amis.")?;
                invitation(&world.info.name, &world.code, &game.minecraft)
            };
            crate::messages::send_text(friend, body, None, current, &app.state::<crate::notifications::SiteTokens>()).await?;
            Ok(Value::Null)
        }
        Command::Skins => {
            let root = app.state::<AppState>().root.clone();
            let library = tauri::async_runtime::spawn_blocking(move || crate::skins::library(&root)).await.map_err(|e| e.to_string())?;
            Ok(serde_json::to_value(library).unwrap_or_default())
        }
        Command::Skin { id } => {
            let root = app.state::<AppState>().root.clone();
            let skin = tauri::async_runtime::spawn_blocking(move || crate::skins::library(&root).into_iter().find(|skin| skin.id == id))
                .await
                .map_err(|e| e.to_string())?
                .ok_or("Skin introuvable dans la bibliothèque.")?;
            let session = current.fresh().await.ok_or("Aucun compte connecté.")?;
            let cape = session.profile.capes.iter().find(|cape| cape.active).map(|cape| cape.id.clone());
            let updated = crate::skins::apply(&session, &skin.texture, &skin.model, cape.as_deref()).await.map_err(|e| e.to_string())?;
            appearance_changed(app, updated).await?;
            Ok(Value::Null)
        }
        Command::Capes => {
            let session = current.fresh().await.ok_or("Aucun compte connecté.")?;
            let mut capes = Vec::new();
            for cape in session.profile.capes {
                // Texture illisible : la cape reste choisissable, sans aperçu.
                let texture = crate::skins::texture(&cape.url).await.ok();
                capes.push(serde_json::json!({ "id": cape.id, "name": cape.name, "active": cape.active, "texture": texture }));
            }
            Ok(capes.into())
        }
        Command::Cape { id } => {
            let session = current.fresh().await.ok_or("Aucun compte connecté.")?;
            if id.as_ref().is_some_and(|id| !session.profile.capes.iter().any(|cape| &cape.id == id)) {
                return Err("Cape introuvable sur ce compte.".into());
            }
            let updated = crate::skins::set_cape(&session, id.as_deref()).await.map_err(|e| e.to_string())?;
            appearance_changed(app, updated).await?;
            Ok(Value::Null)
        }
        Command::Look => {
            let session = current.fresh().await.ok_or("Aucun compte connecté.")?;
            let Some(skin) = session.profile.skin else { return Ok(Value::Null) };
            let texture = crate::skins::texture(&skin.url).await.map_err(|e| e.to_string())?;
            Ok(serde_json::json!({ "texture": texture, "model": skin.model }))
        }
        Command::Terms => {
            let uuid = game.player.uuid;
            let root = app.state::<AppState>().root.clone();
            Ok(accepted(&root).get(&uuid).map_or(Value::Null, |terms| terms.version.into()))
        }
        Command::Accept { version } => {
            let uuid = game.player.uuid;
            accept(&app.state::<AppState>().root, uuid, |terms| terms.version = version)?;
            Ok(Value::Null)
        }
        Command::Rules => {
            let uuid = game.player.uuid;
            Ok(accepted(&app.state::<AppState>().root).get(&uuid).map_or(0, |terms| terms.chat).into())
        }
        Command::AcceptRules { version } => {
            let uuid = game.player.uuid;
            accept(&app.state::<AppState>().root, uuid, |terms| terms.chat = terms.chat.max(version))?;
            Ok(Value::Null)
        }
        Command::Accounts => Ok(serde_json::to_value(accounts(&app.state::<AppState>().snapshot())).unwrap_or_default()),
        Command::Show => {
            let window = app.get_webview_window("main").ok_or("Fenêtre du launcher introuvable.")?;
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
            Ok(Value::Null)
        }
        Command::Login => {
            // Une nouvelle demande remplace celle restée sans retour du navigateur.
            let cancel = std::sync::Arc::new(tokio::sync::Notify::new());
            if let Some(previous) = app.state::<Bridge>().login.lock().expect("connexion").replace(cancel.clone()) {
                previous.notify_one();
            }
            let profile = tokio::select! {
                result = crate::login(app.clone(), app.state(), app.state(), app.state(), app.state()) => result?,
                () = cancel.notified() => return Err("Connexion annulée.".into()),
            };
            let _ = app.emit("accounts-changed", ());
            Ok(serde_json::json!({ "uuid": profile.uuid, "name": profile.name }))
        }
        Command::Prepare { uuid } | Command::Switch { uuid } => {
            let switch = app.state::<crate::AccountSwitch>();
            let _guard = switch.0.lock().await;
            if !app.state::<AppState>().snapshot().accounts.iter().any(|a| a.uuid == uuid) {
                return Err("Compte introuvable.".into());
            }
            let session = auth::restore(&uuid).await.map_err(|e| e.to_string())?.filter(|s| s.profile.uuid == uuid).ok_or("Ce compte doit se reconnecter.")?;
            let running = app.state::<crate::game::games::Games>().find(&game.instance).filter(|g| g.running()).ok_or("Partie terminée.")?;
            running.console.protect(&session.minecraft_token);
            let reply = serde_json::json!({ "uuid": uuid, "name": session.profile.name, "token": session.minecraft_token });
            bridge.prepare(&request.token, session, request.player.is_none())?;
            Ok(reply)
        }
        Command::Cancel => {
            if let Some(login) = app.state::<Bridge>().login.lock().expect("connexion").take() {
                login.notify_one();
            }
            Ok(Value::Null)
        }
        Command::Remove { uuid } => {
            let switch = app.state::<crate::AccountSwitch>();
            let _guard = switch.0.lock().await;
            let state = app.state::<AppState>();
            if state.snapshot().active_account.as_deref() == Some(&uuid) || bridge.uses(&uuid) {
                return Err("Ce compte est utilisé par le launcher ou une partie.".into());
            }
            crate::forget_account(&state, &uuid)?;
            let _ = app.emit("accounts-changed", ());
            Ok(Value::Null)
        }
    }
}

async fn appearance_changed(app: &AppHandle, updated: auth::Session) -> Result<(), String> {
    let profile = crate::remember_profile(app, updated.profile).await?;
    if app.state::<AppState>().snapshot().active_account.as_deref() == Some(&profile.uuid) {
        let _ = app.emit("profile-changed", &profile);
    } else {
        let _ = app.emit("accounts-changed", ());
    }
    Ok(())
}

/// UUID du compte connecté, sans renouveler sa session.
async fn account(app: &AppHandle) -> Result<String, String> {
    let session = app.state::<crate::CurrentSession>();
    let uuid = session.0.lock().await.as_ref().map(|session| session.profile.uuid.clone());
    uuid.ok_or_else(|| "Aucun compte connecté.".into())
}

/// Message envoyé à l'ami invité : il voit déjà le monde dans sa liste, le code sert de secours.
fn invitation(world: &str, code: &str, minecraft: &str) -> String {
    let code = if code.len() == 8 { format!("{}-{}", &code[..4], &code[4..]) } else { code.to_owned() };
    format!("Je t'invite sur mon monde « {world} » ({minecraft}) : rejoins-moi depuis ta liste d'amis Clover, ou avec le code {code}.")
}

/// Le monde solo garde les mods de l'instance : l'ami rejoint avec le même loader (Clover tourne
/// sur Fabric ; Vanilla aussi, Fabric caché, sans mods côté serveur).
fn world_kind(kind: crate::instances::Kind) -> Kind {
    use crate::instances::Kind as Client;
    match kind {
        Client::Clover | Client::Fabric => Kind::Fabric,
        Client::Forge => Kind::Forge,
        Client::NeoForge => Kind::NeoForge,
        Client::Vanilla => Kind::Vanilla,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn only_the_game_that_applied_a_session_changes_player() {
        let session = |id: &str| crate::auth::Session {
            profile: crate::auth::Profile { uuid: id.into(), name: id.into(), skin: None, capes: vec![] },
            minecraft_token: String::new(),
            expires_at: u64::MAX,
        };
        let bridge = Bridge::default();
        bridge.port.set(1234).unwrap();
        let token = |id| bridge.env(id, "26.4", &session("a")).unwrap().rsplit(':').next().unwrap().to_owned();
        let first = token("first");
        let other = token("other");
        // Recharger le compte en jeu garde le même joueur, avec le jeton neuf.
        let before = bridge.game(&first, None).unwrap().player.current;
        let mut renewed = session("a");
        renewed.minecraft_token = "neuf".into();
        bridge.prepare(&first, renewed, false).unwrap();
        let reloaded = bridge.game(&first, Some("a")).unwrap().player.current;
        assert!(Arc::ptr_eq(&before, &reloaded));
        assert_eq!(reloaded.fresh().await.unwrap().minecraft_token, "neuf");
        bridge.prepare(&first, session("b"), false).unwrap();
        // Échec côté Java ou menu fermé pendant le chargement : A reste utilisable.
        assert_eq!(bridge.game(&first, Some("a")).unwrap().player.uuid, "a");
        assert!(!bridge.uses("b"));
        assert!(bridge.game(&first, Some("b")).is_err());
        bridge.prepare(&first, session("b"), false).unwrap();
        assert!(bridge.game(&other, Some("b")).is_err());
        let switched = bridge.game(&first, Some("b")).unwrap();
        assert_eq!(switched.player.current.fresh().await.unwrap().profile.uuid, "b");
        let mut profile = session("b").profile;
        profile.skin = Some(auth::SkinInfo { url: "texture-b".into(), model: "slim".into() });
        bridge.update_profile(&profile).await;
        assert_eq!(switched.player.current.fresh().await.unwrap().profile.skin.unwrap().url, "texture-b");
        assert!(bridge.game(&other, None).unwrap().player.current.fresh().await.unwrap().profile.skin.is_none());
        assert!(bridge.game(&first, Some("a")).is_err());
        assert_eq!(bridge.game(&other, None).unwrap().player.uuid, "a");
        bridge.close("first");
        assert!(bridge.prepare(&first, session("a"), false).is_err());
        assert!(bridge.game(&first, None).is_err());
    }

    #[test]
    fn requests_name_their_command() {
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"host","port":25565,"name":"Mon monde"}"#).unwrap();
        assert!(matches!(request.command, Command::Host { port: 25565, .. }));
        assert!(serde_json::from_str::<Request>(r#"{"token":"t","cmd":"rm"}"#).is_err());
        assert!(serde_json::from_str::<Request>(r#"{"cmd":"unhost"}"#).is_err());
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"accept","version":1}"#).unwrap();
        assert!(matches!(request.command, Command::Accept { version: 1 }));
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"acceptrules","version":2}"#).unwrap();
        assert!(matches!(request.command, Command::AcceptRules { version: 2 }));
        // Un `terms.json` d'avant les règles du chat se lit encore.
        let old: HashMap<String, Accepted> = serde_json::from_str(r#"{"u":{"version":1,"at":5}}"#).unwrap();
        assert_eq!((old["u"].version, old["u"].chat), (1, 0));
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"invite","friend":"u"}"#).unwrap();
        assert!(matches!(request.command, Command::Invite { friend } if friend == "u"));
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"skin","id":"a1"}"#).unwrap();
        assert!(matches!(request.command, Command::Skin { id } if id == "a1"));
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"cape","id":null}"#).unwrap();
        assert!(matches!(request.command, Command::Cape { id: None }));
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"accounts"}"#).unwrap();
        assert!(matches!(request.command, Command::Accounts));
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"switch","uuid":"b"}"#).unwrap();
        assert!(matches!(request.command, Command::Switch { uuid } if uuid == "b"));
        let request: Request = serde_json::from_str(r#"{"token":"t","cmd":"remove","uuid":"b"}"#).unwrap();
        assert!(matches!(request.command, Command::Remove { uuid } if uuid == "b"));
    }

    #[test]
    fn accounts_flag_the_active_one() {
        let account = |uuid: &str, name: &str| crate::store::AccountRef { uuid: uuid.into(), name: name.into(), skin_url: None };
        let stored = crate::store::Stored { accounts: vec![account("a", "Kim"), account("b", "Alt")], active_account: Some("b".into()), ..Default::default() };
        assert_eq!(accounts(&stored), [Account { uuid: "a".into(), name: "Kim".into(), active: false }, Account { uuid: "b".into(), name: "Alt".into(), active: true }]);
    }

    #[test]
    fn invitation_shows_the_code_in_two_halves() {
        assert_eq!(invitation("Ma base", "7K2M9QXR", "1.21.11"), "Je t'invite sur mon monde « Ma base » (1.21.11) : rejoins-moi depuis ta liste d'amis Clover, ou avec le code 7K2M-9QXR.");
    }
}
