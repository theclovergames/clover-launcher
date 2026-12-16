//! Serveurs Minecraft créés et lancés depuis le launcher, sur la machine du joueur : Vanilla,
//! Fabric, Paper, Forge ou NeoForge, ou le modpack Modrinth d'une instance. Chacun a son dossier `servers/<id>/` (mondes, `server.properties`, jar du
//! serveur) et sa fiche `clover-server.json`. Java vient des runtimes Mojang partagés avec le jeu,
//! la console reprend celle du jeu, avec une entrée pour taper des commandes. Un serveur public
//! est joint par la box, dont le launcher ouvre le port par UPnP (`upnp`) le temps qu'il tourne :
//! aucun service extérieur. Derrière une box sans UPnP, les amis le rejoignent en pair à pair avec
//! un code d'invitation (`p2p`), et par playit.gg (`tunnel`) si le joueur l'a associé.

mod awake;
pub mod files;
mod properties;
pub mod tunnel;
pub(crate) mod bridge;
pub(crate) mod hosting;
pub(crate) mod p2p;
mod upnp;

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use tokio::io::AsyncWriteExt;
use tokio::process::ChildStdin;

use crate::game::console::{self, Snapshot};
use crate::game::download::{self, Checksum, Download};
use crate::game::games::Games;
use crate::game::personal::ModLoader;
use crate::game::{content, forge, install, java, modrinth, GameError, Paths};
use crate::instances::{self, validate_version_id};
use crate::AppState;

const META: &str = "clover-server.json";
const FABRIC_META: &str = "https://meta.fabricmc.net/v2/versions";
const PAPER_FILL: &str = "https://fill.papermc.io/v3/projects/paper/versions";
const FIRST_PORT: u16 = 25565;
/// Vanilla et Fabric avant la 1.17 embarquent un log4j que `formatMsgNoLookups` ne protège pas de
/// Log4Shell (CVE-2021-44228) : Paper, qui a corrigé ses anciens builds, reste proposé pour elles.
const SAFE_VANILLA: [u64; 2] = [1, 17];
/// Temps laissé aux serveurs pour enregistrer leurs mondes quand le launcher se ferme.
const SHUTDOWN_GRACE: Duration = Duration::from_secs(30);
/// Fin de la sortie lue après l'arrêt du serveur (voir `launch::spawn`).
const OUTPUT_GRACE: Duration = Duration::from_secs(2);

/// Réglages Java d'Aikar (https://docs.papermc.io/paper/aikars-flags), ceux que Paper conseille :
/// G1 réglé pour des pauses courtes, la plupart des objets d'un tick mourant jeunes. Mémoire
/// réservée d'un bloc (`-Xms` = `-Xmx`) et touchée au démarrage : pas d'agrandissement en jeu.
fn java_flags(memory_mb: u64) -> Vec<String> {
    // Au-delà de 12 Go, Aikar agrandit la jeune génération et les régions.
    let large = memory_mb >= 12 * 1024;
    let (new_size, max_new, region, reserve, occupancy) = if large { (40, 50, 16, 15, 20) } else { (30, 40, 8, 20, 15) };
    let mut flags = vec![format!("-Xms{memory_mb}M"), format!("-Xmx{memory_mb}M")];
    flags.extend(
        [
            "-XX:+UseG1GC",
            "-XX:+ParallelRefProcEnabled",
            "-XX:MaxGCPauseMillis=200",
            "-XX:+UnlockExperimentalVMOptions",
            "-XX:+DisableExplicitGC",
            "-XX:+AlwaysPreTouch",
            "-XX:G1HeapWastePercent=5",
            "-XX:G1MixedGCCountTarget=4",
            "-XX:G1MixedGCLiveThresholdPercent=90",
            "-XX:G1RSetUpdatingPauseTimePercent=5",
            "-XX:SurvivorRatio=32",
            "-XX:+PerfDisableSharedMem",
            "-XX:MaxTenuringThreshold=1",
        ]
        .map(String::from),
    );
    flags.extend([
        format!("-XX:G1NewSizePercent={new_size}"),
        format!("-XX:G1MaxNewSizePercent={max_new}"),
        format!("-XX:G1HeapRegionSize={region}M"),
        format!("-XX:G1ReservePercent={reserve}"),
        format!("-XX:InitiatingHeapOccupancyPercent={occupancy}"),
    ]);
    flags
}

/// Mods Fabric côté serveur qui ne changent rien au jeu : Lithium (tick du monde, IA, collisions),
/// FerriteCore (mémoire) et Krypton (pile réseau : moins de CPU par paquet, compression plus
/// rapide). Installés à la création quand ils existent pour la version, sans dépendance requise.
const PERFORMANCE_MODS: [&str; 3] = ["lithium", "ferrite-core", "krypton"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Vanilla,
    Fabric,
    Paper,
    Forge,
    NeoForge,
}

impl Kind {
    /// Jar lancé par `java -jar` ; Forge et NeoForge démarrent par leur fichier d'arguments
    /// (`forge_arguments`). Le lanceur Fabric télécharge lui-même le serveur Vanilla en `server.jar`.
    fn jar(self) -> Option<&'static str> {
        match self {
            Self::Fabric => Some("fabric-server-launch.jar"),
            Self::Vanilla | Self::Paper => Some("server.jar"),
            Self::Forge | Self::NeoForge => None,
        }
    }

    fn flavor(self) -> Option<forge::Flavor> {
        match self {
            Self::Forge => Some(forge::Flavor::Forge),
            Self::NeoForge => Some(forge::Flavor::NeoForge),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Server {
    pub id: String,
    pub name: String,
    pub kind: Kind,
    pub minecraft: String,
    /// Version du loader Fabric, ou build de Paper installé.
    pub loader: Option<String>,
    pub memory_mb: u64,
    /// Ouvert à Internet pendant qu'il tourne.
    pub public: bool,
    pub tunnel: Option<tunnel::Tunnel>,
    /// Code d'invitation pour le rejoindre en pair à pair, créé au premier besoin.
    #[serde(default)]
    pub invite: Option<p2p::Invite>,
    /// Projet Modrinth du modpack installé sur le serveur : l'instance qui le rejoint doit l'avoir.
    #[serde(default)]
    pub modpack: Option<String>,
}

/// Serveur tel que l'affiche l'interface.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerEntry {
    #[serde(flatten)]
    server: Server,
    port: u16,
    running: bool,
    /// Accès par Internet du serveur public lancé.
    route: Option<Route>,
}

/// Accès par Internet d'un serveur public lancé : la box (UPnP), ou quand elle n'ouvre pas le port,
/// un code d'invitation en pair à pair et l'adresse playit.gg si le joueur l'a associé.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Route {
    address: Option<String>,
    code: Option<String>,
    direct: bool,
    /// Aller-retour mesuré par le tunnel playit.gg au démarrage, en millisecondes.
    latency_ms: Option<u64>,
    /// Fiche annoncée aux amis avec le code (`hosting`).
    #[serde(skip)]
    info: Option<p2p::Info>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInput {
    name: String,
    kind: Kind,
    minecraft: String,
    /// Loader Fabric choisi ; le dernier stable sinon.
    loader: Option<String>,
    memory_mb: u64,
    /// CLUF de Minecraft accepté par le joueur : sans lui, le serveur refuse de démarrer.
    eula: bool,
    /// Mods d'optimisation (`PERFORMANCE_MODS`) pour un serveur Fabric.
    #[serde(default)]
    optimize: bool,
    /// Instance d'un modpack Modrinth : le serveur reçoit la même version du pack (version de
    /// Minecraft, loader et mods côté serveur), et `kind`, `minecraft` et `loader` sont ignorés.
    #[serde(default)]
    modpack_instance: Option<String>,
}

/// Étape de la création d'un serveur, pour l'interface.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    step: &'static str,
    done: usize,
    total: usize,
}

/// Fin d'un serveur, pour l'interface.
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Exited {
    server: String,
    code: Option<i32>,
}

/// Serveurs lancés : console et processus (`Games`, comme les parties), entrée de leur console.
#[derive(Default)]
pub struct Servers {
    games: Games,
    stdin: tokio::sync::Mutex<std::collections::HashMap<String, ChildStdin>>,
    /// Serveurs en cours d'installation ou de démarrage.
    busy: std::sync::Mutex<std::collections::HashSet<String>>,
    /// Machine gardée éveillée tant qu'un serveur tourne.
    awake: awake::Awake,
    /// Accès par Internet des serveurs publics lancés.
    routes: std::sync::Mutex<std::collections::HashMap<String, Route>>,
    /// Serveurs d'amis rejoints en pair à pair, par code : ouverts jusqu'à la fermeture du launcher.
    guests: tokio::sync::Mutex<std::collections::HashMap<String, p2p::Guest>>,
    /// Monde solo ouvert aux amis depuis le jeu (`bridge`), tant que la partie dure.
    world: std::sync::Mutex<Option<World>>,
    announced: tokio::sync::Mutex<Option<hosting::Publisher>>,
}

