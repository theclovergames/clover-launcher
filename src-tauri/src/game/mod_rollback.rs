//! Conserve le JAR remplacé par la dernière mise à jour de chaque mod personnel.
use std::{
    fs,
    path::{Path, PathBuf},
};

use super::{
    download::sha512,
    personal::{jars, safe_filename},
    GameError, Result,
};

fn root(dir: &Path) -> PathBuf {
    dir.join(".previous")
}

fn backup_dir(dir: &Path, name: &str, hash: &str) -> Option<PathBuf> {
    let name = safe_filename(name)?;
    (hash.len() == 128 && hash.bytes().all(|byte| byte.is_ascii_hexdigit()))
        .then(|| root(dir).join(hash).join(name))
}

pub fn previous(dir: &Path, name: &str, hash: &str) -> Option<PathBuf> {
    jars(&backup_dir(dir, name, hash)?).into_iter().next()
}

pub fn forget(dir: &Path, name: &str, hash: &str) {
    if let Some(path) = backup_dir(dir, name, hash) {
        let _ = fs::remove_dir_all(&path);
        if let Some(parent) = path.parent() {
            let _ = fs::remove_dir(parent);
        }
    }
}

pub struct Staging(PathBuf);

impl Staging {
    pub fn new(dir: &Path) -> Result<Self> {
        fs::create_dir_all(root(dir))?;
        let path = root(dir).join(format!("stage-{:016x}", rand::random::<u64>()));
        fs::create_dir(&path)?;
        Ok(Self(path))
    }

    pub fn path(&self) -> &Path {
        &self.0
    }

    /// Remplace un JAR et enregistre son état sous son nouveau nom. En cas d'échec, remet le JAR
    /// de départ. Le dossier de travail et les sauvegardes sont sur le même volume que les mods.
    pub fn replace(
        &self,
        dir: &Path,
        old: &str,
        new: &str,
        incoming: &Path,
        save_state: impl FnOnce() -> Result<()>,
    ) -> Result<()> {
        let from = dir.join(old);
        let to = dir.join(new);
        if old != new && to.exists() {
            return Err(GameError::Refused(format!(
                "Le fichier « {new} » existe déjà dans cette instance."
            )));
        }
        let displaced = self.0.join("displaced");
        fs::rename(&from, &displaced)?;
        if let Err(error) = fs::rename(incoming, &to) {
            fs::rename(&displaced, from)?;
            return Err(error.into());
        }
        if let Err(error) = save_state() {
            // Déplacer la nouvelle version rend aussi son nom disponible si les deux sont égaux.
            fs::rename(&to, incoming)?;
            fs::rename(&displaced, from)?;
            return Err(error);
        }
        let _ = fs::remove_file(displaced);
        Ok(())
    }

    pub fn install(
        &self,
        dir: &Path,
        (old, old_hash): (&str, &str),
        new: &str,
        save_state: impl FnOnce() -> Result<()>,
    ) -> Result<()> {
        let current = dir.join(old);
        if old != new && dir.join(new).exists() {
            return Err(GameError::Refused(format!(
                "Le fichier « {new} » existe déjà dans cette instance."
            )));
        }
        if sha512(&current)? != old_hash {
            return Err(GameError::Refused(
                "Le fichier du mod a changé. Relance la mise à jour.".into(),
            ));
        }
        let incoming = self.0.join(new);
        let hash = sha512(&incoming)?;
        if hash == old_hash {
            return Err(GameError::NoUpdate);
        }
        let backup = backup_dir(dir, new, &hash).ok_or_else(|| GameError::NotAMod(new.into()))?;
        fs::create_dir_all(&backup)?;
        let saved = self.0.join("previous");
        fs::copy(current, &saved)?;
        fs::rename(saved, backup.join(old))?;
        self.replace(dir, old, new, &incoming, save_state)?;
        forget(dir, old, old_hash);
        Ok(())
    }
}

impl Drop for Staging {
    fn drop(&mut self) {
        // Si un fichier n'a pas pu être remis après une erreur disque, garder cette copie.
        if !self.0.join("displaced").exists() {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
}

pub fn restore(
    dir: &Path,
    name: &str,
    save_state: impl FnOnce(&str, &str) -> Result<()>,
) -> Result<String> {
    let name = safe_filename(name).ok_or_else(|| GameError::NotAMod(name.into()))?;
    let hash = sha512(&dir.join(name))?;
    let backup = previous(dir, name, &hash).ok_or_else(|| {
        GameError::Refused("Aucune version précédente n’est disponible pour ce mod.".into())
    })?;
    let original = backup
        .file_name()
        .and_then(|part| part.to_str())
        .and_then(safe_filename)
        .ok_or_else(|| GameError::NotAMod(name.into()))?;
    let stage = Staging::new(dir)?;
    let incoming = stage.path().join(original);
    fs::copy(&backup, &incoming)?;
    stage.replace(dir, name, original, &incoming, || {
        save_state(name, original)
    })?;
    forget(dir, name, &hash);
    Ok(original.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_the_previous_jar_and_restores_under_its_original_name() {
        let dir = std::env::temp_dir().join(format!("clover-rollback-{}", rand::random::<u64>()));
        fs::create_dir(&dir).unwrap();
        fs::write(dir.join("mod-a.jar"), b"version a").unwrap();
        for (old, new, contents) in [
            ("mod-a.jar", "mod-b.jar", b"version b"),
            ("mod-b.jar", "mod-b.jar", b"version c"),
        ] {
            let stage = Staging::new(&dir).unwrap();
            fs::write(stage.path().join(new), contents).unwrap();
            let hash = sha512(&dir.join(old)).unwrap();
            stage.install(&dir, (old, &hash), new, || Ok(())).unwrap();
            assert_eq!(jars(&dir), [dir.join(new)]);
            assert!(previous(&dir, old, &hash).is_none());
        }
        let hash = sha512(&dir.join("mod-b.jar")).unwrap();
        let error = restore(&dir, "mod-b.jar", |_, _| {
            Err(GameError::Refused("erreur".into()))
        });
        assert!(error.is_err());
        assert_eq!(fs::read(dir.join("mod-b.jar")).unwrap(), b"version c");
        assert!(previous(&dir, "mod-b.jar", &hash).is_some());
        assert_eq!(
            restore(&dir, "mod-b.jar", |old, new| {
                assert_eq!(old, new);
                Ok(())
            })
            .unwrap(),
            "mod-b.jar"
        );
        assert_eq!(fs::read(dir.join("mod-b.jar")).unwrap(), b"version b");
        assert!(restore(&dir, "mod-b.jar", |_, _| Ok(())).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
