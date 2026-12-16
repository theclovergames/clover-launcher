//! Le launcher embarque les variantes Fabric et FML du client Clover. Leurs plages Minecraft
//! proviennent des mêmes propriétés Gradle. Seule la variante du chargeur actif est installée.

use std::path::{Path, PathBuf};

use super::{modrinth, personal};
use super::personal::ModLoader;

include!(concat!(env!("OUT_DIR"), "/client_mods.rs"));

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClientMode {
    Off,
    Native,
    Compatibility,
}

pub fn fml_jar(minecraft: &str) -> Option<(&'static str, &'static [u8])> {
    let (name, _) = for_minecraft(minecraft)?;
    FML_JARS.iter().copied().find(|(candidate, _)| *candidate == name)
}

/// JAR du mod fait pour `minecraft`, écrit dans `dir` s'il n'y est pas déjà à l'identique. `None`
/// pour une version qu'aucun ne couvre, ou une préversion : son API peut déjà avoir changé.
pub fn install(dir: &Path, minecraft: &str) -> Option<PathBuf> {
    write_jar(dir, for_minecraft(minecraft)?)
}

fn write_jar(dir: &Path, (name, bytes): (&str, &[u8])) -> Option<PathBuf> {
    let path = dir.join(name);
    if std::fs::read(&path).ok().as_deref() != Some(bytes) {
        crate::storage::write_atomically(&path, bytes).ok()?;
    }
    Some(path)
}

/// Le chemin de l'agent ne vient jamais des arguments du joueur ou du modpack.
pub fn compatibility_argument(root: &Path) -> super::Result<String> {
    let bytes = include_bytes!("../../client-mods/compat/clover-compat.jar");
    let dir = root.join("client-mods");
    if dir.to_string_lossy().contains('=') {
        return Err(super::GameError::Refused("Le module Clover nécessite un dossier sans signe égal.".into()));
    }
    let path = write_jar(&dir, ("clover-compat.jar", bytes))
        .ok_or_else(|| super::GameError::Refused("Impossible de préparer le module local Clover.".into()))?;
    Ok(format!("-javaagent:{}", path.display()))
}

/// FML lit le dossier mods du jeu. La copie de référence permet au launcher de la reconnaître
/// au prochain changement d'instance, même si les deux instances partagent le même dossier.
pub fn install_fml(root: &Path, minecraft: &str, loader: ModLoader, mods: &[PathBuf]) -> Option<PathBuf> {
    if loader == ModLoader::Fabric {
        return None;
    }
    let jar @ (name, _) = fml_jar(minecraft)?;
    if mods.iter().any(|path| path.file_name().is_some_and(|n| n.eq_ignore_ascii_case(std::ffi::OsStr::new(name))) || provides_clover(path)) {
        return None;
    }
    write_jar(&root.join("client-mods/fml"), jar)
}

pub fn provides_clover(path: &Path) -> bool {
    let Ok(file) = std::fs::File::open(path) else { return false };
    let Ok(mut archive) = zip::ZipArchive::new(file) else { return false };
    let present = archive.by_name("fr/clovergames/client/CloverClient.class").is_ok();
    present
}

/// Un JAR du mod est-il fait pour `minecraft` ?
pub fn covers(minecraft: &str) -> bool {
    for_minecraft(minecraft).is_some()
}

/// Identifiants qui fournissent déjà le chargeur de ressources de Fabric (`fabric` : nom de la
/// Fabric API avant la 1.16).
const FABRIC_API_IDS: [&str; 4] = ["fabric-api", "fabric", "fabric-resource-loader-v0", "fabric-resource-loader-v1"];