pub(crate) struct World {
    pub instance: String,
    pub owner: std::sync::Arc<crate::CurrentSession>,
    pub code: String,
    pub info: p2p::Info,
    /// Ouvert tant que la valeur vit.
    pub _host: p2p::Host,
}

impl Servers {
    fn claim(&self, id: &str) -> bool {
        !self.games.find(id).is_some_and(|game| game.running()) && self.busy.lock().expect("serveurs").insert(id.to_owned())
    }

    fn release(&self, id: &str) {
        self.busy.lock().expect("serveurs").remove(id);
    }

    fn running(&self, id: &str) -> bool {
        self.games.find(id).is_some_and(|game| game.running()) || self.busy.lock().expect("serveurs").contains(id)
    }

    /// Code et fiche d'un serveur public lancé, annoncés aux amis.
    // shortcut: un seul serveur annoncé (le site n'en garde qu'un) ; à revoir si les amis doivent en voir plusieurs.
    fn shared(&self) -> Option<(String, p2p::Info, hosting::Publisher)> {
        let server = self.routes.lock().expect("serveurs").values().find_map(|route| Some((route.code.clone()?, route.info.clone()?, hosting::Publisher::Launcher)));
        server.or_else(|| self.world.lock().expect("serveurs").as_ref().map(|world| (world.code.clone(), world.info.clone(), hosting::Publisher::World(world.owner.clone()))))
    }

    /// Port local du serveur d'ami `code` (déjà normalisé), ouvert au premier appel.
    pub(crate) async fn guest(&self, code: String) -> Result<u16, String> {
        let mut guests = self.guests.lock().await;
        if let Some(guest) = guests.get(&code) {
            return Ok(guest.port);
        }
        let guest = p2p::join(code.clone()).await?;
        let port = guest.port;
        guests.insert(code, guest);
        Ok(port)
    }

    /// `localhost:<port>` d'un serveur d'ami rejoint en pair à pair.
    pub fn is_guest_address(&self, address: &str) -> bool {
        let address = address.trim().to_ascii_lowercase();
        self.guests.try_lock().is_ok_and(|guests| guests.values().any(|guest| address == format!("localhost:{}", guest.port)))
    }

    async fn send(&self, id: &str, line: &str) -> Result<(), String> {
        let mut stdin = self.stdin.lock().await;
        let input = stdin.get_mut(id).ok_or("Ce serveur n'est pas lancé.")?;
        input.write_all(format!("{line}\n").as_bytes()).await.map_err(|e| e.to_string())?;
        input.flush().await.map_err(|e| e.to_string())
    }
}

fn validate_id(id: &str) -> Result<(), String> {
    match id.strip_prefix("server-") {
        Some(tail) if tail.len() == 32 && tail.bytes().all(|c| c.is_ascii_hexdigit()) => Ok(()),
        _ => Err("Identifiant de serveur invalide.".into()),
    }
}

fn servers_dir(root: &Path) -> PathBuf {
    root.join("servers")
}

fn root<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    Ok(Paths::new(app).map_err(|e| e.to_string())?.root)
}

/// Dossier d'un serveur existant.
fn dir<R: tauri::Runtime>(app: &AppHandle<R>, id: &str) -> Result<PathBuf, String> {
    validate_id(id)?;
    Ok(servers_dir(&root(app)?).join(id))
}

fn read(dir: &Path) -> Result<Server, String> {
    let bytes = std::fs::read(dir.join(META)).map_err(|_| "Serveur introuvable.".to_owned())?;
    serde_json::from_slice(&bytes).map_err(|e| format!("Fiche du serveur illisible : {e}"))
}

fn write(dir: &Path, server: &Server) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(server).map_err(|e| e.to_string())?;
    // Fiche coupée en pleine écriture = serveur disparu de la liste : copie puis renommage.
    let partial = dir.join(format!("{META}.part"));
    std::fs::write(&partial, bytes).and_then(|()| std::fs::rename(&partial, dir.join(META))).map_err(|e| e.to_string())
}

fn read_properties(dir: &Path) -> String {
    std::fs::read_to_string(dir.join("server.properties")).unwrap_or_default()
}

fn port(dir: &Path) -> u16 {
    properties::get(&read_properties(dir), "server-port").and_then(|port| port.trim().parse().ok()).unwrap_or(FIRST_PORT)
}

fn list(root: &Path) -> Vec<(Server, u16)> {
    let mut servers: Vec<_> = std::fs::read_dir(servers_dir(root))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| validate_id(&entry.file_name().to_string_lossy()).is_ok())
        .filter_map(|entry| read(&entry.path()).ok().map(|server| (server, port(&entry.path()))))
        .collect();
    servers.sort_by_key(|(server, _)| server.name.to_lowercase());
    servers
}

/// Premier port libre à partir de 25565, hors de ceux des autres serveurs (même arrêtés).
fn free_port(taken: &[u16]) -> u16 {
    (FIRST_PORT..u16::MAX)
        .find(|port| !taken.contains(port) && std::net::TcpListener::bind(("0.0.0.0", *port)).is_ok())
        .unwrap_or(FIRST_PORT)
}

fn validate(input: &ServerInput) -> Result<(), String> {
    let name = input.name.trim();
    if name.is_empty() || name.chars().count() > 64 || name.chars().any(char::is_control) {
        return Err("Choisis un nom de 1 à 64 caractères.".into());
    }
    if !input.eula {
        return Err("Il faut accepter le CLUF de Minecraft pour créer un serveur.".into());
    }
    if !(512..=65_536).contains(&input.memory_mb) {
        return Err("Mémoire du serveur invalide.".into());
    }
    if input.modpack_instance.is_none() {
        validate_version(input.kind, &input.minecraft, input.loader.as_deref())?;
    }
    Ok(())
}

