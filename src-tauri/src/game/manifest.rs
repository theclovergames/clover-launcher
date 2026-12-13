//! Manifeste distant signé : ce que le launcher installe (version, loader, serveur, modes, mods).
//!
//! Produit et signé par `manifest/manifest.mjs`. Le launcher refuse tout manifeste dont la
//! signature ed25519 ne correspond pas à la clé publique embarquée, ainsi qu'un manifeste plus
//! ancien que le dernier accepté (rejeu d'une ancienne version signée). Le dernier manifeste
//! valide est gardé sur le disque pour jouer hors ligne.

use std::collections::HashSet;
use std::path::Path;

use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signature, VerifyingKey};
use serde::{Deserialize, Serialize};

use super::{GameError, Result};

/// Canaux publiés sur le CDN : `launcher/<canal>/manifest.json`.
const CDN: &str = "https://cdn.clovergames.fr/launcher";
pub const PROD: &str = "prod";
pub const BETA: &str = "beta";
const MANIFEST_PUBLIC_KEY: &str = "X/zKDL8dnvMWXTyzxZDeP5cPF+6uF9JWdvgNeYpJB6w=";
const SUPPORTED_SCHEMA: u32 = 1;

/// Dossier contenant `manifest.json` et `manifest.json.sig`, à la place du CDN (développement,
/// tant que `cdn.clovergames.fr` n'existe pas). La signature reste vérifiée.
const LOCAL_OVERRIDE_ENV: &str = "CLOVER_MANIFEST_DIR";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub schema: u32,
    pub serial: u64,
    pub min_launcher_version: String,
    /// Canal pour lequel le manifeste est signé : un manifeste de prod rejoué sur le canal bêta (même
    /// clé) est refusé. Absent des manifestes publiés avant ce champ, qu'on accepte encore.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub channel: Option<String>,
    pub minecraft: MinecraftTarget,
    pub fabric: FabricTarget,
    pub server: ServerTarget,
    pub modes: Vec<Mode>,
    pub mods: Vec<Mod>,
    /// Comptes Minecraft (UUID) qui voient le réglage « Canal bêta ». Absent des anciens manifestes.
    #[serde(default)]
    pub beta_testers: Vec<String>,
    /// Réglages de départ par niveau de machine (`modest`, `standard`, `powerful`).
    #[serde(default)]
    pub presets: std::collections::BTreeMap<String, super::presets::Preset>,
}

impl Manifest {
    /// Adresses des modes qui en ont une.
    pub fn mode_hosts(&self) -> Vec<&str> {
        self.modes.iter().filter_map(|mode| mode.host.as_deref()).collect()
    }
}


