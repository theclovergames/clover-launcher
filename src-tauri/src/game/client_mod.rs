//! Mod Clover (`mod/`) des instances Fabric et Quilt du joueur, comme dans Clover Games : le trèfle
//! des joueurs du launcher, dans la tablist et au-dessus des têtes. Un JAR par époque de Minecraft,
//! de la 1.7.10 à la dernière (Legacy Fabric avant la 1.14), embarqué dans le launcher
//! (`client-mods/`, voir `build.rs`).

use std::path::{Path, PathBuf};

use super::{modrinth, personal};

include!(concat!(env!("OUT_DIR"), "/client_mods.rs"));

/// JAR du mod fait pour `minecraft`, écrit dans `dir` s'il n'y est pas déjà à l'identique. `None`
/// pour une version qu'aucun ne couvre, ou une préversion : son API peut déjà avoir changé.
pub fn install(dir: &Path, minecraft: &str) -> Option<PathBuf> {
    let (name, bytes) = for_minecraft(minecraft)?;
    let path = dir.join(name);
    if std::fs::read(&path).ok().as_deref() != Some(bytes) {
        std::fs::create_dir_all(dir).ok()?;
        std::fs::write(&path, bytes).ok()?;
    }
    Some(path)
}

/// Un JAR du mod est-il fait pour `minecraft` ?
pub fn covers(minecraft: &str) -> bool {
    for_minecraft(minecraft).is_some()
}

/// Identifiants qui fournissent déjà le chargeur de ressources de Fabric (`fabric` : nom de la
/// Fabric API avant la 1.16).
const FABRIC_API_IDS: [&str; 5] = ["fabric-api", "fabric", "quilted_fabric_api", "fabric-resource-loader-v0", "fabric-resource-loader-v1"];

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
    // shortcut: les mods Quilt ne sont pas lus ici, Quilted Fabric API est reconnue à son nom de fichier.
    let name = path.file_name().unwrap_or_default().to_string_lossy().to_lowercase();
    personal::fabric_id(path).is_some_and(|id| FABRIC_API_IDS.contains(&id.as_str())) || name.contains("quilted-fabric-api") || name.contains("qfapi")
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

    #[test]
    fn each_release_gets_one_jar_and_previews_none() {
        assert!(JARS.len() >= 28, "JAR du mod Clover manquants dans client-mods/");
        for version in ["1.7.10", "1.8.9", "1.9.4", "1.10.2", "1.11.2", "1.12.2", "1.13.2", "1.14.4", "1.15.2", "1.16", "1.16.5", "1.17.1", "1.18.2", "1.19", "1.19.4", "1.20.1", "1.20.4", "1.20.6", "1.21", "1.21.3", "1.21.5", "1.21.7", "1.21.10", "1.21.11", "26.1", "26.2.1", "26.3"] {
            let matching: Vec<_> = JARS.iter().filter(|(_, bytes)| crate::game::personal::fabric_accepts(bytes, version)).map(|(name, _)| *name).collect();
            assert_eq!(matching.len(), 1, "{version} : {matching:?}");
        }
        for version in ["1.6.4", "1.21.5-pre1", "25w14a", "26.4-snapshot-1"] {
            assert!(for_minecraft(version).is_none(), "{version}");
        }
        assert_eq!(for_minecraft("1.21.3").map(|(name, _)| name), Some("cloverclient-1.21.4.jar"));
    }

    #[tokio::test]
    async fn fabric_api_is_reused_and_skipped_when_present() {
        let dir = std::env::temp_dir().join(format!("clover-fabric-api-{}", rand::random::<u64>()));
        let http = reqwest::Client::new();
        let cached = dir.join("fabric-api/1.21.3/fabric-api-0.114.1+1.21.3.jar");
        std::fs::create_dir_all(cached.parent().unwrap()).unwrap();
        std::fs::write(&cached, b"f").unwrap();
        assert_eq!(fabric_api(&http, &dir, "1.21.3", &[]).await, Some(cached));
        let qfapi = dir.join("qfapi-7.7.0_qsl-6.2.0_fabric-api-0.92.2_mc-1.20.1.jar");
        assert_eq!(fabric_api(&http, &dir, "1.21.3", &[qfapi]).await, None);
        assert_eq!(fabric_api(&http, &dir, "1.21.5-pre1", &[]).await, None);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
