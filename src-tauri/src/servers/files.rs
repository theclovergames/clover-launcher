//! Sauvegardes des mondes d'un serveur (archives zip dans `backups/`) et gestionnaire de ses
//! fichiers. Une sauvegarde serveur lancé suspend l'écriture des mondes (`save-off`), les écrit
//! (`save-all flush`), puis la relance (`save-on`) : l'archive n'a jamais de région à moitié écrite.

use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use super::{dir, properties, read_properties, validate_id, Servers};

const BACKUPS: &str = "backups";
/// Temps laissé au serveur pour écrire ses mondes avant l'archive.
const FLUSH_TIMEOUT: Duration = Duration::from_secs(120);
/// Verrou que le serveur garde ouvert (illisible sous Windows) : inutile dans une sauvegarde.
const SESSION_LOCK: &str = "session.lock";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    name: String,
    size: u64,
    /// Secondes Unix.
    created: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    name: String,
    directory: bool,
    size: u64,
    modified: u64,
}

fn seconds(time: std::io::Result<std::time::SystemTime>) -> u64 {
    time.ok().and_then(|time| time.duration_since(UNIX_EPOCH).ok()).map_or(0, |elapsed| elapsed.as_secs())
}

/// Dossiers du monde : `level-name` et, pour Paper, ses dimensions à part.
fn worlds(dir: &Path) -> Vec<String> {
    let level = properties::get(&read_properties(dir), "level-name").map(|name| name.trim().to_owned()).filter(|name| plain(name).is_some()).unwrap_or_else(|| "world".into());
    [level.clone(), format!("{level}_nether"), format!("{level}_the_end")].into_iter().filter(|name| dir.join(name).is_dir()).collect()
}

/// Chemin relatif sans `..`, racine ni préfixe : toujours dans le dossier du serveur.
fn plain(path: &str) -> Option<PathBuf> {
    let path = Path::new(path);
    path.components().all(|component| matches!(component, Component::Normal(_))).then(|| path.to_path_buf())
}

fn backup_name(name: &str) -> Result<(), String> {
    let stem = name.strip_suffix(".zip").ok_or("Sauvegarde invalide.")?;
    if stem.is_empty() || !stem.bytes().all(|c| c.is_ascii_alphanumeric() || matches!(c, b'-' | b'_')) {
        return Err("Sauvegarde invalide.".into());
    }
    Ok(())
}

fn add_dir(zip: &mut zip::ZipWriter<std::fs::File>, base: &Path, dir: &Path) -> std::io::Result<()> {
    let options = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).large_file(true);
    for entry in std::fs::read_dir(dir)? {
        let path = entry?.path();
        let name = path.strip_prefix(base).map_err(std::io::Error::other)?.to_string_lossy().replace('\\', "/");
        if path.is_dir() {
            zip.add_directory(format!("{name}/"), options).map_err(std::io::Error::other)?;
            add_dir(zip, base, &path)?;
        } else if path.file_name().is_some_and(|file| file != SESSION_LOCK) {
            zip.start_file(name, options).map_err(std::io::Error::other)?;
            std::io::copy(&mut std::fs::File::open(&path)?, zip)?;
        }
    }
    Ok(())
}

/// Archive les mondes `worlds` de `dir` dans `target` (écrite à côté puis renommée).
fn archive(dir: &Path, worlds: &[String], target: &Path) -> std::io::Result<()> {
    let partial = target.with_extension("zip.part");
    let result = (|| {
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&partial)?);
        for world in worlds {
            zip.add_directory(format!("{world}/"), zip::write::SimpleFileOptions::default()).map_err(std::io::Error::other)?;
            add_dir(&mut zip, dir, &dir.join(world))?;
        }
        zip.finish().map_err(std::io::Error::other)?.flush()?;
        std::fs::rename(&partial, target)
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&partial);
    }
    result
}

