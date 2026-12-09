//! Téléchargements parallèles vérifiés.
//!
//! Un fichier déjà présent à la bonne taille est considéré comme installé (et, s'il a un SHA-512, à la
//! bonne empreinte) ; tout nouveau
//! téléchargement est vérifié (SHA-1 ou SHA-512) avant d'être renommé à sa place définitive. Une coupure
//! laisse au pire un `.part`, repris depuis le début au lancement suivant.

use std::io::Read;
use std::path::{Path, PathBuf};

use futures_util::{stream, StreamExt};
use sha1::{Digest, Sha1};
use sha2::{Sha256, Sha512};
use tokio::io::AsyncWriteExt;

use super::{GameError, Result};

/// Téléchargements simultanés, réglés dans les paramètres (`Settings::parallel_downloads`).
static PARALLEL_DOWNLOADS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(16);

/// Applique le réglage, borné de 1 à 64 : au-delà, les serveurs de Mojang et de Modrinth limitent.
pub fn set_parallel(count: u32) {
    PARALLEL_DOWNLOADS.store(usize::try_from(count.clamp(1, 64)).unwrap_or(16), std::sync::atomic::Ordering::Relaxed);
}
const ATTEMPTS: usize = 3;

/// Empreinte attendue, en hexadécimal minuscule.
#[derive(Debug, Clone, PartialEq)]
pub enum Checksum {
    Sha1(String),
    /// Builds de Paper (serveurs créés dans le launcher).
    Sha256(String),
    Sha512(String),
}

#[derive(Debug, Clone)]
pub struct Download {
    pub url: String,
    pub path: PathBuf,
    pub checksum: Option<Checksum>,
    pub size: Option<u64>,
    pub executable: bool,
}

enum Hasher {
    Sha1(Sha1),
    Sha256(Sha256),
    Sha512(Sha512),
}

impl Hasher {
    fn new(checksum: &Checksum) -> Self {
        match checksum {
            Checksum::Sha1(_) => Self::Sha1(Sha1::new()),
            Checksum::Sha256(_) => Self::Sha256(Sha256::new()),
            Checksum::Sha512(_) => Self::Sha512(Sha512::new()),
        }
    }

    fn update(&mut self, bytes: &[u8]) {
        match self {
            Self::Sha1(hasher) => hasher.update(bytes),
            Self::Sha256(hasher) => hasher.update(bytes),
            Self::Sha512(hasher) => hasher.update(bytes),
        }
    }

    /// Lit `path` par blocs dans le hacheur, sans charger le fichier entier en mémoire.
    fn read_file(mut self, path: &Path) -> std::io::Result<Self> {
        let mut file = std::fs::File::open(path)?;
        let mut buffer = vec![0; 64 * 1024];
        loop {
            match file.read(&mut buffer)? {
                0 => return Ok(self),
                read => self.update(&buffer[..read]),
            }
        }
    }

    fn finish(self) -> String {
        match self {
            Self::Sha1(hasher) => hex(&hasher.finalize()),
            Self::Sha256(hasher) => hex(&hasher.finalize()),
            Self::Sha512(hasher) => hex(&hasher.finalize()),
        }
    }

    fn matches(self, checksum: &Checksum) -> bool {
        match checksum {
            // Mojang et Modrinth écrivent en minuscules, un `.mrpack` d'ailleurs peut être en majuscules.
            Checksum::Sha1(expected) | Checksum::Sha256(expected) | Checksum::Sha512(expected) => self.finish().eq_ignore_ascii_case(expected),
        }
    }
}

/// SHA-512 d'un fichier, en hexadécimal minuscule, calculé en flux.
pub(crate) fn sha512(path: &Path) -> std::io::Result<String> {
    Ok(Hasher::Sha512(Sha512::new()).read_file(path)?.finish())
}

/// SHA-1 d'un fichier, en hexadécimal minuscule, calculé en flux.
pub(crate) fn sha1(path: &Path) -> std::io::Result<String> {
    Ok(Hasher::Sha1(Sha1::new()).read_file(path)?.finish())
}

/// `sha512` hors du fil d'exécution asynchrone.
pub(crate) async fn sha512_async(path: &Path) -> std::io::Result<String> {
    let path = path.to_owned();
    tokio::task::spawn_blocking(move || sha512(&path)).await.map_err(std::io::Error::other)?
}

/// Une connexion figée (Wi-Fi qui décroche) échoue au lieu d'attendre sans fin et de garder
/// « Jouer » bloqué ; le délai de lecture repart à chaque morceau reçu, un gros fichier passe.
pub fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(concat!("CloverLauncher/", env!("CARGO_PKG_VERSION"), " (+https://clovergames.fr)"))
        .connect_timeout(std::time::Duration::from_secs(10))
        .read_timeout(std::time::Duration::from_secs(30))
        .build()
        .expect("client HTTP valide")
}

/// Télécharge ce qui manque, en parallèle. `on_progress(fait, total)` est appelé au départ puis à
/// chaque fichier terminé.
pub async fn download_all(
    http: &reqwest::Client,
    mut downloads: Vec<Download>,
    on_progress: &(dyn Fn(usize, usize) + Sync),
) -> Result<()> {
    // Le profil de la 1.13 liste deux fois les jars LWJGL : deux écritures parallèles du même
    // fichier se volent leur `.part`.
    let mut seen = std::collections::HashSet::new();
    downloads.retain(|download| seen.insert(download.path.clone()));
    let total = downloads.len();
    on_progress(0, total);
    // Chaque future possède son `Download` : un emprunt ici empêche le futur d'être `Send`.
    let mut pending = stream::iter(downloads)
        .map(|download| async move { ensure(http, &download).await })
        .buffer_unordered(PARALLEL_DOWNLOADS.load(std::sync::atomic::Ordering::Relaxed));
    let mut done = 0;
    while let Some(result) = pending.next().await {
        result?;
        done += 1;
        on_progress(done, total);
    }
    Ok(())
}

