//! Coffre des secrets du launcher (jetons Microsoft, session Minecraft), une entrée par clé.
//!
//! Windows et Linux : le coffre du système (`keyring`). macOS : un fichier par entrée, lisible
//! par le seul compte du Mac (0600), dans `~/Library/Application Support/fr.clovergames.launcher/secrets`.
//! Sans certificat Apple Developer ID, le trousseau lie chaque élément à l'empreinte du build
//! (`partition_id` `cdhash:…`) : il redemandait le mot de passe de session après chaque mise à
//! jour. Les entrées encore dans le trousseau y sont relues une dernière fois, puis déplacées.

use crate::auth::AuthError;

type Result<T> = std::result::Result<T, AuthError>;

pub const SERVICE: &str = "fr.clovergames.launcher";

fn keychain(account: &str) -> Result<keyring::Entry> {
    Ok(keyring::Entry::new(SERVICE, account)?)
}

#[cfg(not(target_os = "macos"))]
pub fn get(account: &str) -> Result<Option<Vec<u8>>> {
    match keychain(account)?.get_secret() {
        Ok(bytes) => Ok(Some(bytes)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

/// Entrée au format texte des anciennes versions (`set_password`, en UTF-16 sous Windows).
#[cfg(not(target_os = "macos"))]
pub fn get_text(account: &str) -> Result<Option<String>> {
    match keychain(account)?.get_password() {
        Ok(text) => Ok(Some(text)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.into()),
    }
}

#[cfg(not(target_os = "macos"))]
pub fn set(account: &str, bytes: &[u8]) -> Result<()> {
    Ok(keychain(account)?.set_secret(bytes)?)
}

#[cfg(not(target_os = "macos"))]
pub fn delete(account: &str) -> Result<()> {
    match keychain(account)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.into()),
    }
}

#[cfg(target_os = "macos")]
pub use mac::{delete, get, get_text, set};

#[cfg(target_os = "macos")]
mod mac {
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicBool, Ordering};

    use super::{keychain, Files, Result};

    /// Trousseau refusé ou verrouillé une fois : plus de nouvelle demande pendant cette ouverture.
    static KEYCHAIN_REFUSED: AtomicBool = AtomicBool::new(false);

    fn files() -> Result<Files> {
        let home = std::env::var_os("HOME").map(PathBuf::from).ok_or_else(|| std::io::Error::other("dossier personnel introuvable"))?;
        Ok(Files::new(home.join("Library/Application Support").join(super::SERVICE).join("secrets")))
    }

    pub fn get(account: &str) -> Result<Option<Vec<u8>>> {
        let files = files()?;
        if let Some(bytes) = files.get(account)? {
            return Ok(Some(bytes));
        }
        // Entrée d'une version précédente, encore dans le trousseau : déplacée dans les fichiers.
        if KEYCHAIN_REFUSED.load(Ordering::Relaxed) {
            return Ok(None);
        }
        let entry = keychain(account)?;
        match entry.get_secret() {
            Ok(bytes) => {
                files.set(account, &bytes)?;
                let _ = entry.delete_credential();
                Ok(Some(bytes))
            }
            Err(keyring::Error::NoEntry) => Ok(None),
            // Accès refusé ou mot de passe inconnu : le joueur se reconnectera à Microsoft.
            Err(error) => {
                eprintln!("[vault] trousseau illisible : {error}");
                KEYCHAIN_REFUSED.store(true, Ordering::Relaxed);
                Ok(None)
            }
        }
    }

    pub fn get_text(account: &str) -> Result<Option<String>> {
        Ok(get(account)?.and_then(|bytes| String::from_utf8(bytes).ok()))
    }

    pub fn set(account: &str, bytes: &[u8]) -> Result<()> {
        files()?.set(account, bytes)
    }

    pub fn delete(account: &str) -> Result<()> {
        files()?.delete(account)?;
        // Compte jamais relu depuis le passage aux fichiers : son entrée part aussi du trousseau.
        let _ = keychain(account)?.delete_credential();
        Ok(())
    }
}

/// Un fichier par entrée, nommé d'après la clé (base64 URL), lisible par le seul propriétaire.
#[cfg(all(unix, any(target_os = "macos", test)))]
pub struct Files {
    dir: std::path::PathBuf,
}

#[cfg(all(unix, any(target_os = "macos", test)))]
impl Files {
    pub fn new(dir: std::path::PathBuf) -> Self {
        Self { dir }
    }

    fn path(&self, account: &str) -> std::path::PathBuf {
        use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
        self.dir.join(URL_SAFE_NO_PAD.encode(account))
    }

    pub fn get(&self, account: &str) -> Result<Option<Vec<u8>>> {
        match std::fs::read(self.path(account)) {
            Ok(bytes) => Ok(Some(bytes)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    /// Écrit dans un fichier temporaire puis le renomme : une coupure ne laisse pas d'entrée tronquée.
    pub fn set(&self, account: &str, bytes: &[u8]) -> Result<()> {
        use std::io::Write;
        use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
        std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&self.dir)?;
        let path = self.path(account);
        let temporary = path.with_extension("tmp");
        let mut file = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&temporary)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        std::fs::rename(&temporary, &path)?;
        Ok(())
    }

    pub fn delete(&self, account: &str) -> Result<()> {
        match std::fs::remove_file(self.path(account)) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.into()),
        }
    }
}

#[cfg(all(test, unix))]
mod tests {
    use std::os::unix::fs::PermissionsExt;

    use super::Files;

    #[test]
    fn files_keep_secrets_private() {
        let dir = std::env::temp_dir().join(format!("clover-vault-{}", std::process::id()));
        let files = Files::new(dir.join("secrets"));
        assert_eq!(files.get("v2:refresh:abc").unwrap(), None);
        files.set("v2:refresh:abc", b"jeton").unwrap();
        files.set("v2:refresh:abc#1", b"suite").unwrap();
        assert_eq!(files.get("v2:refresh:abc").unwrap().as_deref(), Some(&b"jeton"[..]));
        assert_eq!(files.get("v2:refresh:abc#1").unwrap().as_deref(), Some(&b"suite"[..]));
        let mode = std::fs::metadata(files.path("v2:refresh:abc")).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
        assert_eq!(std::fs::metadata(dir.join("secrets")).unwrap().permissions().mode() & 0o777, 0o700);
        files.delete("v2:refresh:abc").unwrap();
        files.delete("v2:refresh:abc").unwrap();
        assert_eq!(files.get("v2:refresh:abc").unwrap(), None);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
