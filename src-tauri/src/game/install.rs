//! Installation de Java, Minecraft et de son loader (Fabric, Quilt, Forge ou NeoForge) pour la version visée.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use super::download::{download_all, ensure, Checksum, Download};
use super::forge::{self, Flavor};
use super::version::{allowed, merge_libraries, VersionJson};
use super::manifest::Manifest;
use super::{java, GameError, Paths, Progress, Result};

const VERSION_MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";
const RESOURCES_URL: &str = "https://resources.download.minecraft.net";
/// Java des versions dont le profil n'en nomme aucun (les plus anciennes Alpha) : Java 8 de Mojang.
pub(crate) const LEGACY_JAVA: &str = "jre-legacy";
const FABRIC_META_URL: &str = "https://meta.fabricmc.net/v2/versions/loader";
const QUILT_META_URL: &str = "https://meta.quiltmc.org/v3/versions/loader";
/// Legacy Fabric : le même Fabric Loader, pour les versions de Minecraft d'avant la 1.14 (1.3 à 1.13.2).
const LEGACY_FABRIC_META_URL: &str = "https://meta.legacyfabric.net/v2/versions/loader";

/// Catalogue de Fabric pour `minecraft` : Fabric officiel depuis la 1.14, Legacy Fabric avant.
pub(crate) fn fabric_meta_url(minecraft: &str) -> &'static str {
    if legacy_fabric(minecraft) { LEGACY_FABRIC_META_URL } else { FABRIC_META_URL }
}

/// Version d'avant la 1.14, que seul Legacy Fabric couvre.
pub(crate) fn legacy_fabric(minecraft: &str) -> bool {
    let mut parts = minecraft.split('.');
    parts.next() == Some("1") && parts.next().and_then(|minor| minor.parse::<u32>().ok()).is_some_and(|minor| minor < 14)
}