#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MinecraftTarget {
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FabricTarget {
    pub loader: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerTarget {
    pub host: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Mode {
    pub id: String,
    pub name: String,
    pub image: Option<String>,
    /// Adresse qui connecte directement à ce mode (Quick Play). Absente : le mode n'a pas de carte
    /// sur l'accueil. Le proxy reconnaît le mode à l'adresse tapée (`forced_hosts`).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub host: Option<String>,
    /// Mode annoncé mais pas encore ouvert : carte grisée « En développement », comptée nulle part.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub soon: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Mod {
    pub id: String,
    pub name: String,
    /// Logo du mod (URL). Absent des manifestes publiés avant son ajout.
    #[serde(default)]
    pub icon: Option<String>,
    /// Version du fichier, affichée sur la carte.
    #[serde(default)]
    pub version: Option<String>,
    pub description: Option<String>,
    /// Description complète en français (Markdown), qui remplace celle de Modrinth sur la page du
    /// mod. Rendue côté Rust : jamais envoyée telle quelle à l'interface.
    #[serde(default, skip_serializing)]
    pub body: Option<String>,
    pub category: Option<String>,
    pub default: bool,
    /// Dépendance ajoutée par le script : jamais affichée, installée avec les mods qui la requièrent.
    pub hidden: bool,
    /// Installé à chaque lancement, quels que soient les choix du joueur (mod Clover, `mod/`).
    #[serde(default)]
    pub always: bool,
    pub available: bool,
    pub file: Option<ModFile>,
    #[serde(default)]
    pub requires: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModFile {
    pub filename: String,
    pub url: String,
    pub sha512: String,
    pub size: u64,
}

impl Manifest {
    /// Adresse qui connecte directement au mode, s'il en a une.
    pub fn mode_host(&self, mode: &str) -> Option<&str> {
        self.modes.iter().find(|m| m.id == mode)?.host.as_deref()
    }

    /// Mods visibles activés par défaut, tant que le joueur n'a rien choisi.
    pub fn default_mods(&self) -> HashSet<String> {
        self.mods.iter().filter(|m| m.default && !m.hidden && m.available).map(|m| m.id.clone()).collect()
    }

    /// Mods à installer : ceux demandés et disponibles, ceux imposés (`always`), plus toutes leurs
    /// dépendances.
    pub fn mods_to_install(&self, enabled: &HashSet<String>) -> Vec<&Mod> {
        let mut selected: Vec<&Mod> = Vec::new();
        let mut seen = HashSet::new();
        let mut pending: Vec<&str> = self
            .mods
            .iter()
            .filter(|m| m.available && (m.always || !m.hidden && enabled.contains(&m.id)))
            .map(|m| m.id.as_str())
            .collect();
        while let Some(id) = pending.pop() {
            if !seen.insert(id) {
                continue;
            }
            if let Some(found) = self.mods.iter().find(|m| m.id == id) {
                pending.extend(found.requires.iter().map(String::as_str));
                selected.push(found);
            }
        }
        selected
    }
}

/// Télécharge le manifeste du canal (`PROD` ou `BETA`), le vérifie et le garde en cache. Hors ligne,
/// se replie sur le cache. Le canal bêta sans manifeste publié suit celui de prod. Chaque canal a
/// son cache (`<cache>/beta/`) : leurs numéros anti-rejeu ne se comparent pas.
pub async fn load(http: &reqwest::Client, cache_dir: &Path, channel: &str) -> Result<Manifest> {
    if channel == BETA {
        // Ni publié ni en cache : celui de prod.
        if let Ok(manifest) = load_channel(http, &cache_dir.join(BETA), BETA).await {
            return Ok(manifest);
        }
    }
    load_channel(http, cache_dir, PROD).await
}

async fn load_channel(http: &reqwest::Client, cache_dir: &Path, channel: &str) -> Result<Manifest> {
    let cached = read_cached(cache_dir, channel).await;
    let mut fetched = fetch_verified(http, channel).await;
    if matches!(fetched, Some(Err(_))) && std::env::var_os(LOCAL_OVERRIDE_ENV).is_none() {
        // Manifeste et signature sont publiés l'un après l'autre : reçus entre les deux envois, ils
        // ne correspondent pas. Un second essai les trouve accordés.
        tokio::time::sleep(std::time::Duration::from_secs(2)).await;
        fetched = fetch_verified(http, channel).await.or(fetched);
    }
    let (raw, fetched) = match fetched {
        Some(Ok((bytes, signature, manifest))) => (Some((bytes, signature)), Some(Ok(manifest))),
        Some(Err(error)) => (None, Some(Err(error))),
        None => (None, None),
    };
    let (manifest, received) = choose(fetched, cached)?;
    if let (true, Some((bytes, signature))) = (received, raw) {
        write_cache(cache_dir, &bytes, &signature)?;
    }
    Ok(manifest)
}

/// Manifeste téléchargé et vérifié ; `None` si le réseau ne répond pas.
async fn fetch_verified(http: &reqwest::Client, channel: &str) -> Option<Result<(Vec<u8>, String, Manifest)>> {
    match fetch(http, channel).await {
        Ok((bytes, signature)) => Some(verify(&bytes, &signature, channel).map(|manifest| (bytes, signature, manifest))),
        Err(error) => {
            eprintln!("[manifest] téléchargement impossible, repli sur le cache : {error}");
            None
        }
    }
}

/// Manifeste retenu entre celui reçu (déjà vérifié) et celui du cache ; `true` : c'est le reçu, à
/// mettre en cache. Un manifeste reçu plus ancien que le cache est un rejeu : ignoré.
fn choose(fetched: Option<Result<Manifest>>, cached: Option<Manifest>) -> Result<(Manifest, bool)> {
    match (fetched, cached) {
        (Some(Ok(manifest)), Some(cached)) if cached.serial > manifest.serial => {
            eprintln!("[manifest] manifeste reçu plus ancien que le cache ({} < {}), ignoré", manifest.serial, cached.serial);
            Ok((cached, false))
        }
        (Some(Ok(manifest)), _) => Ok((manifest, true)),
        (Some(Err(error)), Some(cached)) => {
            eprintln!("[manifest] manifeste reçu refusé ({error}), repli sur le cache");
            Ok((cached, false))
        }
        (Some(Err(error)), None) => Err(error),
        (None, Some(cached)) => Ok((cached, false)),
        (None, None) => Err(GameError::ManifestUnavailable),
    }
}

/// Refuse un launcher trop ancien pour ce manifeste.
pub fn check_launcher_version(manifest: &Manifest) -> Result<()> {
    if parse_version(env!("CARGO_PKG_VERSION")) < parse_version(&manifest.min_launcher_version) {
        return Err(GameError::LauncherOutdated);
    }
    Ok(())
}

async fn fetch(http: &reqwest::Client, channel: &str) -> Result<(Vec<u8>, String)> {
    if let Some(dir) = std::env::var_os(LOCAL_OVERRIDE_ENV) {
        let dir = Path::new(&dir);
        let bytes = tokio::fs::read(dir.join("manifest.json")).await?;
        let signature = tokio::fs::read_to_string(dir.join("manifest.json.sig")).await?;
        return Ok((bytes, signature));
    }
    let url = format!("{CDN}/{channel}/manifest.json");
    let bytes = http.get(&url).send().await?.error_for_status()?.bytes().await?.to_vec();
    let signature = http.get(format!("{url}.sig")).send().await?.error_for_status()?.text().await?;
    Ok((bytes, signature))
}

/// Paquets de mise à jour du launcher pour `channel` : le canal bêta se replie sur prod tant qu'il
/// n'a pas publié de version.
pub fn update_endpoints(channel: &str) -> Vec<String> {
    let mut channels = vec![PROD];
    if channel == BETA {
        channels.insert(0, BETA);
    }
    channels.into_iter().map(|channel| format!("{CDN}/{channel}/latest.json")).collect()
}

fn verify(bytes: &[u8], signature: &str, channel: &str) -> Result<Manifest> {
    let manifest = verify_with(&public_key(), bytes, signature)?;
    check_channel(&manifest, channel)?;
    Ok(manifest)
}

/// Refuse un manifeste signé pour un autre canal que celui demandé.
fn check_channel(manifest: &Manifest, channel: &str) -> Result<()> {
    match manifest.channel.as_deref() {
        Some(signed) if signed != channel => Err(GameError::ManifestSignature),
        _ => Ok(()),
    }
}

fn public_key() -> VerifyingKey {
    let bytes: [u8; 32] = STANDARD
        .decode(MANIFEST_PUBLIC_KEY)
        .expect("clé publique en base64")
        .try_into()
        .expect("clé publique de 32 octets");
    VerifyingKey::from_bytes(&bytes).expect("clé publique ed25519 valide")
}

fn verify_with(key: &VerifyingKey, bytes: &[u8], signature: &str) -> Result<Manifest> {
    let signature: [u8; 64] = STANDARD
        .decode(signature.trim())
        .ok()
        .and_then(|raw| raw.try_into().ok())
        .ok_or(GameError::ManifestSignature)?;
    key.verify_strict(bytes, &Signature::from_bytes(&signature))
        .map_err(|_| GameError::ManifestSignature)?;
    let manifest: Manifest = serde_json::from_slice(bytes)?;
    if manifest.schema != SUPPORTED_SCHEMA {
        return Err(GameError::LauncherOutdated);
    }
    // Refuser le canal incomplet avant de remplacer le cache ou de nettoyer les anciens JAR.
    let mut clients = manifest.mods.iter().filter(|item| item.id == "cloverclient");
    if !matches!(clients.next(), Some(item) if item.always && item.available && item.file.is_some())
        || clients.next().is_some()
    {
        return Err(GameError::InvalidVersion("Le manifeste ne fournit pas le mod Clover obligatoire.".into()));
    }
    Ok(manifest)
}

/// Un cache absent, illisible ou dont la signature ne correspond plus est simplement ignoré.
async fn read_cached(dir: &Path, channel: &str) -> Option<Manifest> {
    let bytes = tokio::fs::read(dir.join("manifest.json")).await.ok()?;
    let signature = tokio::fs::read_to_string(dir.join("manifest.json.sig")).await.ok()?;
    verify(&bytes, &signature, channel).ok()
}

/// Chaque fichier est écrit atomiquement ; une paire dépareillée par un plantage entre les deux est
/// ignorée par `read_cached`.
fn write_cache(dir: &Path, bytes: &[u8], signature: &str) -> Result<()> {
    crate::storage::write_atomically(&dir.join("manifest.json"), bytes)?;
    crate::storage::write_atomically(&dir.join("manifest.json.sig"), signature.as_bytes())?;
    Ok(())
}

/// Version semver ; `0.2` est lu comme `0.2.0`, une illisible comme `0.0.0`. Une préversion
/// (`0.5.0-beta.1`) précède sa version finale (`0.5.0`).
fn parse_version(version: &str) -> semver::Version {
    let (core, rest) = version.find(['-', '+']).map_or((version, ""), |at| version.split_at(at));
    let dots = core.matches('.').count();
    let padded = format!("{core}{}{rest}", ".0".repeat(2usize.saturating_sub(dots)));
    semver::Version::parse(&padded).unwrap_or_else(|_| semver::Version::new(0, 0, 0))
}

#[cfg(test)]
mod tests {
    use super::*;
    use ed25519_dalek::{Signer, SigningKey};

    #[test]
    fn beta_updates_fall_back_to_prod() {
        assert_eq!(update_endpoints(PROD), ["https://cdn.clovergames.fr/launcher/prod/latest.json"]);
        assert_eq!(update_endpoints(BETA), ["https://cdn.clovergames.fr/launcher/beta/latest.json", "https://cdn.clovergames.fr/launcher/prod/latest.json"]);
    }

    /// Réseau : sans manifeste bêta publié, le canal bêta reçoit celui de prod, en cache à part.
    #[tokio::test]
    #[ignore]
    async fn beta_channel_reads_prod_until_published() {
        let dir = std::env::temp_dir().join(format!("clover-channel-{}", rand::random::<u64>()));
        let http = crate::game::download::client();
        let prod = load(&http, &dir, PROD).await.unwrap();
        let beta = load(&http, &dir, BETA).await.unwrap();
        println!("prod n°{} beta n°{} testeurs {:?}", prod.serial, beta.serial, beta.beta_testers);
        assert_eq!(prod.serial, beta.serial);
        assert!(!dir.join(BETA).join("manifest.json").exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    const MANIFEST: &str = r#"{
        "schema": 1, "serial": 10, "minLauncherVersion": "0.1.0",
        "minecraft": {"version": "26.2"}, "fabric": {"loader": "0.19.5"},
        "server": {"host": "play.clovergames.fr"},
        "modes": [{"id": "lobby", "name": "Lobby", "image": null},
                  {"id": "bedwars", "name": "BedWars", "image": null, "host": "bedwars.play.clovergames.fr"}],
        "mods": [
            {"id": "iris", "name": "Iris", "description": null, "body": "Des **shaders**.", "category": "visual", "default": false,
             "hidden": false, "available": true, "requires": ["sodium"],
             "file": {"filename": "iris.jar", "url": "https://x/iris.jar", "sha512": "00", "size": 1}},
            {"id": "sodium", "name": "Sodium", "description": null, "category": "performance", "default": true,
             "hidden": false, "available": true, "requires": [],
             "file": {"filename": "sodium.jar", "url": "https://x/sodium.jar", "sha512": "00", "size": 1}},
            {"id": "fabric-api", "name": "Fabric API", "description": null, "category": null, "default": false,
             "hidden": true, "available": true, "requires": [],
             "file": {"filename": "fabric-api.jar", "url": "https://x/fabric-api.jar", "sha512": "00", "size": 1}},
            {"id": "betterf3", "name": "BetterF3", "description": null, "category": "comfort", "default": true,
             "hidden": false, "available": false, "requires": [], "file": null},
            {"id": "cloverclient", "name": "Clover", "description": null, "category": null, "default": false,
             "hidden": true, "always": true, "available": true, "requires": [],
             "file": {"filename": "cloverclient.jar", "url": "https://x/cloverclient.jar", "sha512": "00", "size": 1}}
        ]
    }"#;

    fn signed(key: &SigningKey, bytes: &[u8]) -> String {
        STANDARD.encode(key.sign(bytes).to_bytes())
    }

    #[test]
    fn accepts_a_correctly_signed_manifest() {
        let key = SigningKey::from_bytes(&[7; 32]);
        let signature = signed(&key, MANIFEST.as_bytes());
        let manifest = verify_with(&key.verifying_key(), MANIFEST.as_bytes(), &signature).unwrap();
        assert_eq!(manifest.minecraft.version, "26.2");
        assert_eq!(manifest.mods[0].body.as_deref(), Some("Des **shaders**."));
        assert!(manifest.mods[1].body.is_none());
    }

    #[test]
    fn rejects_missing_or_optional_clover_client_even_when_signed() {
        let key = SigningKey::from_bytes(&[7; 32]);
        for invalid in [
            MANIFEST.replace("cloverclient", "autre"),
            MANIFEST.replace(r#""always": true"#, r#""always": false"#),
            MANIFEST.replace(r#""available": true"#, r#""available": false"#),
        ] {
            let bytes = invalid.as_bytes();
            assert!(matches!(verify_with(&key.verifying_key(), bytes, &signed(&key, bytes)), Err(GameError::InvalidVersion(_))));
        }
    }

    /// Validation hors production avec un manifeste de test signé et une racine de jeu neuve.
    #[tokio::test]
    #[ignore = "réseau : nécessite CLOVER_TEST_CATALOGUE et CLOVER_TEST_ROOT"]
    async fn staged_clover_installation() {
        use crate::game::{download, install, launch, mods, personal, LaunchOptions, Paths};
        let staged = std::path::PathBuf::from(std::env::var_os("CLOVER_TEST_CATALOGUE").unwrap());
        let public = std::fs::read_to_string(staged.join("test-public.txt")).unwrap();
        let key = VerifyingKey::from_bytes(&STANDARD.decode(public.trim()).unwrap().try_into().unwrap()).unwrap();
        let read = |channel: &str| {
            let path = staged.join("dist").join(channel);
            let bytes = std::fs::read(path.join("manifest.json")).unwrap();
            let signature = std::fs::read_to_string(path.join("manifest.json.sig")).unwrap();
            let manifest = verify_with(&key, &bytes, &signature).unwrap();
            check_channel(&manifest, channel).unwrap();
            manifest
        };
        let manifest = read(PROD);
        let beta = read(BETA);
        let paths = Paths::from_root(std::env::var_os("CLOVER_TEST_ROOT").unwrap().into());
        std::fs::create_dir(&paths.root).unwrap();
        let http = download::client();
        let installation = install::install(&http, &paths, &manifest, &|_| {}).await.unwrap();
        assert_eq!(installation.vanilla.id, manifest.minecraft.version);
        for (channel, enabled) in [(&beta, HashSet::new()), (&manifest, manifest.default_mods())] {
            let jars = mods::sync(&http, &paths.mods, &paths.clover_mods, channel, &enabled, &[], &|_, _| {}).await.unwrap();
            let clients: Vec<_> = jars.iter().filter(|path| personal::fabric_id(path).as_deref() == Some("cloverclient")).collect();
            assert_eq!(clients.len(), 1);
            let client = clients[0].clone();
            let bytes = std::fs::read(&client).unwrap();
            assert!(personal::fabric_accepts(&bytes, &installation.vanilla.id));
            assert!(crate::game::client_mod::JARS.iter().any(|(_, jar)| *jar == bytes));
            let session = crate::auth::Session {
                profile: crate::auth::Profile { uuid: "00000000000000000000000000000001".into(), name: "Joueur".into(), skin: None, capes: vec![] },
                minecraft_token: "synthetic-test-token".into(), expires_at: u64::MAX,
            };
            let options = LaunchOptions {
                memory_mb: Some(3072), java_args: vec!["-Dcloverclient.selftest=true".into()],
                fullscreen: false, resolution: None, graphics_backend: None, enabled_mods: Some(enabled),
                disabled_personal_mods: vec![], clover_mods: jars,
            };
            let args = launch::build_arguments(&paths, &installation, &session, None, &options).unwrap();
            assert!(args.iter().any(|arg| arg.starts_with("-Dfabric.addMods=") && arg.contains(client.to_str().unwrap())));
            println!("E2E-JAVA {}", installation.java.display());
            println!("E2E-ARGS {}", serde_json::to_string(&args).unwrap());
        }
    }

    #[test]
    fn rejects_tampering_and_foreign_keys() {
        let key = SigningKey::from_bytes(&[7; 32]);
        let signature = signed(&key, MANIFEST.as_bytes());
        let tampered = MANIFEST.replace("26.2", "26.4");
        assert!(matches!(
            verify_with(&key.verifying_key(), tampered.as_bytes(), &signature),
            Err(GameError::ManifestSignature)
        ));
        let other = SigningKey::from_bytes(&[8; 32]);
        assert!(verify_with(&other.verifying_key(), MANIFEST.as_bytes(), &signature).is_err());
        assert!(verify_with(&key.verifying_key(), MANIFEST.as_bytes(), "pas-une-signature").is_err());
    }

    #[test]
    fn embedded_public_key_is_valid() {
        public_key();
    }

    /// Anti-rejeu et repli : un manifeste plus ancien que le cache ou refusé n'est jamais retenu.
    #[test]
    fn chooses_between_received_and_cached_manifest() {
        let serial = |serial: u64| -> Manifest { serde_json::from_str(&MANIFEST.replace(r#""serial": 10"#, &format!(r#""serial": {serial}"#))).unwrap() };
        let picked = |fetched, cached| choose(fetched, cached).map(|(manifest, received)| (manifest.serial, received));
        assert_eq!(picked(Some(Ok(serial(11))), Some(serial(10))).unwrap(), (11, true));
        assert_eq!(picked(Some(Ok(serial(10))), Some(serial(10))).unwrap(), (10, true));
        assert_eq!(picked(Some(Ok(serial(9))), Some(serial(10))).unwrap(), (10, false));
        assert_eq!(picked(Some(Ok(serial(9))), None).unwrap(), (9, true));
        assert_eq!(picked(Some(Err(GameError::ManifestSignature)), Some(serial(10))).unwrap(), (10, false));
        assert!(matches!(picked(Some(Err(GameError::ManifestSignature)), None), Err(GameError::ManifestSignature)));
        assert_eq!(picked(None, Some(serial(10))).unwrap(), (10, false));
        assert!(matches!(picked(None, None), Err(GameError::ManifestUnavailable)));
    }

    #[test]
    fn installs_enabled_mods_with_their_dependencies_only() {
        let manifest: Manifest = serde_json::from_str(MANIFEST).unwrap();
        assert_eq!(manifest.default_mods(), HashSet::from(["sodium".to_owned()]));

        let enabled = HashSet::from(["iris".to_owned(), "betterf3".to_owned()]);
        let mut ids: Vec<&str> = manifest.mods_to_install(&enabled).iter().map(|m| m.id.as_str()).collect();
        ids.sort();
        assert_eq!(ids, ["cloverclient", "iris", "sodium"]);
        let ids: Vec<&str> = manifest.mods_to_install(&HashSet::new()).iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, ["cloverclient"]);
    }

    #[test]
    fn search_recognizes_clover_defaults_and_selected_dependencies_by_slug() {
        let mut manifest: Manifest = serde_json::from_str(MANIFEST).unwrap();
        manifest.mods[1].requires.push("fabric-api".into());
        let hits = ["sodium", "iris", "fabric-api", "betterf3", "other"].map(|slug| serde_json::json!({
            "project_id": format!("id-{slug}"), "slug": slug, "title": slug,
            "description": "", "author": "a", "icon_url": null, "downloads": 1
        }));
        let mut page: super::super::modrinth::SearchPage = serde_json::from_value(serde_json::json!({"hits": hits, "total_hits": 5})).unwrap();
        page.mark_provided(&manifest.mods_to_install(&manifest.default_mods()));
        assert_eq!(page.hits.iter().map(|hit| hit.provided_by_clover).collect::<Vec<_>>(), [true, false, true, false, false]);
        assert_eq!(serde_json::to_value(&page).unwrap()["hits"][0]["providedByClover"], true);

        page.mark_provided(&manifest.mods_to_install(&HashSet::new()));
        assert!(page.hits.iter().all(|hit| !hit.provided_by_clover));
        page.mark_provided(&manifest.mods_to_install(&HashSet::from(["iris".into()])));
        assert_eq!(page.hits.iter().map(|hit| hit.provided_by_clover).collect::<Vec<_>>(), [true, true, true, false, false]);
    }

    #[test]
    fn joins_a_mode_only_when_the_manifest_gives_its_address() {
        let manifest: Manifest = serde_json::from_str(MANIFEST).unwrap();
        assert_eq!(manifest.mode_host("bedwars"), Some("bedwars.play.clovergames.fr"));
        assert_eq!(manifest.mode_host("lobby"), None);
        assert_eq!(manifest.mode_host("inconnu"), None);
    }

    #[test]
    fn compares_launcher_versions() {
        assert!(parse_version("0.10.0") > parse_version("0.9.9"));
        assert!(parse_version("1.0.0-beta.1") < parse_version("1.0.0"));
        assert!(parse_version("0.1.0") < parse_version("0.2"));
    }

    #[test]
    fn refuses_a_manifest_signed_for_another_channel() {
        let mut manifest: Manifest = serde_json::from_str(MANIFEST).unwrap();
        assert!(check_channel(&manifest, BETA).is_ok(), "ancien manifeste sans canal");
        manifest.channel = Some(PROD.into());
        assert!(check_channel(&manifest, PROD).is_ok());
        assert!(matches!(check_channel(&manifest, BETA), Err(GameError::ManifestSignature)));
    }
}
