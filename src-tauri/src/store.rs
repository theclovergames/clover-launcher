//! Réglages et liste des comptes, gardés dans `~/.cloverlauncher/launcher.json`.
//!
//! Les secrets n'y sont jamais : jetons et sessions restent dans le coffre du système (`auth`).
//! Un fichier absent ou illisible redonne les valeurs par défaut, sans bloquer le démarrage.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Réglages modifiables dans l'interface. Mêmes noms que le type `Settings` du front.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub start_with_system: bool,
    pub keep_in_tray: bool,
    pub auto_update: bool,
    pub beta_channel: bool,
    pub system_notifications: bool,
    /// Son des nouveaux messages et demandes d'amis (celui du site).
    pub message_sound: bool,
    pub scale: u32,
    pub animations: String,
    pub animated_skin: bool,
    /// Couleur principale (`emerald`, `diamond`…), teinte du bandeau de l'accueil (`forest`…),
    /// forme des coins (`rounded` ou `square`) et style des blocs (`minecraft` ou `mira`, celui de
    /// shadcn/ui) ; valeurs lues par le front.
    pub accent: String,
    pub hero: String,
    pub corners: String,
    pub ui_style: String,
    /// Météo réelle chez le joueur dans le ciel de l'accueil ; désactivée, le relais n'est plus appelé.
    pub sky_weather: bool,
    pub memory_auto: bool,
    pub memory_gb: u32,
    pub fullscreen: bool,
    /// Taille de la fenêtre du jeu au lancement ; `None` : celle du jeu (854 × 480).
    pub resolution: Option<Resolution>,
    /// `default`, `opengl` ou `vulkan` : API graphique de Minecraft 26.2 et plus récent ; `default`
    /// laisse le choix fait en jeu.
    pub graphics_backend: String,
    /// `keep`, `minimize` ou `quit`.
    pub on_launch: String,
    /// Arguments Java réglés pour Minecraft (`game::launch::OPTIMIZED_JAVA_ARGS`) ; une instance
    /// peut faire autrement.
    pub optimized_java: bool,
    pub java_args: String,
    pub discord_presence: bool,
    pub crash_reports: bool,
    /// Journaux et rapports de plantage de toutes les instances supprimés au démarrage passé ce
    /// nombre de jours ; 0 : gardés pour toujours (voir `storage`).
    pub log_retention_days: u32,
    /// Fichiers téléchargés en même temps (jeu, mods, modpacks, serveurs) : moins sur une connexion
    /// lente ou partagée, plus sur la fibre. Borné par `game::download::set_parallel`.
    pub parallel_downloads: u32,
    /// Mods du catalogue choisis ; `None` = mods activés par défaut dans le manifeste.
    pub enabled_mods: Option<Vec<String>>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            start_with_system: false,
            keep_in_tray: true,
            auto_update: true,
            beta_channel: false,
            system_notifications: true,
            message_sound: true,
            scale: 100,
            animations: "system".into(),
            animated_skin: true,
            accent: "emerald".into(),
            hero: "forest".into(),
            corners: "rounded".into(),
            ui_style: "minecraft".into(),
            sky_weather: true,
            memory_auto: true,
            memory_gb: 4,
            fullscreen: false,
            resolution: None,
            graphics_backend: "default".into(),
            on_launch: "minimize".into(),
            optimized_java: true,
            java_args: String::new(),
            discord_presence: true,
            // Consentement RGPD : désactivé tant que le joueur ne l'a pas donné.
            crash_reports: false,
            log_retention_days: 14,
            parallel_downloads: 16,
            enabled_mods: None,
        }
    }
}

/// Fenêtre du jeu, en pixels.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Resolution {
    pub width: u32,
    pub height: u32,
}

/// Compte connu du launcher (pas de secret : uuid, pseudo, skin pour la tête dans la liste).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountRef {
    pub uuid: String,
    pub name: String,
    pub skin_url: Option<String>,
}

/// Serveur rejoint en jeu, d'après le journal Quick Play de Minecraft (`game::quick_play`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RecentServer {
    pub address: String,
    /// Nom donné dans la liste des serveurs du jeu, ou nom par défaut pour une connexion directe.
    pub name: String,
}