fn validate_version(kind: Kind, minecraft: &str, loader: Option<&str>) -> Result<(), String> {
    validate_version_id(minecraft).map_err(|e| e.to_string())?;
    if kind != Kind::Paper && forge::numeric(minecraft) < SAFE_VANILLA.to_vec() {
        return Err("Avant la 1.17, choisis Paper : les autres serveurs de ces versions ne sont pas protégés contre la faille Log4Shell.".into());
    }
    if let Some(loader) = loader {
        validate_version_id(loader).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Arguments qui lancent Forge et NeoForge, lus dans le `run.sh` que pose leur installateur :
/// `@libraries/…/unix_args.txt` (`win_args.txt` sous Windows). `None` s'ils ne sont pas installés.
fn forge_arguments(dir: &Path) -> Option<String> {
    let script = std::fs::read_to_string(dir.join("run.sh")).ok()?;
    let unix = script.split_whitespace().find(|word| word.starts_with("@libraries/") && word.ends_with("/unix_args.txt"))?;
    let file = if cfg!(windows) { unix.replace("/unix_args.txt", "/win_args.txt") } else { unix.to_owned() };
    // Chemin écrit par l'installateur, vérifié : il reste dans le dossier du serveur.
    let relative = Path::new(&file[1..]);
    (relative.components().all(|part| matches!(part, std::path::Component::Normal(_))) && dir.join(relative).is_file()).then_some(file)
}

/// Arguments après ceux de Java : le jar, ou le fichier d'arguments de Forge et NeoForge.
fn launch_arguments(dir: &Path, kind: Kind) -> Result<Vec<String>, String> {
    let mut arguments = match kind.jar() {
        Some(jar) => vec!["-jar".to_owned(), jar.to_owned()],
        None => vec![forge_arguments(dir).ok_or("Installation du serveur incomplète : recrée-le.")?],
    };
    arguments.push("nogui".into());
    Ok(arguments)
}

#[derive(Deserialize)]
struct FabricInstaller {
    version: String,
    stable: bool,
}

#[derive(Deserialize)]
struct PaperBuild {
    id: u64,
    channel: String,
    downloads: std::collections::HashMap<String, PaperDownload>,
}

#[derive(Deserialize)]
struct PaperDownload {
    url: String,
    size: u64,
    checksums: PaperChecksums,
}

#[derive(Deserialize)]
struct PaperChecksums {
    sha256: String,
}

/// Installe le serveur dans `dir` (jar téléchargé, ou installateur de Forge et NeoForge lancé avec
/// `java`) ; renvoie la version du loader installée.
async fn install_jar(http: &reqwest::Client, paths: &Paths, dir: &Path, kind: Kind, minecraft: &str, loader: Option<String>, java: &Path) -> Result<Option<String>, GameError> {
    let path = dir.join(kind.jar().unwrap_or("server.jar"));
    match kind {
        Kind::Vanilla => {
            let vanilla = install::vanilla_json(http, paths, minecraft).await?;
            let server = vanilla
                .downloads
                .and_then(|downloads| downloads.server)
                .ok_or_else(|| GameError::Refused(format!("Mojang ne publie pas de serveur pour Minecraft {minecraft}.")))?;
            download::ensure(http, &Download { url: server.url, path, checksum: server.sha1.map(Checksum::Sha1), size: server.size, executable: false }).await?;
            Ok(None)
        }
        Kind::Fabric => {
            let loader = match loader {
                Some(loader) => loader,
                None => crate::instances::loaders(&paths.root, minecraft)
                    .await?
                    .into_iter()
                    .next()
                    .ok_or_else(|| GameError::Refused(format!("Fabric n'existe pas pour Minecraft {minecraft}.")))?,
            };
            let installers: Vec<FabricInstaller> = http.get(format!("{FABRIC_META}/installer")).send().await?.error_for_status()?.json().await?;
            let installer = installers.into_iter().find(|installer| installer.stable).ok_or_else(|| GameError::InvalidVersion("installateur Fabric introuvable".into()))?;
            validate_version_id(&installer.version)?;
            // Jar fabriqué à la demande par Fabric : pas d'empreinte publiée, HTTPS seul.
            let url = format!("{FABRIC_META}/loader/{minecraft}/{loader}/{}/server/jar", installer.version);
            download::ensure(http, &Download { url, path, checksum: None, size: None, executable: false }).await?;
            Ok(Some(loader))
        }
        Kind::Paper => {
            let response = http.get(format!("{PAPER_FILL}/{minecraft}/builds")).send().await?;
            if response.status() == reqwest::StatusCode::NOT_FOUND {
                return Err(GameError::Refused(format!("Paper n'existe pas pour Minecraft {minecraft}.")));
            }
            let mut builds: Vec<PaperBuild> = response.error_for_status()?.json().await?;
            // Le dernier build stable, sinon le dernier tout court.
            builds.sort_by_key(|build| std::cmp::Reverse(build.id));
            let index = builds.iter().position(|build| build.channel == "STABLE").unwrap_or(0);
            let (id, file) = (index < builds.len())
                .then(|| builds.swap_remove(index))
                .and_then(|mut build| build.downloads.remove("server:default").map(|file| (build.id, file)))
                .ok_or_else(|| GameError::Refused(format!("Paper n'a pas encore de build pour Minecraft {minecraft}.")))?;
            download::ensure(http, &Download { url: file.url, path, checksum: Some(Checksum::Sha256(file.checksums.sha256)), size: Some(file.size), executable: false }).await?;
            Ok(Some(id.to_string()))
        }
        Kind::Forge | Kind::NeoForge => {
            let flavor = kind.flavor().expect("Forge ou NeoForge");
            let loader = match loader {
                Some(loader) => loader,
                None => forge::versions(http, &paths.root, flavor, minecraft)
                    .await?
                    .into_iter()
                    .next()
                    .ok_or_else(|| GameError::Refused(format!("{} n'existe pas pour Minecraft {minecraft}.", flavor.label())))?,
            };
            let installer = forge::installer(http, paths, flavor, minecraft, &loader).await?;
            let output = tokio::process::Command::new(java)
                .arg("-jar")
                .arg(&installer)
                .arg("--installServer")
                .arg(dir)
                .current_dir(dir)
                .stdin(Stdio::null())
                .output()
                .await
                .map_err(GameError::Spawn)?;
            // Journal de l'installateur, posé à côté du serveur.
            for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
                if entry.file_name().to_string_lossy().ends_with("installer.jar.log") {
                    let _ = std::fs::remove_file(entry.path());
                }
            }
            if !output.status.success() || forge_arguments(dir).is_none() {
                let text = String::from_utf8_lossy(&output.stdout);
                let tail: Vec<&str> = text.lines().rev().take(3).collect();
                return Err(GameError::Refused(format!("L'installation de {} {loader} a échoué : {}", flavor.label(), tail.into_iter().rev().collect::<Vec<_>>().join(" "))));
            }
            Ok(Some(loader))
        }
    }
}

/// Installe `PERFORMANCE_MODS` dans `mods/` : ceux publiés pour `minecraft` sans dépendance requise.
async fn install_performance_mods(http: &reqwest::Client, dir: &Path, minecraft: &str, on_progress: &(dyn Fn(usize, usize) + Sync)) -> Result<(), GameError> {
    let mut downloads = Vec::new();
    for project in PERFORMANCE_MODS {
        let version = match modrinth::compatible_version(http, project, &["fabric"], Some(minecraft)).await {
            Ok(Some(version)) if !version.dependencies.iter().any(|dependency| dependency.dependency_type == "required") => version,
            // Pas encore publié pour cette version : le serveur s'en passe.
            Ok(_) => continue,
            Err(error) => {
                eprintln!("[serveurs] {project} ignoré : {error}");
                continue;
            }
        };
        let Some(file) = version.primary_file() else { continue };
        let name = Path::new(&file.filename).file_name().map(|name| name.to_string_lossy().into_owned()).filter(|name| name.ends_with(".jar"));
        let (Some(name), Some(sha512)) = (name, file.hashes.get("sha512")) else { continue };
        downloads.push(Download { url: file.url.clone(), path: dir.join("mods").join(name), checksum: Some(Checksum::Sha512(sha512.clone())), size: Some(file.size), executable: false });
    }
    download::download_all(http, downloads, on_progress).await
}

/// Java demandé par la version (runtimes Mojang du launcher), installé au besoin.
async fn java_for(http: &reqwest::Client, paths: &Paths, minecraft: &str, on_progress: &(dyn Fn(usize, usize) + Sync)) -> Result<PathBuf, GameError> {
    let vanilla = install::vanilla_json(http, paths, minecraft).await?;
    let component = vanilla.java_version.as_ref().map_or(install::LEGACY_JAVA, |java| java.component.as_str());
    // Pas de Java 16 natif sur Mac Apple Silicon : Java 17 natif plutôt que Java 16 par Rosetta. Java 8
    // (anciens Paper) n'existe qu'en Intel : `java::install` le prend, Rosetta 2 le fait tourner.
    let component = if component == "java-runtime-alpha" && cfg!(all(target_os = "macos", target_arch = "aarch64")) { "java-runtime-gamma" } else { component };
    java::install(http, &paths.runtimes, component, on_progress).await
}

/// Modpack d'une instance à installer sur le serveur : archive, index et projet Modrinth.
struct Pack {
    archive: PathBuf,
    index: content::Index,
    project: String,
}

/// Télécharge la version du modpack installée dans l'instance `instance`.
async fn fetch_pack(http: &reqwest::Client, paths: &Paths, stored: &crate::store::Stored, instance: &str) -> Result<Pack, String> {
    let instance = instances::resolve(stored, Some(instance)).map_err(|e| e.to_string())?;
    let project = instance.modpack.clone().ok_or("Cette instance ne vient pas d'un modpack Modrinth.")?;
    let loader = match instance.kind {
        instances::Kind::Fabric => ModLoader::Fabric,
        instances::Kind::Forge => ModLoader::Forge,
        instances::Kind::NeoForge => ModLoader::NeoForge,
        _ => return Err("Les serveurs prennent les modpacks Fabric, Forge et NeoForge.".into()),
    };
    let minecraft = instance.minecraft.clone().ok_or("Instance sans version de Minecraft.")?;
    let mods = instances::paths(Paths::from_root(paths.root.clone()), &instance).map_err(|e| e.to_string())?.personal_mods;
    let version = content::installed_pack_version(http, &project, &minecraft, loader, &mods).await.map_err(|e| e.to_string())?;
    let (archive, index) = content::fetch_modpack(http, &project, Some(&version), Some(loader), &paths.root.join("downloads").join("modpacks")).await.map_err(|e| e.to_string())?;
    Ok(Pack { archive, index, project })
}

#[tauri::command]
pub fn list_servers<R: tauri::Runtime>(app: AppHandle<R>, servers: State<'_, Servers>) -> Result<Vec<ServerEntry>, String> {
    Ok(list(&root(&app)?).into_iter().map(|(server, port)| ServerEntry { running: servers.running(&server.id), route: servers.routes.lock().expect("serveurs").get(&server.id).cloned(), server, port }).collect())
}

/// Crée le serveur et installe son jar, son Java, et ses mods (modpack ou optimisation). Un échec
/// ne laisse rien derrière lui. Les étapes sont annoncées par `server-create-progress`.
#[tauri::command]
pub async fn create_server<R: tauri::Runtime>(input: ServerInput, app: AppHandle<R>, state: State<'_, AppState>) -> Result<String, String> {
    validate(&input)?;
    let paths = Paths::new(&app).map_err(|e| e.to_string())?;
    let http = download::client();
    let progress = |step: &'static str| {
        let app = app.clone();
        move |done: usize, total: usize| {
            let _ = app.emit("server-create-progress", Progress { step, done, total });
        }
    };
    progress("Préparation")(0, 0);
    let pack = match &input.modpack_instance {
        Some(instance) => Some(fetch_pack(&http, &paths, &state.snapshot(), instance).await?),
        None => None,
    };
    let result = async {
        let (kind, minecraft, loader) = match &pack {
            Some(pack) => {
                let (minecraft, loader, version) = pack.index.versions().map_err(|e| e.to_string())?;
                let kind = match loader {
                    ModLoader::Fabric => Kind::Fabric,
                    ModLoader::Forge => Kind::Forge,
                    ModLoader::NeoForge => Kind::NeoForge,
                };
                validate_version(kind, &minecraft, Some(&version))?;
                (kind, minecraft, Some(version))
            }
            None => (input.kind, input.minecraft.clone(), input.loader.clone()),
        };
        let taken: Vec<u16> = list(&paths.root).into_iter().map(|(_, port)| port).collect();
        let id = format!("server-{:032x}", rand::random::<u128>());
        let dir = servers_dir(&paths.root).join(&id);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let installed = async {
            let java = java_for(&http, &paths, &minecraft, &progress("Installation de Java")).await.map_err(|e| e.to_string())?;
            progress("Installation du serveur")(0, 0);
            let loader = install_jar(&http, &paths, &dir, kind, &minecraft, loader, &java).await.map_err(|e| e.to_string())?;
            if let Some(pack) = &pack {
                content::install_server_pack(&http, &pack.archive, &pack.index, &dir, &progress("Mods du modpack")).await.map_err(|e| e.to_string())?;
            } else if input.optimize && kind == Kind::Fabric {
                install_performance_mods(&http, &dir, &minecraft, &progress("Mods d'optimisation")).await.map_err(|e| e.to_string())?;
            }
            let name = input.name.trim().to_owned();
            std::fs::write(dir.join("eula.txt"), "# CLUF de Minecraft (https://aka.ms/MinecraftEULA) accepté dans le Clover Launcher\neula=true\n").map_err(|e| e.to_string())?;
            let defaults = [
                ("server-port".to_owned(), free_port(&taken).to_string()),
                ("motd".to_owned(), properties::escape(&name)),
                // Écriture des régions sans attendre le disque : sinon chaque sauvegarde automatique
                // fige le tick (Paper le fait déjà de lui-même).
                ("sync-chunk-writes".to_owned(), "false".to_owned()),
                // Liste blanche active par défaut depuis Minecraft 26.3 : vide, elle refuserait même
                // le créateur. Le code d'invitation suffit à filtrer les joueurs.
                ("white-list".to_owned(), "false".to_owned()),
            ];
            std::fs::write(dir.join("server.properties"), properties::update(&read_properties(&dir), &defaults)).map_err(|e| e.to_string())?;
            let modpack = pack.as_ref().map(|pack| pack.project.clone());
            write(&dir, &Server { id: id.clone(), name, kind, minecraft: minecraft.clone(), loader, memory_mb: input.memory_mb, public: false, tunnel: None, invite: None, modpack })
        }
        .await;
        if let Err(error) = installed {
            let _ = std::fs::remove_dir_all(&dir);
            return Err(error);
        }
        Ok(id)
    }
    .await;
    if let Some(pack) = pack {
        let _ = std::fs::remove_file(pack.archive);
    }
    result
}