/// Fabric API pour `minecraft`, ajoutée à côté du mod Clover quand aucun des `mods` du joueur ne la
/// fournit : sans elle, Fabric ne charge pas les ressources du mod et le trèfle perd son icône.
/// Téléchargée une fois depuis Modrinth (empreinte vérifiée), puis gardée dans `dir`. `None` si
/// elle est déjà là, hors ligne ou sans version pour `minecraft` : le mod affiche alors ☘.
pub async fn fabric_api(http: &reqwest::Client, dir: &Path, minecraft: &str, mods: &[PathBuf]) -> Option<PathBuf> {
    // Les JAR d'avant la 1.14 dessinent le trèfle eux-mêmes, sans ressources.
    if for_minecraft(minecraft).is_none() || super::install::legacy_fabric(minecraft) || mods.iter().any(|path| provides_fabric_api(path)) {
        return None;
    }
    let dir = dir.join("fabric-api").join(minecraft);
    // shortcut: la version gardée n'est jamais mise à jour ; vider `dir` pour en reprendre une.
    let cached = std::fs::read_dir(&dir).into_iter().flatten().flatten().map(|entry| entry.path()).find(|path| path.extension().is_some_and(|ext| ext == "jar"));
    if cached.is_some() {
        return cached;
    }
    let found = match modrinth::compatible_version(http, "fabric-api", &["fabric"], Some(minecraft)).await {
        Ok(found) => found?,
        Err(error) => {
            eprintln!("[mod Clover] Fabric API {minecraft} introuvable : {error}");
            return None;
        }
    };
    match personal::download(http, &dir, &found).await {
        Ok(name) => Some(dir.join(name)),
        Err(error) => {
            eprintln!("[mod Clover] Fabric API {minecraft} non téléchargée : {error}");
            None
        }
    }
}

fn provides_fabric_api(path: &Path) -> bool {
    personal::fabric_id(path).is_some_and(|id| FABRIC_API_IDS.contains(&id.as_str()))
}

