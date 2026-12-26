use std::path::{Path, PathBuf};
use std::{env, fs, io};

use serde::Serialize;

/// Uygulama veri dizini ve alt yolları.
#[derive(Debug, Clone, Serialize)]
pub struct AppPaths {
    pub base: PathBuf,
    pub db: PathBuf,
    pub pdfs: PathBuf,
    pub tts_models: PathBuf,
    pub school_photos: PathBuf,
    pub mascot: PathBuf,
}

impl AppPaths {
    pub fn new(base: impl AsRef<Path>) -> Self {
        let base = base.as_ref().to_path_buf();
        Self {
            db: base.join("photudy.db"),
            pdfs: base.join("pdfs"),
            tts_models: base.join("tts-models"),
            school_photos: base.join("school-photos"),
            mascot: base.join("mascot"),
            base,
        }
    }

    pub fn failsafe(&self) -> PathBuf {
        self.base.join("focus_failsafe.json")
    }

    pub fn ensure(&self) -> io::Result<()> {
        for dir in [
            &self.base,
            &self.pdfs,
            &self.tts_models,
            &self.school_photos,
            &self.mascot,
        ] {
            fs::create_dir_all(dir)?;
        }
        Ok(())
    }
}

/// `PHOTUDY_DATA_DIR` > `$XDG_DATA_HOME/photudy` > `~/.local/share/photudy`.
pub fn default_base() -> io::Result<PathBuf> {
    resolve_base(|key| env::var_os(key).map(PathBuf::from))
}

fn resolve_base(var: impl Fn(&str) -> Option<PathBuf>) -> io::Result<PathBuf> {
    if let Some(dir) = var("PHOTUDY_DATA_DIR").filter(|p| !p.as_os_str().is_empty()) {
        return Ok(dir);
    }
    // XDG: göreli yollar geçersiz sayılır.
    var("XDG_DATA_HOME")
        .filter(|p| p.is_absolute())
        .or_else(|| {
            var("HOME")
                .filter(|p| p.is_absolute())
                .map(|h| h.join(".local/share"))
        })
        .map(|p| p.join("photudy"))
        .ok_or_else(|| io::Error::new(io::ErrorKind::NotFound, "HOME tanımlı değil"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn resolve(vars: &[(&str, &str)]) -> Option<PathBuf> {
        resolve_base(|k| {
            vars.iter()
                .find(|(n, _)| *n == k)
                .map(|(_, v)| PathBuf::from(v))
        })
        .ok()
    }

    #[test]
    fn base_dir_precedence() {
        let home = ("HOME", "/home/u");
        assert_eq!(resolve(&[home]), Some("/home/u/.local/share/photudy".into()));
        assert_eq!(
            resolve(&[home, ("XDG_DATA_HOME", "/x")]),
            Some("/x/photudy".into())
        );
        assert_eq!(
            resolve(&[home, ("XDG_DATA_HOME", "rel")]),
            Some("/home/u/.local/share/photudy".into())
        );
        assert_eq!(
            resolve(&[home, ("PHOTUDY_DATA_DIR", "/o")]),
            Some("/o".into())
        );
        assert_eq!(resolve(&[]), None);
    }

    #[test]
    fn ensure_creates_dirs_and_is_idempotent() {
        let tmp = tempfile::tempdir().unwrap();
        let paths = AppPaths::new(tmp.path().join("photudy"));
        paths.ensure().unwrap();
        paths.ensure().unwrap();
        for dir in [
            &paths.pdfs,
            &paths.tts_models,
            &paths.school_photos,
            &paths.mascot,
        ] {
            assert!(dir.is_dir(), "{dir:?}");
        }
    }
}