#[tauri::command]
pub async fn start_server<R: tauri::Runtime>(id: String, app: AppHandle<R>) -> Result<(), String> {
    let dir = dir(&app, &id)?;
    let servers = app.state::<Servers>();
    if !servers.claim(&id) {
        return Err("Ce serveur est déjà lancé.".into());
    }
    let result = start(&app, &dir, &id).await;
    servers.release(&id);
    result
}

async fn start<R: tauri::Runtime>(app: &AppHandle<R>, dir: &Path, id: &str) -> Result<(), String> {
    let paths = Paths::new(app).map_err(|e| e.to_string())?;
    let mut server = read(dir)?;
    let java = java_for(&download::client(), &paths, &server.minecraft, &|_, _| {}).await.map_err(|e| e.to_string())?;
    let port = port(dir);
    let arguments = launch_arguments(dir, server.kind)?;
    // Accès par Internet prêt avant le serveur : un refus n'en laisse aucun tourner.
    let mut relayed = false;
    let mut mapping = None;
    let mut hosted = None;
    if server.public {
        // Code d'invitation toujours ouvert : les amis du launcher rejoignent en pair à pair, même
        // quand la box ouvre le port.
        let invite = match &server.invite {
            Some(invite) => invite.clone(),
            None => {
                let invite = p2p::Invite::new();
                server.invite = Some(invite.clone());
                write(dir, &server)?;
                invite
            }
        };
        let info = p2p::Info { name: server.name.clone(), kind: server.kind, minecraft: server.minecraft.clone(), loader: server.loader.clone(), modpack: server.modpack.clone() };
        hosted = Some(p2p::host(invite.clone(), info.clone(), port));
        let mut route = Route { address: None, code: Some(invite.code), direct: false, latency_ms: None, info: Some(info) };
        match upnp::open(port).await {
            Ok(opened) => {
                route.address = Some(opened.address.clone());
                route.direct = true;
                mapping = Some(opened);
            }
            Err(direct) => {
                eprintln!("[serveurs] port {port} non ouvert par la box : {direct}");
                // playit.gg en plus, pour les joueurs sans le launcher.
                if let Some(secret) = tunnel::secret(&paths.root) {
                    let agent = app.state::<tunnel::Agent>();
                    match agent.open(&secret, &server.name, port, server.tunnel.as_ref()).await {
                        Ok(tunnel) => {
                            relayed = true;
                            if server.tunnel.as_ref() != Some(&tunnel) {
                                server.tunnel = Some(tunnel.clone());
                                if let Err(error) = write(dir, &server) {
                                    eprintln!("[serveurs] tunnel playit.gg non enregistré : {error}");
                                }
                            }
                            let latency = tunnel::round_trip(&tunnel.address, port).await;
                            route.latency_ms = latency.map(|latency| latency.as_millis() as u64);
                            route.address = Some(tunnel.address);
                        }
                        Err(error) => eprintln!("[serveurs] tunnel playit.gg indisponible : {error}"),
                    }
                }
            }
        }
        app.state::<Servers>().routes.lock().expect("serveurs").insert(id.to_owned(), route);
    }

    let spawned = tokio::process::Command::new(&java)
        .args(java_flags(server.memory_mb))
        // Log4Shell sur les 1.17 à 1.18.0 (les plus anciennes sont refusées à la création).
        .arg("-Dlog4j2.formatMsgNoLookups=true")
        .args(arguments)
        .current_dir(dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn();
    let mut child = match spawned {
        Ok(child) => child,
        Err(error) => {
            app.state::<Servers>().routes.lock().expect("serveurs").remove(id);
            drop(hosted);
            if relayed {
                app.state::<tunnel::Agent>().release().await;
            }
            if let Some(mapping) = mapping {
                mapping.close().await;
            }
            // « Bad CPU type » : Java 8 pour Intel sans Rosetta 2 sur un Mac Apple Silicon.
            if error.raw_os_error() == Some(86) {
                return Err("Ce serveur a besoin de Rosetta 2 : installe-le (commande « softwareupdate --install-rosetta »), puis relance-le.".into());
            }
            return Err(GameError::Spawn(error).to_string());
        }
    };
    let (Some(stdin), Some(stdout), Some(stderr)) = (child.stdin.take(), child.stdout.take(), child.stderr.take()) else {
        unreachable!("entrées et sorties du serveur redirigées juste au-dessus");
    };
    let servers = app.state::<Servers>();
    servers.stdin.lock().await.insert(id.to_owned(), stdin);
    let game = servers.games.get(id);
    game.start(child.id(), dir.to_owned());
    servers.awake.acquire();
    if server.public {
        hosting::publish_later(app);
    }

    let (app, id) = (app.clone(), id.to_owned());
    tauri::async_runtime::spawn(async move {
        let capture = console::capture(&game.console, stdout, stderr, std::io::sink());
        tokio::pin!(capture);
        let mut captured = false;
        let code = loop {
            tokio::select! {
                () = &mut capture, if !captured => captured = true,
                status = child.wait() => break status.ok().and_then(|status| status.code()),
                () = game.killed() => {
                    eprintln!("[serveurs] arrêt forcé de {id}");
                    let _ = child.start_kill();
                }
            }
        };
        if !captured {
            let _ = tokio::time::timeout(OUTPUT_GRACE, capture).await;
        }
        let servers = app.state::<Servers>();
        servers.stdin.lock().await.remove(&id);
        servers.awake.release();
        let shared = servers.routes.lock().expect("serveurs").remove(&id).is_some_and(|route| route.code.is_some());
        drop(hosted);
        if shared {
            hosting::publish_later(&app);
        }
        game.finish(code);
        if relayed {
            app.state::<tunnel::Agent>().release().await;
        }
        if let Some(mapping) = mapping {
            mapping.close().await;
        }
        let _ = app.emit("server-exited", Exited { server: id, code });
    });
    Ok(())
}

/// « Arrêter » envoie `stop` (le serveur enregistre ses mondes) ; `force` coupe le processus.
#[tauri::command]
pub async fn stop_server(id: String, force: bool, servers: State<'_, Servers>) -> Result<(), String> {
    validate_id(&id)?;
    if force {
        servers.games.find(&id).ok_or("Ce serveur n'est pas lancé.")?.kill();
        return Ok(());
    }
    servers.send(&id, "stop").await
}

/// Commande tapée dans la console du serveur (sans `/`, comme dans la console du jeu).
#[tauri::command]
pub async fn server_command(id: String, command: String, servers: State<'_, Servers>) -> Result<(), String> {
    validate_id(&id)?;
    let command = command.trim();
    if command.is_empty() || command.len() > 32_767 || command.contains(['\n', '\r']) {
        return Err("Commande invalide.".into());
    }
    servers.send(&id, command.strip_prefix('/').unwrap_or(command)).await
}

#[tauri::command]
pub fn server_console(id: String, after: u64, servers: State<'_, Servers>) -> Snapshot {
    servers.games.snapshot(&id, after)
}

#[tauri::command]
pub fn server_properties<R: tauri::Runtime>(id: String, app: AppHandle<R>) -> Result<Vec<(String, String)>, String> {
    Ok(properties::parse(&read_properties(&dir(&app, &id)?)))
}

/// Enregistre des propriétés, serveur arrêté : il réécrit son fichier en s'arrêtant.
#[tauri::command]
pub fn save_server_properties<R: tauri::Runtime>(id: String, values: Vec<(String, String)>, app: AppHandle<R>, servers: State<'_, Servers>) -> Result<(), String> {
    let dir = dir(&app, &id)?;
    if servers.running(&id) {
        return Err("Arrête le serveur avant de modifier ses propriétés.".into());
    }
    properties::validate(&values)?;
    if let Some((_, port)) = values.iter().find(|(key, _)| key == "server-port") {
        port.trim().parse::<u16>().ok().filter(|port| *port > 0).ok_or("Port invalide.")?;
    }
    let text = properties::update(&read_properties(&dir), &values);
    std::fs::write(dir.join("server.properties"), text).map_err(|e| e.to_string())
}

/// Nom, mémoire et accès public, serveur arrêté.
#[tauri::command]
pub fn update_server<R: tauri::Runtime>(id: String, name: String, memory_mb: u64, public: bool, app: AppHandle<R>, servers: State<'_, Servers>) -> Result<(), String> {
    let dir = dir(&app, &id)?;
    if servers.running(&id) {
        return Err("Arrête le serveur avant de modifier ses réglages.".into());
    }
    let mut server = read(&dir)?;
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 64 || name.chars().any(char::is_control) {
        return Err("Choisis un nom de 1 à 64 caractères.".into());
    }
    if !(512..=65_536).contains(&memory_mb) {
        return Err("Mémoire du serveur invalide.".into());
    }
    server.name = name.to_owned();
    server.memory_mb = memory_mb;
    server.public = public;
    write(&dir, &server)
}

/// Met le dossier du serveur à la corbeille et supprime son tunnel playit.gg.
#[tauri::command]
pub async fn delete_server<R: tauri::Runtime>(id: String, app: AppHandle<R>, servers: State<'_, Servers>) -> Result<(), String> {
    let dir = dir(&app, &id)?;
    // Réservé pendant la suppression : un démarrage ne peut pas s'y glisser.
    if !servers.claim(&id) {
        return Err("Arrête le serveur avant de le supprimer.".into());
    }
    let result = async {
        let server = read(&dir)?;
        if let (Some(tunnel), Some(secret)) = (server.tunnel.as_ref().filter(|tunnel| tunnel.owned), tunnel::secret(&root(&app)?)) {
            tunnel::delete(&secret, tunnel).await;
        }
        tauri::async_runtime::spawn_blocking(move || trash::delete(&dir))
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| format!("Impossible de mettre le dossier du serveur à la corbeille : {e}"))
    }
    .await;
    servers.release(&id);
    result
}