/// Assez pour que les serveurs Clover Games (Lobby, modes), filtrés par l'accueil, ne chassent pas
/// les autres de l'historique.
const RECENT_SERVERS: usize = 16;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Stored {
    pub settings: Settings,
    pub accounts: Vec<AccountRef>,
    pub active_account: Option<String>,
    /// Premier lancement terminé.
    pub onboarded: bool,
    /// Fichiers de « Mes mods » désactivés ; un mod ajouté est activé d'office.
    pub disabled_personal_mods: Vec<String>,
    /// Serveurs rejoints en jeu, du plus récent au plus ancien.
    pub recent_servers: Vec<RecentServer>,
    pub instances: Vec<crate::instances::Instance>,
    pub selected_instance: Option<String>,
    pub expert_instances: bool,
    pub last_launched_instance: Option<String>,
    pub clover_last_played: Option<u64>,
    /// Clover Games épinglée en haut de la liste des instances.
    pub clover_pinned: bool,
    /// Noms donnés dans le launcher aux serveurs rejoints, par adresse en minuscules.
    pub server_names: std::collections::BTreeMap<String, String>,
    /// Réglages propres à l'instance Clover Games (son nom, lui, ne change pas).
    pub clover_memory_mb: Option<u64>,
    pub clover_java_args: Option<String>,
    pub clover_optimized_java: Option<bool>,
    /// Version de Minecraft du serveur déjà annoncée au joueur : un changement du manifeste
    /// (26.2 → 26.4) est signalé une fois.
    pub server_minecraft: Option<String>,
}

/// Instances Quilt d'avant son retrait : relues en Fabric, sans version de loader (celles de Quilt
/// n'existent pas chez Fabric ; la plus récente est prise au lancement).
fn without_quilt(bytes: Vec<u8>) -> Vec<u8> {
    use serde_json::Value;
    let Ok(mut value) = serde_json::from_slice::<Value>(&bytes) else { return bytes };
    let mut changed = false;
    for instance in value.get_mut("instances").and_then(Value::as_array_mut).into_iter().flatten() {
        if instance.get("kind").and_then(Value::as_str) == Some("quilt") {
            instance["kind"] = "fabric".into();
            instance["loader"] = Value::Null;
            changed = true;
        }
    }
    if changed { serde_json::to_vec(&value).unwrap_or(bytes) } else { bytes }
}

impl Stored {
    /// Fichier absent : valeurs par défaut. Fichier illisible : copie en `.bak` avant de repartir
    /// de ce qui est récupérable (instances lues une à une), pour qu'une sauvegarde ne l'écrase pas.
    pub fn load(path: &Path) -> Self {
        let Ok(bytes) = std::fs::read(path) else { return Self::default() };
        let bytes = without_quilt(bytes);
        if let Ok(stored) = serde_json::from_slice(&bytes) {
            return stored;
        }
        let _ = std::fs::write(path.with_extension("json.bak"), &bytes);
        Self::salvage(&bytes)
    }

    fn salvage(bytes: &[u8]) -> Self {
        let Ok(mut value) = serde_json::from_slice::<serde_json::Value>(bytes) else { return Self::default() };
        let Some(object) = value.as_object_mut() else { return Self::default() };
        let instances: Vec<crate::instances::Instance> = match object.remove("instances") {
            Some(serde_json::Value::Array(entries)) => entries.into_iter().filter_map(|entry| serde_json::from_value(entry).ok()).collect(),
            _ => vec![],
        };
        let mut stored: Self = serde_json::from_value(value).unwrap_or_default();
        stored.instances = instances;
        stored
    }

    /// Écriture atomique : un plantage pendant l'écriture ne laisse jamais un fichier tronqué.
    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        crate::storage::write_atomically(path, &serde_json::to_vec_pretty(self).expect("réglages sérialisables"))
    }

    /// Ajoute ou met à jour un compte ; le premier compte ajouté devient le compte actif.
    pub fn upsert_account(&mut self, account: AccountRef) {
        match self.accounts.iter_mut().find(|existing| existing.uuid == account.uuid) {
            Some(existing) => *existing = account,
            None => {
                if self.active_account.is_none() {
                    self.active_account = Some(account.uuid.clone());
                }
                self.accounts.push(account);
            }
        }
    }

    /// Retire un compte ; si c'était le compte actif, le suivant de la liste le devient.
    pub fn remove_account(&mut self, uuid: &str) {
        self.accounts.retain(|account| account.uuid != uuid);
        if self.active_account.as_deref() == Some(uuid) {
            self.active_account = self.accounts.first().map(|account| account.uuid.clone());
        }
    }

    /// Place `server` en tête des serveurs récents ; `false` s'il y était déjà (rien à enregistrer).
    pub fn remember_server(&mut self, server: RecentServer) -> bool {
        if self.recent_servers.first() == Some(&server) {
            return false;
        }
        self.recent_servers.retain(|known| known.address != server.address);
        self.recent_servers.insert(0, server);
        self.recent_servers.truncate(RECENT_SERVERS);
        true
    }
}