/// Loader et sa version.
#[derive(Debug, Clone, Copy)]
pub enum Loader<'a> {
    Fabric(&'a str),
    Quilt(&'a str),
    Forge(&'a str),
    NeoForge(&'a str),
}

pub struct Installation {
    pub java: PathBuf,
    pub vanilla: VersionJson,
    pub loader: Option<VersionJson>,
    pub classpath: Vec<PathBuf>,
    pub logging_argument: Option<String>,
}

#[derive(Deserialize)]
pub(crate) struct VersionManifest {
    pub versions: Vec<ManifestEntry>,
}

#[derive(Deserialize)]
pub(crate) struct ManifestEntry {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(rename = "releaseTime")]
    pub release_time: String,
    url: String,
    sha1: String,
}

#[derive(Deserialize)]
struct AssetIndex {
    objects: BTreeMap<String, AssetObject>,
    /// 1.6 à 1.7.2 : le jeu lit les assets par leur nom, dans `assets/virtual/<index>`.
    #[serde(default, rename = "virtual")]
    by_name: bool,
    /// Avant la 1.6 : le jeu les lit dans `resources/` de son dossier.
    #[serde(default)]
    map_to_resources: bool,
}

#[derive(Deserialize)]
struct AssetObject {
    hash: String,
    size: u64,
}

pub async fn install(
    http: &reqwest::Client,
    paths: &Paths,
    manifest: &Manifest,
    progress: &(dyn Fn(Progress) + Sync),
) -> Result<Installation> {
    install_version(http, paths, &manifest.minecraft.version, Some(Loader::Fabric(&manifest.fabric.loader)), progress).await
}

pub(crate) async fn version_manifest(http: &reqwest::Client) -> Result<VersionManifest> {
    Ok(http.get(VERSION_MANIFEST_URL).send().await?.error_for_status()?.json().await?)
}

pub(crate) async fn install_version(
    http: &reqwest::Client,
    paths: &Paths,
    minecraft: &str,
    loader: Option<Loader<'_>>,
    progress: &(dyn Fn(Progress) + Sync),
) -> Result<Installation> {
    crate::instances::validate_version_id(minecraft)?;
    let vanilla = vanilla_json(http, paths, minecraft).await?;
    // Fabric et Quilt donnent un profil prêt à l'emploi ; Forge et NeoForge passent par leur installateur.
    let (meta, prepared) = match loader {
        Some(Loader::Fabric(version)) => {
            crate::instances::validate_version_id(version)?;
            (Some(meta_json(http, paths, fabric_meta_url(minecraft), "fabric-loader", minecraft, version).await?), None)
        }
        Some(Loader::Quilt(version)) => {
            crate::instances::validate_version_id(version)?;
            (Some(meta_json(http, paths, QUILT_META_URL, "quilt-loader", minecraft, version).await?), None)
        }
        Some(Loader::Forge(version)) => (None, Some(forge::prepare(http, paths, Flavor::Forge, minecraft, version).await?)),
        Some(Loader::NeoForge(version)) => (None, Some(forge::prepare(http, paths, Flavor::NeoForge, minecraft, version).await?)),
        None => (None, None),
    };
    let profile = meta.as_ref().or(prepared.as_ref().map(|prepared| &prepared.profile));
    crate::instances::validate_version_id(&vanilla.id)?;
    if let Some(profile) = profile { crate::instances::validate_version_id(&profile.id)?; }
    if vanilla.arguments.game.is_empty() && vanilla.minecraft_arguments.is_none() {
        return Err(GameError::InvalidVersion("arguments du jeu absents".into()));
    }

    let component = vanilla
        .java_version
        .as_ref()
        .map_or(LEGACY_JAVA, |java| java.component.as_str());
    let java = java::install(http, &paths.runtimes, component, &|done, total| {
        progress(Progress { phase: "java", done, total })
    })
    .await?;

    // Bibliothèques, client et configuration des logs. Une adresse vide désigne une bibliothèque
    // que l'installateur de Forge livre ou fabrique (`forge::finish`).
    let mut downloads = Vec::new();
    let mut classpath = Vec::new();
    let mut generated = Vec::new();
    let mut native_archives = Vec::new();
    for library in merge_libraries(profile.map_or(&[], |profile| profile.libraries.as_slice()), &vanilla.libraries) {
        if !allowed(&library.rules, &[]) {
            continue;
        }
        if let Some(resolved) = library.resolve() {
            let path = super::forge::safe_join(&paths.libraries, &resolved.path)?;
            classpath.push(path.clone());
            if resolved.url.is_empty() {
                generated.push(path);
            } else {
                // fabric-loader et les anciennes bibliothèques de Forge sont publiés sans empreinte
                // dans le profil : la lire sur le dépôt Maven, quand il la donne. Déjà sur le disque,
                // la bibliothèque a été vérifiée à son téléchargement : pas de requête à chaque lancement.
                let sha1 = match resolved.sha1 {
                    Some(sha1) => Some(sha1),
                    None if path.is_file() => None,
                    None => maven_sha1(http, &resolved.url).await.ok(),
                };
                downloads.push(Download { url: resolved.url, path, checksum: sha1.map(Checksum::Sha1), size: resolved.size, executable: false });
            }
        }
        if let Some(native) = library.native() {
            let path = super::forge::safe_join(&paths.libraries, &native.path)?;
            native_archives.push((path.clone(), library.extract.as_ref().map_or_else(Vec::new, |extract| extract.exclude.clone())));
            let sha1 = match native.sha1 {
                Some(sha1) => Some(sha1),
                None if path.is_file() => None,
                None => maven_sha1(http, &native.url).await.ok(),
            };
            downloads.push(Download { url: native.url, path, checksum: sha1.map(Checksum::Sha1), size: native.size, executable: false });
        }
    }

    let client = &vanilla
        .downloads
        .as_ref()
        .ok_or_else(|| GameError::InvalidVersion("client absent".into()))?
        .client;
    let client_jar = paths.versions.join(&vanilla.id).join(format!("{}.jar", vanilla.id));
    // Forge et NeoForge écartent le jeu de Mojang de leurs modules par son nom
    // (`${version_name}.jar`) : comme le launcher officiel, une copie au nom du profil.
    let launched_jar = match &prepared {
        Some(prepared) => paths.versions.join(&prepared.profile.id).join(format!("{}.jar", prepared.profile.id)),
        None => client_jar.clone(),
    };
    classpath.push(launched_jar.clone());
    downloads.push(Download {
        url: client.url.clone(),
        path: client_jar.clone(),
        checksum: client.sha1.clone().map(Checksum::Sha1),
        size: client.size,
        executable: false,
    });

    let mut logging_argument = None;
    if let Some(logging) = vanilla.logging.as_ref().and_then(|logging| logging.client.as_ref()) {
        let path = paths.assets.join("log_configs").join(&logging.file.id);
        logging_argument = Some(logging.argument.replace("${path}", &path.to_string_lossy()));
        downloads.push(Download {
            url: logging.file.url.clone(),
            path,
            checksum: Some(Checksum::Sha1(logging.file.sha1.clone())),
            size: Some(logging.file.size),
            executable: false,
        });
    }
    download_all(http, downloads, &|done, total| progress(Progress { phase: "libraries", done, total })).await?;
    if !native_archives.is_empty() {
        let native_dir = paths.natives.join(profile.map_or(vanilla.id.as_str(), |profile| &profile.id));
        extract_natives(&native_archives, &native_dir)?;
    }

    if let Some(prepared) = &prepared {
        let size = |path: &Path| std::fs::metadata(path).map(|metadata| metadata.len()).ok();
        if size(&launched_jar) != size(&client_jar) {
            tokio::fs::copy(&client_jar, &launched_jar).await?;
        }
        forge::finish(http, paths, &java, prepared, minecraft, &client_jar, progress).await?;
        if let Some(missing) = generated.iter().find(|path| !path.is_file()) {
            return Err(GameError::InvalidVersion(format!("{} incomplet : {} manquant", prepared.profile.id, missing.display())));
        }
    }
    let loader = meta.or(prepared.map(|prepared| prepared.profile));

    // Assets, adressés par leur empreinte : un même fichier peut servir plusieurs noms.
    let index_ref = vanilla
        .asset_index
        .as_ref()
        .ok_or_else(|| GameError::InvalidVersion("index d'assets absent".into()))?;
    let index_path = paths.assets.join("indexes").join(format!("{}.json", index_ref.id));
    ensure(http, &Download {
        url: index_ref.url.clone(),
        path: index_path.clone(),
        checksum: Some(Checksum::Sha1(index_ref.sha1.clone())),
        size: Some(index_ref.size),
        executable: false,
    })
    .await?;
    let index: AssetIndex = read_json(&index_path).await?;
    let objects: BTreeMap<String, u64> = index.objects.values().map(|object| (object.hash.clone(), object.size)).collect();
    let downloads = objects
        .into_iter()
        .map(|(hash, size)| {
            let prefix = &hash[..2];
            Download {
                url: format!("{RESOURCES_URL}/{prefix}/{hash}"),
                path: paths.assets.join("objects").join(prefix).join(&hash),
                checksum: Some(Checksum::Sha1(hash.clone())),
                size: Some(size),
                executable: false,
            }
        })
        .collect();
    download_all(http, downloads, &|done, total| progress(Progress { phase: "assets", done, total })).await?;
    if let Some(target) = named_assets_dir(paths, &index_ref.id, &index) {
        copy_named_assets(&paths.assets, &target, &index)?;
    }

    Ok(Installation { java, vanilla, loader, classpath, logging_argument })
}

/// Où les anciennes versions lisent leurs assets par leur nom ; `None` depuis la 1.7.3.
fn named_assets_dir(paths: &Paths, index_id: &str, index: &AssetIndex) -> Option<PathBuf> {
    if index.map_to_resources {
        Some(paths.game.join("resources"))
    } else if index.by_name {
        Some(paths.assets.join("virtual").join(index_id))
    } else {
        None
    }
}

/// Copie chaque asset sous son nom (`sound/step/grass1.ogg`), sauf s'il y est déjà à la bonne taille.
fn copy_named_assets(assets: &Path, target: &Path, index: &AssetIndex) -> Result<()> {
    for (name, object) in &index.objects {
        let relative = Path::new(name);
        // Noms venus de l'index de Mojang, vérifié par son empreinte ; on refuse quand même d'en sortir.
        if !relative.components().all(|part| matches!(part, std::path::Component::Normal(_))) || object.hash.len() < 2 {
            continue;
        }
        let path = target.join(relative);
        if std::fs::metadata(&path).is_ok_and(|meta| meta.len() == object.size) {
            continue;
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::copy(assets.join("objects").join(&object.hash[..2]).join(&object.hash), &path)?;
    }
    Ok(())
}

/// Le JSON d'une version publiée ne change jamais : une copie locale suffit, même hors ligne.
pub(crate) async fn vanilla_json(http: &reqwest::Client, paths: &Paths, id: &str) -> Result<VersionJson> {
    let path = paths.versions.join(id).join(format!("{id}.json"));
    if tokio::fs::metadata(&path).await.is_err() {
        let entry = version_manifest(http)
            .await?
            .versions
            .into_iter()
            .find(|entry| entry.id == id)
            .ok_or_else(|| GameError::InvalidVersion(format!("version {id} inconnue de Mojang")))?;
        ensure(http, &Download {
            url: entry.url,
            path: path.clone(),
            checksum: Some(Checksum::Sha1(entry.sha1)),
            size: None,
            executable: false,
        })
        .await?;
    }
    read_json(&path).await
}

/// Octets à télécharger pour installer `minecraft` : client, bibliothèques, ressources et Java
/// manquants. Rien n'est écrit : le JSON d'une version absente est lu en ligne. Les ressources
/// partagées entre versions sont comptées entières si l'index manque : un majorant. Fabric (un
/// chargeur et quelques bibliothèques, sans taille publiée) n'est pas compté.
pub async fn download_size(http: &reqwest::Client, paths: &Paths, minecraft: &str) -> Result<u64> {
    crate::instances::validate_version_id(minecraft)?;
    let cached = paths.versions.join(minecraft).join(format!("{minecraft}.json"));
    let vanilla: VersionJson = if cached.is_file() {
        read_json(&cached).await?
    } else {
        let entry = version_manifest(http).await?.versions.into_iter().find(|entry| entry.id == minecraft).ok_or_else(|| GameError::InvalidVersion(format!("version {minecraft} inconnue de Mojang")))?;
        http.get(entry.url).send().await?.error_for_status()?.json().await?
    };
    let missing = |path: PathBuf, size: Option<u64>| if path.is_file() { 0 } else { size.unwrap_or(0) };
    let mut total = 0;
    if let Some(client) = vanilla.downloads.as_ref().map(|downloads| &downloads.client) {
        total += missing(paths.versions.join(minecraft).join(format!("{minecraft}.jar")), client.size);
    }
    for library in vanilla.libraries.iter().filter(|library| allowed(&library.rules, &[])) {
        for resolved in [library.resolve(), library.native()].into_iter().flatten() {
            total += missing(paths.libraries.join(&resolved.path), resolved.size);
        }
    }
    if let Some(index) = &vanilla.asset_index {
        total += missing(paths.assets.join("indexes").join(format!("{}.json", index.id)), Some(index.total_size));
    }
    let component = vanilla.java_version.as_ref().map_or(LEGACY_JAVA, |java| java.component.as_str());
    total += java::download_size(http, &paths.runtimes, component).await?;
    Ok(total)
}

/// Dossier de `versions/` du profil de Fabric ou de Quilt (`name` : `fabric-loader`, `quilt-loader`).
fn meta_id(name: &str, minecraft: &str, loader: &str) -> String {
    format!("{name}-{loader}-{minecraft}")
}

/// Dossiers de `versions/` qu'une installation avec ce loader utilise, en plus de Minecraft : à
/// garder au nettoyage. Fabric et Quilt ont un id connu d'avance ; celui de Forge et de NeoForge vient
/// de l'installateur (`1.20.1-forge-47.2.0`, `neoforge-21.1.77`…), on retient donc les versions
/// installées qui portent la version du loader.
pub(crate) fn loader_version_ids(loader: Option<Loader<'_>>, minecraft: &str, installed: &[String]) -> Vec<String> {
    match loader {
        Some(Loader::Fabric(version)) => vec![meta_id("fabric-loader", minecraft, version)],
        Some(Loader::Quilt(version)) => vec![meta_id("quilt-loader", minecraft, version)],
        Some(Loader::Forge(version) | Loader::NeoForge(version)) => installed
            .iter()
            .filter(|id| id.to_lowercase().contains("forge") && id.contains(version))
            .cloned()
            .collect(),
        None => vec![],
    }
}

/// Profil de lancement de Fabric ou de Quilt (`name` : `fabric-loader`, `quilt-loader`), gardé
/// dans les versions après le premier téléchargement.
async fn meta_json(http: &reqwest::Client, paths: &Paths, meta: &str, name: &str, minecraft: &str, loader: &str) -> Result<VersionJson> {
    let id = meta_id(name, minecraft, loader);
    let path = paths.versions.join(&id).join(format!("{id}.json"));
    let download = Download { url: format!("{meta}/{minecraft}/{loader}/profile/json"), path: path.clone(), checksum: None, size: None, executable: false };
    if tokio::fs::metadata(&path).await.is_err() {
        ensure(http, &download).await?;
    }
    match read_json(&path).await {
        Ok(profile) => Ok(profile),
        // Sans empreinte à vérifier, une page d'erreur (portail Wi-Fi) a pu être gardée : retéléchargé.
        Err(_) => {
            tokio::fs::remove_file(&path).await?;
            ensure(http, &download).await?;
            read_json(&path).await
        }
    }
}

pub(crate) async fn maven_sha1(http: &reqwest::Client, url: &str) -> Result<String> {
    let text = http.get(format!("{url}.sha1")).send().await?.error_for_status()?.text().await?;
    Ok(text.split_whitespace().next().unwrap_or_default().to_lowercase())
}

async fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> Result<T> {
    Ok(serde_json::from_slice(&tokio::fs::read(path).await?)?)
}

/// Archives vérifiées par Mojang. Les chemins ZIP restent confinés au dossier de cette version.
fn extract_natives(archives: &[(PathBuf, Vec<String>)], dir: &Path) -> Result<()> {
    std::fs::create_dir_all(dir)?;
    for (path, excluded) in archives {
        let mut archive = zip::ZipArchive::new(std::fs::File::open(path)?)
            .map_err(|_| GameError::InvalidVersion("archive de bibliothèques natives illisible".into()))?;
        for index in 0..archive.len() {
            let mut entry = archive.by_index(index).map_err(|_| GameError::InvalidVersion("bibliothèque native illisible".into()))?;
            let name = entry.name().map_err(|_| GameError::InvalidVersion("chemin de bibliothèque native invalide".into()))?.into_owned();
            if entry.is_dir() || name.starts_with("META-INF/") || excluded.iter().any(|prefix| name.starts_with(prefix)) { continue; }
            let relative = entry.enclosed_name().ok_or_else(|| GameError::InvalidVersion("chemin de bibliothèque native invalide".into()))?;
            let target = dir.join(relative);
            // Déjà extraite : sous Windows, une DLL chargée par un jeu ouvert ne peut pas être réécrite.
            if std::fs::metadata(&target).is_ok_and(|metadata| metadata.len() == entry.size()) { continue; }
            if let Some(parent) = target.parent() { std::fs::create_dir_all(parent)?; }
            std::io::copy(&mut entry, &mut std::fs::File::create(target)?)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod instance_tests {
    use super::*;

    /// Réseau : taille annoncée d'une version absente, sans rien écrire ; puis celle de la 26.2
    /// installée sur le poste (lancer avec `--ignored`).
    #[tokio::test]
    #[ignore]
    async fn announces_download_size() {
        let root = std::env::temp_dir().join(format!("clover-size-{}", rand::random::<u64>()));
        let paths = Paths::from_root(root.clone());
        let size = download_size(&crate::game::download::client(), &paths, "1.20.1").await.unwrap();
        println!("1.20.1 sur un poste neuf : {} Mo", size / 1_000_000);
        assert!(size > 300_000_000 && size < 2_000_000_000);
        assert!(!root.exists(), "rien d'écrit");
        let home = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap();
        let installed = Paths::from_root(std::path::PathBuf::from(home).join(".cloverlauncher"));
        println!("26.2 installée : {} octets", download_size(&crate::game::download::client(), &installed, "26.2").await.unwrap());
    }

    #[test]
    fn native_extraction_excludes_metadata_and_refuses_traversal() {
        use std::io::Write;
        let root = std::env::temp_dir().join(format!("clover-native-test-{}", rand::random::<u64>()));
        std::fs::create_dir_all(&root).unwrap();
        let file = root.join("native.jar");
        let mut archive = zip::ZipWriter::new(std::fs::File::create(&file).unwrap());
        for name in ["META-INF/manifest", "ignore/notice", "native.dll"] {
            archive.start_file(name, zip::write::SimpleFileOptions::default()).unwrap();
            archive.write_all(b"native").unwrap();
        }
        archive.finish().unwrap();
        let natives = root.join("natives");
        extract_natives(&[(file.clone(), vec!["ignore/".into()])], &natives).unwrap();
        assert_eq!(std::fs::read(natives.join("native.dll")).unwrap(), b"native");
        assert!(!natives.join("META-INF").exists() && !natives.join("ignore").exists());
        let mut archive = zip::ZipWriter::new(std::fs::File::create(&file).unwrap());
        archive.start_file("../escape.dll", zip::write::SimpleFileOptions::default()).unwrap();
        archive.write_all(b"unsafe").unwrap(); archive.finish().unwrap();
        assert!(extract_natives(&[(file, vec![])], &natives).is_err());
        assert!(!root.join("escape.dll").exists());
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    #[ignore = "anciens profils Mojang, réseau requis"]
    async fn legacy_and_modern_vanilla_profiles_build_launchable_arguments() {
        let root = std::env::temp_dir().join(format!("clover-legacy-profile-{}", rand::random::<u64>()));
        let paths = Paths::from_root(root.clone());
        let http = super::super::download::client();
        let session = crate::auth::Session { profile: crate::auth::Profile { uuid: "test".into(), name: "Joueur".into(), skin: None, capes: vec![] }, minecraft_token: "synthetic-test-token".into(), expires_at: u64::MAX };
        let options = crate::game::LaunchOptions { memory_mb: Some(2048), java_args: vec![], fullscreen: false, resolution: None, graphics_backend: None, enabled_mods: None, disabled_personal_mods: vec![], clover_mods: vec![] };
        for id in ["a1.2.6", "b1.7.3", "1.0", "1.5.2", "1.6.4", "1.7.10", "1.8.9", "1.12.2", "1.16.5", "1.17.1", "1.18.2", "1.19.4", "1.20.1", "1.21.11", "26.1.2"] {
            let vanilla = vanilla_json(&http, &paths, id).await.unwrap();
            // Sans `javaVersion` (Alpha, 1.6.4…) : `LEGACY_JAVA`.
            assert!(vanilla.java_version.is_some() || !matches!(id, "1.8.9" | "1.21.11" | "26.1.2"), "{id}");
            let classpath: Vec<_> = vanilla.libraries.iter().filter(|library| allowed(&library.rules, &[])).filter_map(|library| library.resolve()).map(|library| paths.libraries.join(library.path)).collect();
            if matches!(id, "1.8.9" | "1.12.2" | "1.16.5" | "1.17.1" | "1.18.2") { assert!(vanilla.libraries.iter().any(|library| library.native().is_some()), "{id}"); }
            let installation = Installation { java: "java".into(), vanilla, loader: None, classpath, logging_argument: None };
            let arguments = crate::game::launch::build_arguments(&paths, &installation, &session, None, &options).unwrap();
            assert!(!arguments.iter().any(|argument| argument.contains("${")), "{id}");
            assert!(arguments.contains(&"-cp".into()));
            assert!(arguments.contains(&"--gameDir".into()));
            assert!(!arguments.contains(&"--quickPlayMultiplayer".into()));
        }
        std::fs::remove_dir_all(root).unwrap();
    }
    #[tokio::test]
    #[ignore = "réseau : installe Minecraft 1.8.9 sous Legacy Fabric et affiche la commande de lancement"]
    async fn legacy_fabric_installs_with_the_clover_mod() {
        let root = std::env::temp_dir().join("clover-legacy-fabric");
        let paths = Paths::from_root(root.clone());
        let http = super::super::download::client();
        let minecraft = std::env::var("CLOVER_E2E_MINECRAFT").unwrap_or_else(|_| "1.8.9".into());
        let loader = crate::instances::loaders(&root, &minecraft).await.unwrap().remove(0);
        let installation = install_version(&http, &paths, &minecraft, Some(Loader::Fabric(&loader)), &|_| {}).await.unwrap();
        assert_eq!(installation.loader.as_ref().unwrap().id, format!("fabric-loader-{loader}-{minecraft}"));
        let session = crate::auth::Session { profile: crate::auth::Profile { uuid: "00000000000000000000000000000001".into(), name: "Joueur".into(), skin: None, capes: vec![] }, minecraft_token: "synthetic-test-token".into(), expires_at: u64::MAX };
        let empty = root.join("vanilla-mods");
        std::fs::create_dir_all(&empty).unwrap();
        let options = crate::game::LaunchOptions {
            memory_mb: Some(2048),
            java_args: vec![format!("-Dfabric.modsFolder={}", empty.display()), "-Dcloverclient.selftest=true".into()],
            fullscreen: false,
            resolution: None,
            graphics_backend: None,
            enabled_mods: None,
            disabled_personal_mods: vec![],
            clover_mods: super::super::client_mod::install(&root.join("client-mods"), &minecraft).into_iter().collect(),
        };
        assert_eq!(options.clover_mods.len(), 1);
        let server = crate::game::launch::QuickPlay::Server("127.0.0.1:25599".into());
        let arguments = crate::game::launch::build_arguments(&paths, &installation, &session, Some(&server), &options).unwrap();
        println!("E2E-JAVA {}", installation.java.display());
        println!("E2E-ARGS {}", serde_json::to_string(&arguments).unwrap());
    }

    #[test]
    fn old_versions_take_legacy_fabric() {
        for version in ["1.7.10", "1.8.9", "1.12.2", "1.13.2"] {
            assert_eq!(fabric_meta_url(version), LEGACY_FABRIC_META_URL, "{version}");
        }
        for version in ["1.14.4", "1.20.1", "1.21.11", "26.1", "26.3"] {
            assert_eq!(fabric_meta_url(version), FABRIC_META_URL, "{version}");
        }
    }

    #[test]
    fn the_kept_versions_cover_every_loader() {
        let installed: Vec<String> = ["1.20.1-forge-47.2.0", "1.20.1-forge-47.1.0", "neoforge-21.1.77", "neoforge-21.1.1", "fabric-loader-0.16.0-1.21.1", "1.21.1"].map(str::to_owned).into();
        let ids = |loader, minecraft| loader_version_ids(Some(loader), minecraft, &installed);
        assert_eq!(ids(Loader::Fabric("0.16.0"), "1.21.1"), ["fabric-loader-0.16.0-1.21.1"]);
        assert_eq!(ids(Loader::Quilt("0.26.0"), "1.20.1"), ["quilt-loader-0.26.0-1.20.1"]);
        assert_eq!(ids(Loader::Forge("47.2.0"), "1.20.1"), ["1.20.1-forge-47.2.0"]);
        assert_eq!(ids(Loader::NeoForge("21.1.77"), "1.21.1"), ["neoforge-21.1.77"]);
        assert!(loader_version_ids(None, "1.21.1", &installed).is_empty());
    }

    #[tokio::test]
    #[ignore = "profil officiel de Quilt, réseau requis"]
    async fn reads_the_quilt_profile() {
        let root = std::env::temp_dir().join(format!("clover-quilt-proof-{}", rand::random::<u64>()));
        let paths = Paths::from_root(root.clone());
        let loaders = crate::instances::quilt_loaders(&root, "1.21.1").await.unwrap();
        assert!(loaders.iter().all(|version| !version.contains('-')), "les bêtas ne passent qu'à défaut de stables");
        assert!(crate::game::forge::numeric(&loaders[0]) >= crate::game::forge::numeric(&loaders[loaders.len() - 1]));
        let quilt = meta_json(&super::super::download::client(), &paths, QUILT_META_URL, "quilt-loader", "1.21.1", &loaders[0]).await.unwrap();
        assert_eq!(quilt.id, format!("quilt-loader-{}-1.21.1", loaders[0]));
        assert!(quilt.main_class.as_ref().is_some_and(|class| class.contains("KnotClient")));
        assert!(quilt.libraries.iter().all(|library| library.resolve().is_some()));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    #[ignore = "profils officiels Mojang et Fabric, réseau requis"]
    async fn reads_personal_profiles_and_builds_real_launch_arguments() {
        let root = std::env::temp_dir().join(format!("clover-profile-proof-{}", rand::random::<u64>()));
        let paths = Paths::from_root(root.clone());
        let http = super::super::download::client();
        let vanilla = vanilla_json(&http, &paths, "1.20.1").await.unwrap();
        let loaders = crate::instances::loaders(&root, "1.20.1").await.unwrap();
        let fabric = meta_json(&http, &paths, FABRIC_META_URL, "fabric-loader", "1.20.1", &loaders[0]).await.unwrap();
        assert_eq!(vanilla.id, "1.20.1");
        assert!(!vanilla.arguments.jvm.is_empty());
        assert!(!vanilla.arguments.game.is_empty());
        assert!(vanilla.java_version.is_some());
        assert!(fabric.main_class.as_ref().is_some_and(|class| class.contains("KnotClient")));
        let libraries = merge_libraries(&fabric.libraries, &vanilla.libraries);
        assert!(libraries.iter().filter(|library| allowed(&library.rules, &[])).all(|library| library.resolve().is_some()));
        let classpath = libraries.iter().filter(|library| allowed(&library.rules, &[])).filter_map(|library| library.resolve()).map(|library| paths.libraries.join(library.path)).collect();
        let mut installation = Installation { java: "java".into(), vanilla, loader: None, classpath, logging_argument: None };
        let session = crate::auth::Session { profile: crate::auth::Profile { uuid: "test".into(), name: "Joueur".into(), skin: None, capes: vec![] }, minecraft_token: "synthetic-test-token".into(), expires_at: u64::MAX };
        let options = crate::game::LaunchOptions { memory_mb: Some(4096), java_args: vec![], fullscreen: false, resolution: None, graphics_backend: None, enabled_mods: None, disabled_personal_mods: vec![], clover_mods: vec![] };
        let arguments = crate::game::launch::build_arguments(&paths, &installation, &session, None, &options).unwrap();
        assert!(!arguments.iter().any(|argument| argument.contains("${")));
        assert!(!arguments.contains(&"--quickPlayMultiplayer".into()));
        installation.loader = Some(fabric);
        let arguments = crate::game::launch::build_arguments(&paths, &installation, &session, None, &options).unwrap();
        assert!(!arguments.iter().any(|argument| argument.contains("${")));
        assert!(arguments.iter().any(|argument| argument.contains("KnotClient")));
        std::fs::remove_dir_all(root).unwrap();
    }
}