/// Extrait `archive` dans `dir`, sans jamais en sortir.
fn extract(archive: &Path, dir: &Path) -> Result<(), String> {
    let mut zip = zip::ZipArchive::new(std::fs::File::open(archive).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    for index in 0..zip.len() {
        let mut entry = zip.by_index(index).map_err(|e| e.to_string())?;
        let Some(relative) = entry.enclosed_name() else { return Err("Chemin refusé dans la sauvegarde.".into()) };
        let path = dir.join(relative);
        if entry.is_dir() {
            std::fs::create_dir_all(&path).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let mut bytes = Vec::new();
        entry.read_to_end(&mut bytes).map_err(|e| e.to_string())?;
        std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Attend la fin de `save-all flush` dans la console : « Saved the game », « Saved the world »
/// avant la 1.13.
async fn wait_saved(servers: &Servers, id: &str, after: u64) -> Result<(), String> {
    let deadline = tokio::time::Instant::now() + FLUSH_TIMEOUT;
    while tokio::time::Instant::now() < deadline {
        let snapshot = servers.games.snapshot(id, after);
        if snapshot.entries.iter().any(|entry| entry.message.contains("Saved the ")) {
            return Ok(());
        }
        if !snapshot.running {
            return Err("Le serveur s'est arrêté pendant la sauvegarde.".into());
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    Err("Le serveur n'a pas fini d'écrire ses mondes à temps.".into())
}

#[tauri::command]
pub fn server_backups<R: tauri::Runtime>(id: String, app: AppHandle<R>) -> Result<Vec<Backup>, String> {
    let dir = dir(&app, &id)?;
    let mut backups: Vec<Backup> = std::fs::read_dir(dir.join(BACKUPS))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| {
            let name = entry.file_name().to_string_lossy().into_owned();
            backup_name(&name).ok()?;
            let metadata = entry.metadata().ok()?;
            Some(Backup { name, size: metadata.len(), created: seconds(metadata.modified()) })
        })
        .collect();
    backups.sort_by_key(|backup| std::cmp::Reverse(backup.created));
    Ok(backups)
}

/// Sauvegarde les mondes, serveur lancé ou non.
#[tauri::command]
pub async fn backup_server<R: tauri::Runtime>(id: String, app: AppHandle<R>, servers: State<'_, Servers>) -> Result<Backup, String> {
    let dir = dir(&app, &id)?;
    let worlds = worlds(&dir);
    if worlds.is_empty() {
        return Err("Aucun monde à sauvegarder : démarre le serveur une première fois.".into());
    }
    let running = servers.games.find(&id).is_some_and(|game| game.running());
    if running {
        let after = servers.games.snapshot(&id, 0).entries.last().map_or(0, |entry| entry.id);
        servers.send(&id, "save-off").await?;
        let flushed = match servers.send(&id, "save-all flush").await {
            Ok(()) => wait_saved(&servers, &id, after).await,
            Err(error) => Err(error),
        };
        if let Err(error) = flushed {
            let _ = servers.send(&id, "save-on").await;
            return Err(error);
        }
    }
    let name = format!("{}.zip", chrono_stamp());
    let target = dir.join(BACKUPS).join(&name);
    let (source, list, path) = (dir.clone(), worlds, target.clone());
    let result = tauri::async_runtime::spawn_blocking(move || {
        std::fs::create_dir_all(path.parent().expect("dossier des sauvegardes"))?;
        archive(&source, &list, &path)
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|result| result.map_err(|e| format!("Sauvegarde impossible : {e}")));
    if running {
        let _ = servers.send(&id, "save-on").await;
    }
    result?;
    let metadata = std::fs::metadata(&target).map_err(|e| e.to_string())?;
    Ok(Backup { name, size: metadata.len(), created: seconds(metadata.modified()) })
}

/// Horodatage UTC lisible et triable (`2026-12-09_14-05-33`), sans dépendance de date ; l'interface
/// affiche l'heure locale d'après la date du fichier.
fn chrono_stamp() -> String {
    let secs = seconds(Ok(std::time::SystemTime::now()));
    let (days, rest) = (secs / 86_400, secs % 86_400);
    // Jours depuis 1970 vers une date civile (algorithme de Howard Hinnant).
    let z = days + 719_468;
    let era = z / 146_097;
    let doe = z % 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + u64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}_{:02}-{:02}-{:02}", rest / 3600, rest % 3600 / 60, rest % 60)
}

/// Remplace les mondes par ceux de la sauvegarde ; les mondes actuels vont à la corbeille.
#[tauri::command]
pub async fn restore_backup<R: tauri::Runtime>(id: String, name: String, app: AppHandle<R>, servers: State<'_, Servers>) -> Result<(), String> {
    let dir = dir(&app, &id)?;
    backup_name(&name)?;
    if !servers.claim(&id) {
        return Err("Arrête le serveur avant de restaurer une sauvegarde.".into());
    }
    let archive = dir.join(BACKUPS).join(&name);
    let result = tauri::async_runtime::spawn_blocking(move || {
        if !archive.is_file() {
            return Err("Sauvegarde introuvable.".to_owned());
        }
        let current: Vec<PathBuf> = worlds(&dir).into_iter().map(|world| dir.join(world)).collect();
        if !current.is_empty() {
            trash::delete_all(&current).map_err(|e| format!("Impossible de mettre les mondes actuels à la corbeille : {e}"))?;
        }
        extract(&archive, &dir)
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|result| result);
    servers.release(&id);
    result
}

#[tauri::command]
pub fn delete_backup<R: tauri::Runtime>(id: String, name: String, app: AppHandle<R>) -> Result<(), String> {
    let dir = dir(&app, &id)?;
    backup_name(&name)?;
    trash::delete(dir.join(BACKUPS).join(name)).map_err(|e| e.to_string())
}

/// Chemin `relative` dans le dossier du serveur, sans pouvoir en sortir (lien symbolique compris).
fn inside<R: tauri::Runtime>(app: &AppHandle<R>, id: &str, relative: &str) -> Result<(PathBuf, PathBuf), String> {
    let dir = dir(app, id)?;
    let relative = if relative.is_empty() { PathBuf::new() } else { plain(relative).ok_or("Chemin refusé.")? };
    let path = dir.join(relative);
    let (base, real) = (dir.canonicalize().map_err(|e| e.to_string())?, path.canonicalize().map_err(|_| "Fichier introuvable.".to_owned())?);
    if !real.starts_with(&base) {
        return Err("Chemin refusé.".into());
    }
    Ok((dir, path))
}

/// Contenu d'un dossier du serveur (`""` : sa racine), dossiers d'abord.
#[tauri::command]
pub fn server_files<R: tauri::Runtime>(id: String, path: String, app: AppHandle<R>) -> Result<Vec<FileEntry>, String> {
    let (_, path) = inside(&app, &id, &path)?;
    let mut entries: Vec<FileEntry> = std::fs::read_dir(&path)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter_map(|entry| {
            let metadata = entry.metadata().ok()?;
            let name = entry.file_name().to_str()?.to_owned();
            Some(FileEntry { directory: metadata.is_dir(), size: metadata.len(), modified: seconds(metadata.modified()), name })
        })
        .collect();
    entries.sort_by(|a, b| b.directory.cmp(&a.directory).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(entries)
}

/// Ouvre un fichier avec l'application du système (éditeur de texte pour les configurations).
#[tauri::command]
pub fn open_server_file<R: tauri::Runtime>(id: String, path: String, app: AppHandle<R>) -> Result<(), String> {
    let (_, path) = inside(&app, &id, &path)?;
    app.opener().open_path(path.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Taille au-delà de laquelle l'éditeur du launcher renvoie à l'application du système.
const MAX_TEXT: u64 = 2 * 1024 * 1024;

/// Contenu d'un fichier texte pour l'éditeur du launcher : refusé s'il est trop gros ou binaire.
#[tauri::command]
pub fn read_server_text<R: tauri::Runtime>(id: String, path: String, app: AppHandle<R>) -> Result<String, String> {
    let (_, path) = inside(&app, &id, &path)?;
    if std::fs::metadata(&path).map_err(|e| e.to_string())?.len() > MAX_TEXT {
        return Err("Fichier trop gros pour l'éditeur : ouvre-le avec l'application du système.".into());
    }
    text(std::fs::read(&path).map_err(|e| e.to_string())?)
}

fn text(bytes: Vec<u8>) -> Result<String, String> {
    if bytes.contains(&0) {
        return Err("Ce fichier n'est pas du texte.".into());
    }
    String::from_utf8(bytes).map_err(|_| "Ce fichier n'est pas du texte.".to_owned())
}

/// Enregistre un fichier texte depuis l'éditeur. Écrit à côté puis renomme : un fichier jamais à moitié écrit.
#[tauri::command]
pub fn write_server_text<R: tauri::Runtime>(id: String, path: String, contents: String, app: AppHandle<R>, servers: State<'_, Servers>) -> Result<(), String> {
    validate_id(&id)?;
    let (dir, target) = inside(&app, &id, &path)?;
    if target == dir.join(super::META) || !target.is_file() {
        return Err("Ce fichier ne peut pas être modifié.".into());
    }
    // Le serveur réécrit ses propriétés en s'arrêtant : la modification serait perdue.
    if target == dir.join("server.properties") && servers.running(&id) {
        return Err("Arrête le serveur avant de modifier ses propriétés.".into());
    }
    let name = target.file_name().ok_or("Chemin refusé.")?.to_string_lossy().into_owned();
    let temporary = target.with_file_name(format!(".{name}.clover-tmp"));
    std::fs::write(&temporary, contents).map_err(|e| e.to_string())?;
    std::fs::rename(&temporary, &target).map_err(|e| {
        let _ = std::fs::remove_file(&temporary);
        e.to_string()
    })
}

/// Met un fichier ou un dossier à la corbeille, serveur arrêté (il garde ses fichiers ouverts).
#[tauri::command]
pub fn trash_server_file<R: tauri::Runtime>(id: String, path: String, app: AppHandle<R>, servers: State<'_, Servers>) -> Result<(), String> {
    validate_id(&id)?;
    if servers.running(&id) {
        return Err("Arrête le serveur avant de supprimer ses fichiers.".into());
    }
    let (dir, target) = inside(&app, &id, &path)?;
    if target == dir || target == dir.join(super::META) {
        return Err("Ce fichier ne peut pas être supprimé.".into());
    }
    trash::delete(target).map_err(|e| e.to_string())
}

/// Copie des fichiers choisis par le joueur (plugins, mods, datapacks…) dans un dossier du serveur.
/// Renvoie le nombre de fichiers copiés, 0 s'il annule.
#[tauri::command]
pub async fn add_server_files<R: tauri::Runtime>(id: String, path: String, app: AppHandle<R>) -> Result<usize, String> {
    use tauri_plugin_dialog::DialogExt;
    let (_, target) = inside(&app, &id, &path)?;
    if !target.is_dir() {
        return Err("Choisis un dossier.".into());
    }
    let dialog = app.clone();
    let chosen = tauri::async_runtime::spawn_blocking(move || dialog.dialog().file().set_title("Ajouter des fichiers au serveur").blocking_pick_files())
        .await
        .map_err(|e| e.to_string())?
        .unwrap_or_default();
    let mut copied = 0;
    for file in chosen.into_iter().filter_map(|file| file.into_path().ok()) {
        let Some(name) = file.file_name() else { continue };
        std::fs::copy(&file, target.join(name)).map_err(|e| format!("{} non copié : {e}", name.to_string_lossy()))?;
        copied += 1;
    }
    Ok(copied)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn backup_names_and_paths_stay_inside_the_server() {
        assert!(backup_name("2026-12-09_14-05-33.zip").is_ok());
        assert!(backup_name("../x.zip").is_err());
        assert!(backup_name("world").is_err());
        assert!(plain("mods/lithium.jar").is_some());
        assert!(plain("../secret").is_none());
        assert!(plain("/etc/passwd").is_none());
    }

    #[test]
    fn the_editor_only_takes_text() {
        assert_eq!(text(b"motd=Survie \xc3\xa9t\xc3\xa9\r\n".to_vec()).unwrap(), "motd=Survie été\r\n");
        assert!(text(vec![0x50, 0x4b, 0x03, 0x04, 0x00]).is_err());
        assert!(text(vec![0xff, 0xfe, 0x41]).is_err());
    }

    #[test]
    fn stamps_are_sortable_dates() {
        let stamp = chrono_stamp();
        assert_eq!(stamp.len(), 19);
        assert!(stamp.starts_with("20"));
        assert!(backup_name(&format!("{stamp}.zip")).is_ok());
    }

    #[test]
    fn archives_and_restores_the_worlds() {
        let dir = std::env::temp_dir().join(format!("clover-backup-{:x}", rand::random::<u64>()));
        std::fs::create_dir_all(dir.join("world/region")).unwrap();
        std::fs::create_dir_all(dir.join("world_nether")).unwrap();
        std::fs::write(dir.join("world/level.dat"), b"niveau").unwrap();
        std::fs::write(dir.join("world/region/r.0.0.mca"), b"region").unwrap();
        std::fs::write(dir.join("world/session.lock"), b"verrou").unwrap();
        let list = worlds(&dir);
        assert_eq!(list, ["world", "world_nether"]);
        let target = dir.join("backup.zip");
        archive(&dir, &list, &target).unwrap();
        std::fs::remove_dir_all(dir.join("world")).unwrap();
        extract(&target, &dir).unwrap();
        assert_eq!(std::fs::read(dir.join("world/region/r.0.0.mca")).unwrap(), b"region");
        assert!(!dir.join("world/session.lock").exists());
        let _ = std::fs::remove_dir_all(dir);
    }
}