pub fn path(root: &Path) -> PathBuf {
    root.join("launcher.json")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn account(uuid: &str) -> AccountRef {
        AccountRef { uuid: uuid.into(), name: uuid.into(), skin_url: None }
    }

    #[test]
    fn first_account_becomes_active_and_removal_falls_back() {
        let mut stored = Stored::default();
        stored.upsert_account(account("a"));
        stored.upsert_account(account("b"));
        assert_eq!(stored.active_account.as_deref(), Some("a"));
        stored.remove_account("a");
        assert_eq!(stored.active_account.as_deref(), Some("b"));
        stored.remove_account("b");
        assert_eq!(stored.active_account, None);
    }

    #[test]
    fn remembered_server_moves_to_front_once() {
        let server = |address: &str| RecentServer { address: address.into(), name: "Serveur Minecraft".into() };
        let mut stored = Stored::default();
        assert!(stored.remember_server(server("a")));
        assert!(stored.remember_server(server("b")));
        assert!(!stored.remember_server(server("b")));
        assert!(stored.remember_server(server("a")));
        assert_eq!(stored.recent_servers, [server("a"), server("b")]);
        for index in 0..RECENT_SERVERS + 4 {
            stored.remember_server(server(&index.to_string()));
        }
        assert_eq!(stored.recent_servers.len(), RECENT_SERVERS);
    }

    #[test]
    fn quilt_instances_are_read_as_fabric_without_loader() {
        let path = std::env::temp_dir().join(format!("clover-store-quilt-{}.json", rand::random::<u64>()));
        let instance = |id: &str, kind: &str, loader: &str| {
            format!(r#"{{"id":"{id}","name":"{id}","kind":"{kind}","minecraft":"1.21.1","loader":"{loader}","memoryMb":null}}"#)
        };
        std::fs::write(&path, format!(r#"{{"instances":[{},{}]}}"#, instance("q", "quilt", "0.26.0"), instance("f", "fabric", "0.16.9"))).unwrap();
        let stored = Stored::load(&path);
        let _ = std::fs::remove_file(&path);
        let kinds: Vec<_> = stored.instances.iter().map(|instance| (instance.kind, instance.loader.as_deref())).collect();
        use crate::instances::Kind;
        assert_eq!(kinds, [(Kind::Fabric, None), (Kind::Fabric, Some("0.16.9"))]);
    }

    #[test]
    fn unknown_or_missing_fields_fall_back_to_defaults() {
        let stored: Stored = serde_json::from_str(r#"{"settings": {"memoryGb": 8, "ancienChamp": 1}}"#).unwrap();
        assert_eq!(stored.settings.memory_gb, 8);
        assert!(stored.settings.keep_in_tray);
        assert!(!stored.settings.crash_reports);
    }

    #[test]
    fn an_unreadable_file_is_backed_up_and_valid_instances_survive() {
        let dir = std::env::temp_dir().join(format!("clover-store-bak-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = path(&dir);
        let good = serde_json::to_value(crate::instances::Instance { id: "instance-0123456789abcdef0123456789abcdef".into(), name: "Survie".into(), ..crate::instances::Instance::builtin() }).unwrap();
        let broken = serde_json::json!({ "settings": { "scale": "pas un nombre" }, "instances": [good, { "id": 3 }] });
        std::fs::write(&file, broken.to_string()).unwrap();
        let loaded = Stored::load(&file);
        assert_eq!(loaded.instances.len(), 1);
        assert_eq!(loaded.instances[0].name, "Survie");
        assert_eq!(std::fs::read_to_string(file.with_extension("json.bak")).unwrap(), broken.to_string());
        std::fs::write(&file, "{ pas du json").unwrap();
        assert!(Stored::load(&file).instances.is_empty());
        assert_eq!(std::fs::read_to_string(file.with_extension("json.bak")).unwrap(), "{ pas du json");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn saves_and_reloads() {
        let dir = std::env::temp_dir().join(format!("clover-store-{}", std::process::id()));
        let file = path(&dir);
        let mut stored = Stored::default();
        stored.settings.scale = 125;
        let instance = crate::instances::Instance { id: "instance-0123456789abcdef0123456789abcdef".into(), name: "Survie".into(), separate: true, ..crate::instances::Instance::builtin() };
        stored.selected_instance = Some(instance.id.clone());
        stored.expert_instances = true;
        stored.instances.push(instance);
        stored.save(&file).unwrap();
        assert_eq!(Stored::load(&file).settings.scale, 125);
        let loaded = Stored::load(&file);
        assert_eq!(loaded.instances[0].name, "Survie");
        assert!(loaded.instances[0].separate && loaded.expert_instances);
        assert_eq!(loaded.selected_instance, stored.selected_instance);
        let _ = std::fs::remove_dir_all(dir);
    }
}