/// Adresse d'un serveur du launcher : `localhost:<port>` ou son adresse playit.gg.
pub fn is_own_address(root: &Path, address: &str) -> bool {
    let address = address.trim().to_ascii_lowercase();
    list(root).iter().any(|(server, port)| address == format!("localhost:{port}") || server.tunnel.as_ref().is_some_and(|tunnel| tunnel.address.eq_ignore_ascii_case(&address)))
}

/// Adresse de la machine sur le réseau local, pour les joueurs connectés à la même box. Le système
/// choisit l'interface d'une route vers Internet ; aucun paquet n'est envoyé (UDP sans envoi).
#[tauri::command]
pub fn lan_address() -> Option<String> {
    let socket = std::net::UdpSocket::bind(("0.0.0.0", 0)).ok()?;
    socket.connect(("192.0.2.1", 9)).ok()?;
    let ip = socket.local_addr().ok()?.ip();
    (!ip.is_loopback() && !ip.is_unspecified()).then(|| ip.to_string())
}

/// Instance qui rejoint un serveur, et l'adresse à lui donner.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Join {
    instance: String,
    address: String,
}

/// Rang d'une instance pour rejoindre un serveur `kind` (plus petit = meilleur), `None` si elle ne
/// peut pas le rejoindre. Un client Fabric entre sur un serveur Vanilla ; l'inverse aussi tant que le
/// serveur n'a que des mods côté serveur (ceux d'optimisation, ou un serveur Forge sans modpack) :
/// l'instance Vanilla créée au nom du serveur est ainsi retrouvée au clic suivant.
fn join_rank(server: Kind, instance: instances::Kind) -> Option<u8> {
    use instances::Kind as Client;
    match (server, instance) {
        (Kind::Fabric, Client::Fabric) | (Kind::Forge, Client::Forge) | (Kind::NeoForge, Client::NeoForge) | (Kind::Vanilla | Kind::Paper, Client::Vanilla) => Some(0),
        (Kind::Vanilla | Kind::Paper, Client::Fabric) => Some(1),
        (Kind::Fabric | Kind::Forge | Kind::NeoForge, Client::Vanilla) => Some(2),
        _ => None,
    }
}

/// Instance pour rejoindre le serveur : la plus adaptée de même version Minecraft (celle de son
/// modpack s'il en a un), sinon une nouvelle à son nom. Le serveur est ajouté à sa liste Multijoueur.
#[tauri::command]
pub async fn prepare_join<R: tauri::Runtime>(id: String, app: AppHandle<R>, state: State<'_, AppState>) -> Result<Join, String> {
    let dir = dir(&app, &id)?;
    let server = read(&dir)?;
    let address = format!("localhost:{}", port(&dir));
    let info = p2p::Info { name: server.name, kind: server.kind, minecraft: server.minecraft, loader: server.loader, modpack: server.modpack };
    join_with(&app, &state, &info, address).await
}

/// Rejoint le serveur d'un ami par son code d'invitation : connexion en pair à pair, puis instance
/// choisie comme pour un serveur du launcher.
#[tauri::command]
pub async fn join_code<R: tauri::Runtime>(code: String, app: AppHandle<R>, state: State<'_, AppState>) -> Result<Join, String> {
    let code = p2p::normalize(&code).ok_or("Un code d'invitation a 8 lettres ou chiffres.")?;
    let info = p2p::info(&code).await?.ok_or("Ce serveur n'est pas lancé, ou ce code n'existe pas.")?;
    let port = app.state::<Servers>().guest(code).await?;
    join_with(&app, &state, &info, format!("localhost:{port}")).await
}