pub async fn ensure(http: &reqwest::Client, download: &Download) -> Result<()> {
    ensure_with_progress(http, download, &|_| {}).await
}

/// Comme `ensure`, en donnant les octets reçus à `on_bytes` : pour un gros fichier seul (un monde).
pub async fn ensure_with_progress(http: &reqwest::Client, download: &Download, on_bytes: &(dyn Fn(u64) + Sync)) -> Result<()> {
    if is_installed(download).await? {
        return Ok(());
    }
    let mut attempt = 0;
    loop {
        match fetch(http, download, on_bytes).await {
            Ok(()) => return Ok(()),
            Err(error) if attempt + 1 < ATTEMPTS && retryable(&error) => {
                tokio::time::sleep(std::time::Duration::from_millis(500 << attempt)).await;
                attempt += 1;
            }
            Err(error) => return Err(error),
        }
    }
}

/// Une coupure, un délai dépassé, une erreur du serveur (5xx) ou un fichier arrivé abîmé valent une
/// nouvelle tentative ; une réponse 4xx (fichier absent, accès refusé) ne changera pas.
fn retryable(error: &GameError) -> bool {
    match error {
        GameError::Network(error) => error.status().map_or(error.is_connect() || error.is_timeout() || error.is_body(), |status| status.is_server_error()),
        GameError::Corrupted(_) => true,
        _ => false,
    }
}

async fn is_installed(download: &Download) -> Result<bool> {
    let Ok(metadata) = tokio::fs::metadata(&download.path).await else {
        return Ok(false);
    };
    if download.size.is_some_and(|size| metadata.len() != size) {
        return Ok(false);
    }
    // La taille suffit pour les milliers de fichiers SHA-1 de Minecraft ; un SHA-512 (mods, contenus)
    // est toujours revérifié, pour qu'un jar modifié de même taille ne passe pas pour installé.
    match &download.checksum {
        Some(checksum) if download.size.is_none() || matches!(checksum, Checksum::Sha512(_)) => {
            let (hasher, path) = (Hasher::new(checksum), download.path.clone());
            let hasher = tokio::task::spawn_blocking(move || hasher.read_file(&path)).await.map_err(std::io::Error::other)??;
            Ok(hasher.matches(checksum))
        }
        _ => Ok(true),
    }
}

async fn fetch(http: &reqwest::Client, download: &Download, on_bytes: &(dyn Fn(u64) + Sync)) -> Result<()> {
    if let Some(parent) = download.path.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }
    // `java.dll` et `java.exe` partagent le même dossier : suffixer le nom complet, pas l'extension.
    let mut partial_name = download.path.file_name().unwrap_or_default().to_os_string();
    partial_name.push(".part");
    let partial = download.path.with_file_name(partial_name);
    let mut response = http.get(&download.url).send().await?.error_for_status()?;
    let mut file = tokio::fs::File::create(&partial).await?;
    let mut hasher = download.checksum.as_ref().map(Hasher::new);
    let mut written = 0u64;
    while let Some(chunk) = response.chunk().await? {
        if let Some(hasher) = hasher.as_mut() {
            hasher.update(&chunk);
        }
        written += chunk.len() as u64;
        file.write_all(&chunk).await?;
        on_bytes(written);
    }
    file.flush().await?;
    drop(file);

    let size_ok = download.size.is_none_or(|size| size == written);
    let checksum_ok = match (hasher, &download.checksum) {
        (Some(hasher), Some(checksum)) => hasher.matches(checksum),
        _ => true,
    };
    if !(size_ok && checksum_ok) {
        let _ = tokio::fs::remove_file(&partial).await;
        return Err(GameError::Corrupted(download.url.clone()));
    }
    set_executable(&partial, download.executable).await?;
    tokio::fs::rename(&partial, &download.path).await?;
    Ok(())
}

pub(crate) fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

#[cfg(unix)]
async fn set_executable(path: &Path, executable: bool) -> Result<()> {
    use std::os::unix::fs::PermissionsExt;
    if executable {
        tokio::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).await?;
    }
    Ok(())
}

#[cfg(not(unix))]
async fn set_executable(_path: &Path, _executable: bool) -> Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn sha512_file_of_right_size_must_match() {
        let path = std::env::temp_dir().join(format!("clover-installed-{}.jar", rand::random::<u64>()));
        let download = |checksum| Download { url: String::new(), path: path.clone(), checksum: Some(checksum), size: Some(8), executable: false };
        let sha512 = Checksum::Sha512(hex(&Sha512::digest(b"original")));
        std::fs::write(&path, b"original").unwrap();
        assert!(is_installed(&download(sha512.clone())).await.unwrap());
        std::fs::write(&path, b"modifie!").unwrap();
        assert!(!is_installed(&download(sha512)).await.unwrap());
        // SHA-1 (fichiers de Minecraft) : la taille suffit, pas de relecture.
        assert!(is_installed(&download(Checksum::Sha1("00".into()))).await.unwrap());
        std::fs::remove_file(path).unwrap();
    }
}