fn for_minecraft(minecraft: &str) -> Option<(&'static str, &'static [u8])> {
    if !minecraft.split('.').all(|part| part.parse::<u32>().is_ok()) {
        return None;
    }
    JARS.iter().copied().find(|(_, bytes)| super::personal::fabric_accepts(bytes, minecraft))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn disabling_clover_removes_only_the_managed_fml_copy() {
        let root = std::env::temp_dir().join(format!("clover-disable-{}", rand::random::<u64>()));
        let active = root.join("mods");
        let personal = root.join("personal-mods");
        let client = install_fml(&root, "1.21.1", ModLoader::Forge, &[]).unwrap();
        super::super::mods::sync_personal(&active, &[client]).await.unwrap();
        std::fs::write(active.join("autre.jar"), b"personnel").unwrap();
        let placed = crate::instances::personal_mods_dirs(&root);
        assert_eq!(super::super::mods::adopt_unknown(&active, &personal, &placed, None).await.unwrap(), ["autre.jar"]);
        super::super::mods::sync_personal(&active, &[personal.join("autre.jar")]).await.unwrap();
        assert_eq!(std::fs::read_dir(&active).unwrap().count(), 1);
        assert_eq!(std::fs::read(active.join("autre.jar")).unwrap(), b"personnel");
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn compatibility_uses_the_embedded_jar_only() {
        let root = std::env::temp_dir().join(format!("clover-compat-{}", rand::random::<u64>()));
        let path = root.join("client-mods").join("clover-compat.jar");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, b"invalide").unwrap();
        let arg = compatibility_argument(&root).unwrap();
        assert_eq!(arg, format!("-javaagent:{}", path.display()));
        assert!(super::super::launch::validate_java_args(&arg).is_err());
        assert!(compatibility_argument(&root.join("a=b")).is_err());
        let mut archive = zip::ZipArchive::new(std::fs::File::open(&path).unwrap()).unwrap();
        assert!(archive.by_name("fr/clovergames/client/ui/Agent.class").is_ok());
        assert!(archive.by_name("render/fr/clovergames/client/ui/Overlay.class").is_ok());
        assert!(archive.by_name("org/objectweb/asm/ClassReader.class").is_err());
        drop(archive);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[tokio::test]
    async fn fml_uses_its_own_jar_and_leaves_personal_mods_alone() {
        let root = std::env::temp_dir().join(format!("clover-fml-{}", rand::random::<u64>()));
        for (version, loader) in [
            ("1.20.4", ModLoader::NeoForge), ("1.20.1", ModLoader::Forge),
            ("26.2", ModLoader::Fabric), ("26.4-snapshot-1", ModLoader::NeoForge),
        ] {
            assert!(install_fml(&root, version, loader, &[]).is_none());
        }
        let early = install_fml(&root, "1.21.1", ModLoader::NeoForge, &[]).unwrap();
        assert_eq!(install_fml(&root, "1.21.1", ModLoader::Forge, &[]), Some(early.clone()));
        assert!(install_fml(&root, "1.20.5", ModLoader::Forge, &[]).is_some());
        assert!(provides_clover(&early));
        let forge = install_fml(&root, "26.2", ModLoader::Forge, &[]).unwrap();
        assert_eq!(install_fml(&root, "26.2", ModLoader::NeoForge, &[]), Some(forge.clone()));
        let active = root.join("mods");
        let personal = root.join("personal-mods");
        super::super::mods::sync_personal(&active, &[forge]).await.unwrap();
        let placed = crate::instances::personal_mods_dirs(&root);
        assert!(super::super::mods::adopt_unknown(&active, &personal, &placed, None).await.unwrap().is_empty());
        let copy = active.join("renomme.jar");
        std::fs::rename(active.join("cloverclient-26.2.jar"), &copy).unwrap();
        assert!(install_fml(&root, "26.2", ModLoader::Forge, &[copy]).is_none());
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn each_release_gets_one_jar_and_previews_none() {
        assert!(JARS.len() >= 33, "JAR du mod Clover manquants dans client-mods/");
        assert!(FML_JARS.len() >= 11, "JAR Forge et NeoForge manquants dans client-mods/fml/");
        for version in ["1.3.1", "1.3.2", "1.4.2", "1.4.7", "1.5", "1.5.2", "1.6.1", "1.6.4"] {
            assert!(covers(version), "{version}");
        }
        for version in ["1.7.10", "1.8.9", "1.9.4", "1.10.2", "1.11.2", "1.12.2", "1.13.2", "1.14.4", "1.15.2", "1.16", "1.16.5", "1.17.1", "1.18.2", "1.19", "1.19.4", "1.20.1", "1.20.4", "1.20.6", "1.21", "1.21.3", "1.21.5", "1.21.7", "1.21.10", "1.21.11", "26.1", "26.2.1", "26.3", "26.4"] {
            let matching: Vec<_> = JARS.iter().filter(|(_, bytes)| crate::game::personal::fabric_accepts(bytes, version)).map(|(name, _)| *name).collect();
            assert_eq!(matching.len(), 1, "{version} : {matching:?}");
        }
        for version in ["1.14", "1.14.1", "1.14.2", "1.14.3"] {
            assert_eq!(for_minecraft(version).map(|(name, _)| name), Some("cloverclient-1.14.4.jar"), "{version}");
        }
        for version in ["a1.2.6", "b1.7.3", "1.2.5", "1.21.5-pre1", "25w14a", "26.4-snapshot-1"] {
            assert!(for_minecraft(version).is_none(), "{version}");
        }
        assert_eq!(for_minecraft("1.21.3").map(|(name, _)| name), Some("cloverclient-1.21.4.jar"));
    }

    #[tokio::test]
    async fn fabric_api_is_reused_from_its_cache() {
        let dir = std::env::temp_dir().join(format!("clover-fabric-api-{}", rand::random::<u64>()));
        let http = reqwest::Client::new();
        let cached = dir.join("fabric-api/1.21.3/fabric-api-0.114.1+1.21.3.jar");
        std::fs::create_dir_all(cached.parent().unwrap()).unwrap();
        std::fs::write(&cached, b"f").unwrap();
        assert_eq!(fabric_api(&http, &dir, "1.21.3", &[]).await, Some(cached));
        assert_eq!(fabric_api(&http, &dir, "1.21.5-pre1", &[]).await, None);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