async fn join_with<R: tauri::Runtime>(app: &AppHandle<R>, state: &AppState, server: &p2p::Info, address: String) -> Result<Join, String> {
    let stored = state.snapshot();
    let found = stored
        .instances
        .iter()
        .filter(|instance| instance.minecraft.as_deref() == Some(server.minecraft.as_str()))
        .filter(|instance| server.modpack.is_none() || instance.modpack == server.modpack)
        .filter_map(|instance| join_rank(server.kind, instance.kind).map(|rank| (rank, std::cmp::Reverse(instance.last_played), instance)))
        .min_by_key(|(rank, played, _)| (*rank, *played))
        .map(|(_, _, instance)| instance.clone());
    let instance = match found {
        Some(instance) => instance,
        None if server.modpack.is_some() => return Err("Installe ce modpack dans une instance (Découvrir) pour rejoindre ce serveur.".into()),
        None => {
            let (kind, loader) = if server.kind == Kind::Fabric { (instances::Kind::Fabric, server.loader.clone()) } else { (instances::Kind::Vanilla, None) };
            let mut input = instances::InstanceInput { name: server.name.clone(), kind, minecraft: Some(server.minecraft.clone()), loader, separate: true, memory_mb: None, clover_mod: false };
            instances::validate_input(&state.root, &mut input).await.map_err(|e| e.to_string())?;
            let instance = instances::Instance {
                id: format!("instance-{:032x}", rand::random::<u128>()),
                name: input.name,
                kind,
                minecraft: input.minecraft,
                loader: input.loader,
                separate: true,
                ..instances::Instance::builtin()
            };
            let created = instance.clone();
            state.update(|stored| stored.instances.push(created))?;
            instance
        }
    };
    let game = instances::paths(Paths::new(app).map_err(|e| e.to_string())?, &instance).map_err(|e| e.to_string())?.game;
    std::fs::create_dir_all(&game).map_err(|e| e.to_string())?;
    // Liste illisible ou jeu qui la réécrit : la partie se lance quand même, par Quick Play.
    if let Err(error) = crate::game::servers_dat::add(&game.join("servers.dat"), &server.name, &address) {
        eprintln!("[serveurs] {} non ajouté à la liste Multijoueur : {error}", server.name);
    }
    Ok(Join { instance: instance.id, address })
}

#[tauri::command]
pub fn open_server_folder<R: tauri::Runtime>(id: String, app: AppHandle<R>) -> Result<(), String> {
    let dir = dir(&app, &id)?;
    app.opener().open_path(dir.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Chaque serveur lancé reçoit `stop` et a le temps d'enregistrer ses mondes, puis ceux qui
/// tournent encore sont coupés. Avant une mise à jour du launcher, et à sa fermeture.
pub async fn stop_all<R: tauri::Runtime>(app: &AppHandle<R>) {
    let servers = app.state::<Servers>();
    let running = servers.games.running();
    if running.is_empty() {
        return;
    }
    for id in &running {
        let _ = servers.send(id, "stop").await;
    }
    let deadline = tokio::time::Instant::now() + SHUTDOWN_GRACE;
    while servers.games.any_running() && tokio::time::Instant::now() < deadline {
        tokio::time::sleep(Duration::from_millis(200)).await;
    }
    for id in servers.games.running() {
        if let Some(game) = servers.games.find(&id) {
            game.kill();
        }
    }
    tokio::time::sleep(OUTPUT_GRACE).await;
}

/// Fermeture du launcher (`RunEvent::Exit`, hors du runtime asynchrone).
pub fn shutdown<R: tauri::Runtime>(app: &AppHandle<R>) {
    tauri::async_runtime::block_on(stop_all(app));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_ids_are_checked_before_touching_the_disk() {
        assert!(validate_id(&format!("server-{:032x}", 7u128)).is_ok());
        assert!(validate_id("server-../../etc").is_err());
        assert!(validate_id("instance-0123").is_err());
    }

    #[test]
    fn creation_needs_the_eula_and_a_sane_name() {
        let input = |name: &str, eula: bool| ServerInput { name: name.into(), kind: Kind::Vanilla, minecraft: "1.21.11".into(), loader: None, memory_mb: 2048, eula, optimize: false, modpack_instance: None };
        assert!(validate(&input("Survie", true)).is_ok());
        assert!(validate(&ServerInput { minecraft: "26.1".into(), ..input("Survie", true) }).is_ok());
        // Log4Shell : Vanilla et Fabric avant la 1.17 sont refusés, Paper reste possible.
        assert!(validate(&ServerInput { minecraft: "1.16.5".into(), ..input("Survie", true) }).is_err());
        assert!(validate(&ServerInput { minecraft: "1.16.5".into(), kind: Kind::Paper, ..input("Survie", true) }).is_ok());
        assert!(validate(&input("Survie", false)).is_err());
        assert!(validate(&input("  ", true)).is_err());
        assert!(validate(&ServerInput { minecraft: "../1.21".into(), ..input("Survie", true) }).is_err());
    }

    #[test]
    fn a_new_server_skips_the_ports_of_the_others() {
        let port = free_port(&[25565, 25566]);
        assert!(port >= 25567);
    }

    /// Télécharge les trois serveurs et leur Java dans `CLOVER_SERVERS_TEST_ROOT`.
    #[tokio::test]
    #[ignore = "réseau, plusieurs centaines de Mo"]
    async fn installs_every_kind() {
        let root = PathBuf::from(std::env::var("CLOVER_SERVERS_TEST_ROOT").expect("CLOVER_SERVERS_TEST_ROOT"));
        let paths = Paths::from_root(root.clone());
        let http = download::client();
        let java = java_for(&http, &paths, "1.21.11", &|_, _| {}).await.unwrap();
        println!("{}", java.display());
        for kind in [Kind::Vanilla, Kind::Fabric, Kind::Paper, Kind::Forge, Kind::NeoForge] {
            let dir = root.join(format!("{kind:?}"));
            std::fs::create_dir_all(&dir).unwrap();
            let loader = install_jar(&http, &paths, &dir, kind, "1.21.11", None, &java).await.unwrap();
            assert_eq!(loader.is_some(), kind != Kind::Vanilla);
            assert!(launch_arguments(&dir, kind).is_ok(), "{kind:?}");
            if kind == Kind::Fabric {
                install_performance_mods(&http, &dir, "1.21.11", &|_, _| {}).await.unwrap();
                println!("{:?}", std::fs::read_dir(dir.join("mods")).unwrap().flatten().map(|entry| entry.file_name()).collect::<Vec<_>>());
            }
        }
    }

    /// Serveur d'un vrai modpack Fabric (Cobblemon) : loader de l'index, mods côté serveur seulement.
    #[tokio::test]
    #[ignore = "réseau, plusieurs centaines de Mo"]
    async fn installs_a_modpack_server() {
        let root = PathBuf::from(std::env::var("CLOVER_SERVERS_TEST_ROOT").expect("CLOVER_SERVERS_TEST_ROOT"));
        let paths = Paths::from_root(root.clone());
        let http = download::client();
        let (archive, index) = content::fetch_modpack(&http, "cobblemon-fabric", None, Some(ModLoader::Fabric), &root.join("downloads")).await.unwrap();
        let (minecraft, loader, version) = index.versions().unwrap();
        assert_eq!(loader, ModLoader::Fabric);
        let dir = root.join("Modpack");
        std::fs::create_dir_all(&dir).unwrap();
        let java = java_for(&http, &paths, &minecraft, &|_, _| {}).await.unwrap();
        install_jar(&http, &paths, &dir, Kind::Fabric, &minecraft, Some(version), &java).await.unwrap();
        content::install_server_pack(&http, &archive, &index, &dir, &|_, _| {}).await.unwrap();
        let mods: Vec<_> = std::fs::read_dir(dir.join("mods")).unwrap().flatten().map(|entry| entry.file_name().to_string_lossy().into_owned()).collect();
        println!("Minecraft {minecraft}, {} mods : {mods:?}", mods.len());
        assert!(!mods.is_empty());
    }

    /// Console du serveur `id`, en JSON, pour y chercher une ligne.
    fn console_text(app: &AppHandle<tauri::test::MockRuntime>, id: &str) -> String {
        serde_json::to_string(&server_console(id.to_owned(), 0, app.state::<Servers>())).unwrap()
    }

    async fn wait_for(app: &AppHandle<tauri::test::MockRuntime>, id: &str, text: &str) {
        let deadline = tokio::time::Instant::now() + Duration::from_secs(180);
        while !console_text(app, id).contains(text) {
            assert!(tokio::time::Instant::now() < deadline, "« {text} » attendu dans la console de {id}");
            tokio::time::sleep(Duration::from_millis(250)).await;
        }
    }

    /// Application simulée avec l'état des commandes serveur, données dans `root`.
    fn mock_app(root: &Path, stored: crate::store::Stored) -> AppHandle<tauri::test::MockRuntime> {
        let app = tauri::test::mock_builder()
            .manage(Servers::default())
            .manage(tunnel::Agent::default())
            .manage(AppState { stored: std::sync::Mutex::new(stored), path: root.join("launcher.json"), root: root.to_owned() })
            .build(tauri::test::mock_context(tauri::test::noop_assets()))
            .unwrap();
        app.handle().clone()
    }

    /// Serveur public de bout en bout : association au compte playit.gg (adresse écrite dans
    /// `playit-claim.txt` si le launcher n'est pas encore associé), tunnel créé au démarrage,
    /// serveur joint par son adresse publique, tunnel supprimé avec le serveur.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "réseau, compte playit.gg ; HOME jetable"]
    async fn opens_a_server_through_playit() {
        let home = PathBuf::from(std::env::var("HOME").unwrap());
        assert!(home.to_string_lossy().contains("scratchpad"), "HOME jetable attendu");
        let root = home.join(".cloverlauncher");
        std::fs::create_dir_all(&root).unwrap();
        if tunnel::secret(&root).is_none() {
            let code = tunnel::claim_code();
            std::fs::write(root.join("playit-claim.txt"), format!("https://playit.gg/claim/{code}\n")).unwrap();
            tunnel::claim(&root, &code).await.unwrap();
        }
        let secret = tunnel::secret(&root).unwrap();
        upnp::SKIP.store(true, std::sync::atomic::Ordering::Relaxed);
        let app = mock_app(&root, crate::store::Stored::default());
        let input = ServerInput { name: "Test playit".into(), kind: Kind::Paper, minecraft: "1.21.11".into(), loader: None, memory_mb: 2048, eula: true, optimize: false, modpack_instance: None };
        let id = create_server(input, app.clone(), app.state()).await.unwrap();
        update_server(id.clone(), "Test playit".into(), 2048, true, app.clone(), app.state()).unwrap();
        start_server(id.clone(), app.clone()).await.unwrap();
        wait_for(&app, &id, "Done (").await;
        let tunnel = read(&dir(&app, &id).unwrap()).unwrap().tunnel.expect("tunnel noté au démarrage");
        println!("adresse publique : {}", tunnel.address);
        assert!(tunnel.owned);
        assert!(is_own_address(&root, &tunnel.address));

        // Le relais met quelques secondes à connaître le tunnel.
        let deadline = tokio::time::Instant::now() + Duration::from_secs(90);
        while !crate::status::ping(&tunnel.address).await.online {
            assert!(tokio::time::Instant::now() < deadline, "serveur injoignable par {}", tunnel.address);
            tokio::time::sleep(Duration::from_secs(2)).await;
        }
        let timed = |address: String| async move {
            let mut times = Vec::new();
            for _ in 0..5 {
                let start = std::time::Instant::now();
                assert!(crate::status::ping(&address).await.online, "{address}");
                times.push(start.elapsed().as_millis());
            }
            times.sort_unstable();
            times[times.len() / 2]
        };
        let public = timed(tunnel.address.clone()).await;
        let local = timed(format!("localhost:{}", port(&dir(&app, &id).unwrap()))).await;
        println!("statut Minecraft (connexion et échange) : médiane {public} ms par playit.gg, {local} ms en local");
        // Laisse le serveur public ouvert pour des mesures depuis l'extérieur.
        if let Some(seconds) = std::env::var("CLOVER_PLAYIT_HOLD").ok().and_then(|value| value.parse().ok()) {
            println!("OUVERT {}", tunnel.address);
            tokio::time::sleep(Duration::from_secs(seconds)).await;
        }

        stop_server(id.clone(), false, app.state()).await.unwrap();
        while app.state::<Servers>().running(&id) {
            tokio::time::sleep(Duration::from_millis(200)).await;
        }
        delete_server(id, app.clone(), app.state()).await.unwrap();
        assert!(!tunnel::tunnel_ids(&secret).await.unwrap().contains(&tunnel.id), "tunnel supprimé avec le serveur");
    }

    /// Parcours complet par les commandes, comme l'interface : création (Paper, Fabric optimisé,
    /// NeoForge, modpack) avec avancement, démarrage, sauvegarde à chaud, fichiers, « Rejoindre »,
    /// arrêt, restauration et suppression. `HOME` pointe vers un dossier jetable.
    #[tokio::test(flavor = "multi_thread")]
    #[ignore = "réseau, serveurs Minecraft lancés ; HOME jetable"]
    async fn manages_servers_end_to_end() {
        use tauri::Listener;
        let home = PathBuf::from(std::env::var("HOME").unwrap());
        assert!(home.to_string_lossy().contains("scratchpad") || std::env::var("CLOVER_SERVERS_TEST_ROOT").is_ok(), "HOME jetable attendu");
        let root = home.join(".cloverlauncher");
        std::fs::create_dir_all(&root).unwrap();
        let mut stored = crate::store::Stored::default();
        // Instance d'un modpack Fabric (Cobblemon) : le serveur en reprend la version.
        let pack_instance = instances::Instance {
            id: format!("instance-{:032x}", 1u128),
            name: "Cobblemon".into(),
            kind: instances::Kind::Fabric,
            minecraft: Some("1.21.1".into()),
            modpack: Some("cobblemon-fabric".into()),
            separate: true,
            ..instances::Instance::builtin()
        };
        stored.instances.push(pack_instance.clone());
        let app = mock_app(&root, stored);
        let steps = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let seen = steps.clone();
        app.listen("server-create-progress", move |event| seen.lock().unwrap().push(event.payload().to_owned()));

        let input = |name: &str, kind: Kind, optimize: bool, modpack: Option<&str>| ServerInput {
            name: name.into(),
            kind,
            minecraft: "1.21.11".into(),
            loader: None,
            memory_mb: 2048,
            eula: true,
            optimize,
            modpack_instance: modpack.map(str::to_owned),
        };
        let paper = create_server(input("Survie", Kind::Paper, false, None), app.clone(), app.state()).await.unwrap();
        let fabric = create_server(input("Fabric", Kind::Fabric, true, None), app.clone(), app.state()).await.unwrap();
        let neoforge = create_server(input("Neo", Kind::NeoForge, false, None), app.clone(), app.state()).await.unwrap();
        let pack = create_server(input("Pokémon", Kind::Fabric, false, Some(&pack_instance.id)), app.clone(), app.state()).await.unwrap();
        let progress = steps.lock().unwrap().join("\n");
        for step in ["Préparation", "Installation du serveur", "Mods d'optimisation", "Mods du modpack"] {
            assert!(progress.contains(step), "étape « {step} » absente : {progress}");
        }
        assert!(std::fs::read_dir(dir(&app, &fabric).unwrap().join("mods")).unwrap().count() >= 2);
        let modpack = read(&dir(&app, &pack).unwrap()).unwrap();
        assert_eq!((modpack.kind, modpack.minecraft.as_str(), modpack.modpack.as_deref()), (Kind::Fabric, "1.21.1", Some("cobblemon-fabric")));
        assert!(!root.join("downloads").join("modpacks").read_dir().is_ok_and(|mut entries| entries.any(|entry| entry.is_ok_and(|entry| entry.path().extension().is_some_and(|ext| ext == "mrpack")))), "archive du modpack laissée");
        let listed = list_servers(app.clone(), app.state()).unwrap();
        let ports: std::collections::HashSet<u16> = listed.iter().map(|entry| entry.port).collect();
        assert_eq!((listed.len(), ports.len()), (4, 4), "un port par serveur");

        // Chaque type démarre jusqu'à « Done ( », puis s'arrête proprement par « stop ».
        for id in [&paper, &fabric, &neoforge, &pack] {
            start_server(id.clone(), app.clone()).await.unwrap();
            assert!(start_server(id.clone(), app.clone()).await.is_err(), "double démarrage refusé");
            wait_for(&app, id, "Done (").await;
            if id == &paper {
                #[cfg(target_os = "macos")]
                {
                    let assertions = String::from_utf8_lossy(&std::process::Command::new("pmset").args(["-g", "assertions"]).output().unwrap().stdout).into_owned();
                    // pmset écrit le motif en MacRoman : on cherche sa partie sans accent.
                    assert!(assertions.contains("PreventUserIdleSystemSleep") && assertions.contains("dans le Clover Launcher"), "{assertions}");
                }
                let backup = files::backup_server(paper.clone(), app.clone(), app.state()).await.unwrap();
                let backup = serde_json::to_value(backup).unwrap();
                let name = backup["name"].as_str().unwrap().to_owned();
                assert!(backup["size"].as_u64().unwrap() > 0);
                let entries = serde_json::to_value(files::server_files(paper.clone(), String::new(), app.clone()).unwrap()).unwrap();
                assert!(entries.as_array().unwrap().iter().any(|entry| entry["name"] == "world" && entry["directory"] == true));
                assert!(files::trash_server_file(paper.clone(), "world".into(), app.clone(), app.state()).is_err(), "fichiers intouchables serveur lancé");
                assert!(files::server_files(paper.clone(), "../..".into(), app.clone()).is_err());
                assert!(files::restore_backup(paper.clone(), name.clone(), app.clone(), app.state()).await.is_err(), "restauration refusée serveur lancé");

                let join = serde_json::to_value(prepare_join(paper.clone(), app.clone(), app.state()).await.unwrap()).unwrap();
                let address = join["address"].as_str().unwrap().to_owned();
                assert!(is_own_address(&root, &address));
                let stored = app.state::<AppState>().snapshot();
                let instance = stored.instances.iter().find(|instance| instance.id == join["instance"].as_str().unwrap()).unwrap();
                assert_eq!((instance.kind, instance.minecraft.as_deref()), (instances::Kind::Vanilla, Some("1.21.11")));
                let game = instances::paths(Paths::new(&app).unwrap(), instance).unwrap().game;
                let servers_dat = std::fs::read(game.join("servers.dat")).unwrap();
                assert!(servers_dat.windows(address.len()).any(|window| window == address.as_bytes()));
                // Deuxième clic : même instance, pas de doublon dans la liste.
                let again = serde_json::to_value(prepare_join(paper.clone(), app.clone(), app.state()).await.unwrap()).unwrap();
                assert_eq!(again["instance"], join["instance"]);
                assert_eq!(std::fs::read(game.join("servers.dat")).unwrap(), servers_dat);

                stop_server(paper.clone(), false, app.state()).await.unwrap();
                while app.state::<Servers>().running(&paper) {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                }
                #[cfg(target_os = "macos")]
                {
                    let assertions = String::from_utf8_lossy(&std::process::Command::new("pmset").args(["-g", "assertions"]).output().unwrap().stdout).into_owned();
                    assert!(!assertions.contains("dans le Clover Launcher"), "veille rendue à l'arrêt");
                }
                let level = dir(&app, &paper).unwrap().join("world").join("level.dat");
                std::fs::remove_file(&level).unwrap();
                files::restore_backup(paper.clone(), name.clone(), app.clone(), app.state()).await.unwrap();
                assert!(level.exists(), "monde restauré");
                files::delete_backup(paper.clone(), name, app.clone()).unwrap();
                assert!(files::server_backups(paper.clone(), app.clone()).unwrap().is_empty());
            } else {
                stop_server(id.clone(), false, app.state()).await.unwrap();
                while app.state::<Servers>().running(id) {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                }
            }
            let console = console_text(&app, id);
            assert!(!console.contains("Exception in server tick loop") && !console.contains("Failed to start"), "{id} : {console}");
        }
        for id in [paper, fabric, neoforge, pack] {
            delete_server(id, app.clone(), app.state()).await.unwrap();
        }
        assert!(list_servers(app.clone(), app.state()).unwrap().is_empty());
    }

    /// Chaque Java de Mojang accepte les réglages d'Aikar (aucune option inconnue ni ignorée).
    #[tokio::test]
    #[ignore = "réseau, plusieurs centaines de Mo"]
    async fn every_java_accepts_the_flags() {
        let root = PathBuf::from(std::env::var("CLOVER_SERVERS_TEST_ROOT").expect("CLOVER_SERVERS_TEST_ROOT"));
        let http = download::client();
        for component in ["java-runtime-gamma", "java-runtime-delta", "java-runtime-epsilon"] {
            let java = java::install(&http, &root.join("runtimes"), component, &|_, _| {}).await.unwrap();
            let output = std::process::Command::new(java).args(java_flags(1024)).arg("-version").output().unwrap();
            let text = String::from_utf8_lossy(&output.stderr);
            assert!(output.status.success() && !text.contains("Ignoring") && !text.contains("Unrecognized"), "{component} : {text}");
            println!("{component} : {}", text.lines().next().unwrap_or_default());
        }
    }

    /// Java 8 d'un ancien Paper sur Mac Apple Silicon : runtime Intel par Rosetta 2.
    #[cfg(all(target_os = "macos", target_arch = "aarch64"))]
    #[tokio::test]
    #[ignore = "réseau, Rosetta 2"]
    async fn old_paper_gets_java_8_through_rosetta() {
        let root = PathBuf::from(std::env::var("CLOVER_SERVERS_TEST_ROOT").expect("CLOVER_SERVERS_TEST_ROOT"));
        let java = java_for(&download::client(), &Paths::from_root(root), "1.12.2", &|_, _| {}).await.unwrap();
        assert!(java.to_string_lossy().contains("jre-legacy"));
        let output = std::process::Command::new(java).args(java_flags(1024)).arg("-version").output().unwrap();
        println!("{}", String::from_utf8_lossy(&output.stderr));
        assert!(output.status.success());
    }

    #[test]
    fn aikar_flags_reserve_the_whole_heap() {
        let flags = java_flags(4096);
        assert!(flags.contains(&"-Xms4096M".into()) && flags.contains(&"-Xmx4096M".into()));
        assert!(flags.contains(&"-XX:G1HeapRegionSize=8M".into()));
        assert!(java_flags(16_384).contains(&"-XX:G1HeapRegionSize=16M".into()));
    }

    #[test]
    fn joins_with_the_closest_instance() {
        use instances::Kind as Client;
        assert_eq!(join_rank(Kind::Fabric, Client::Fabric), Some(0));
        assert_eq!(join_rank(Kind::Paper, Client::Vanilla), Some(0));
        assert!(join_rank(Kind::Paper, Client::Fabric) > join_rank(Kind::Paper, Client::Vanilla));
        assert_eq!(join_rank(Kind::Vanilla, Client::Forge), None);
        assert_eq!(join_rank(Kind::Vanilla, Client::Clover), None);
        assert_eq!(join_rank(Kind::NeoForge, Client::NeoForge), Some(0));
        assert_eq!(join_rank(Kind::Forge, Client::Forge), Some(0));
        assert!(join_rank(Kind::Forge, Client::Vanilla).is_some());
        assert_eq!(join_rank(Kind::Forge, Client::Fabric), None);
    }

    #[test]
    fn fabric_keeps_server_jar_for_the_vanilla_download() {
        assert_ne!(Kind::Fabric.jar(), Some("server.jar"));
        assert_eq!(Kind::Paper.jar(), Some("server.jar"));
        assert_eq!(Kind::Forge.jar(), None);
    }

    #[test]
    fn forge_starts_from_the_arguments_of_its_installer() {
        let dir = std::env::temp_dir().join(format!("clover-forge-{:x}", rand::random::<u64>()));
        let args = dir.join("libraries/net/minecraftforge/forge/1.21.11-61.0.0");
        std::fs::create_dir_all(&args).unwrap();
        std::fs::write(args.join("unix_args.txt"), "").unwrap();
        std::fs::write(args.join("win_args.txt"), "").unwrap();
        assert!(launch_arguments(&dir, Kind::Forge).is_err());
        std::fs::write(dir.join("run.sh"), "#!/usr/bin/env sh\njava @user_jvm_args.txt @libraries/net/minecraftforge/forge/1.21.11-61.0.0/unix_args.txt \"$@\"\n").unwrap();
        let arguments = launch_arguments(&dir, Kind::Forge).unwrap();
        assert!(arguments[0].starts_with("@libraries/net/minecraftforge/forge/1.21.11-61.0.0/"));
        assert_eq!(arguments[1], "nogui");
        std::fs::write(dir.join("run.sh"), "java @libraries/../../../etc/unix_args.txt").unwrap();
        assert!(forge_arguments(&dir).is_none());
        let _ = std::fs::remove_dir_all(dir);
    }
}
