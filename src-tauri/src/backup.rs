//! Tam yedek: `.zip` = `manifest.json` + `photudy.db` + medya klasörlerindeki düz dosyalar.

use std::collections::BTreeMap;
use std::fs::{self, File, OpenOptions};
use std::io::{self, Cursor, Read, Seek, Write};
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::db::{self, err};
use crate::paths::AppPaths;
use crate::pomodoro;

const MEDIA: [&str; 3] = ["pdfs", "school-photos", "tts-models"];
const DB_NAME: &str = "photudy.db";
const MANIFEST: &str = "manifest.json";
/// Zip bombasına karşı açılmış toplam boyut sınırı.
const MAX_UNPACKED: u64 = 8 * 1024 * 1024 * 1024;
const COUNTED: [&str; 8] = [
    "books",
    "calendar_events",
    "daily_tasks",
    "flashcards",
    "notebook_pages",
    "pomodoro_sessions",
    "school_photos",
    "study_events",
];

#[derive(Debug, Serialize, Deserialize)]
struct Manifest {
    app: String,
    schema_version: i64,
    exported_at: String,
    counts: BTreeMap<String, i64>,
}

#[derive(Debug, Serialize)]
pub struct BackupSummary {
    pub exported_at: String,
    pub schema_version: i64,
    pub counts: BTreeMap<String, i64>,
}

fn text(e: impl std::fmt::Display) -> String {
    format!("Yedekleme hatası: {e}")
}

/// İşlem bitince (hata dahil) silinen geçici dizin.
struct Staging(PathBuf);

impl Staging {
    fn new(base: &Path) -> Result<Self, String> {
        let dir = base.join(".backup-tmp");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).map_err(text)?;
        Ok(Self(dir))
    }
}

impl Drop for Staging {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Yedeğe girebilecek adlar: yalın, gizli olmayan; TTS için yalnızca model dosyaları
/// (arşivden çalıştırılabilir dosya gelemesin).
fn allowed(dir: &str, name: &str) -> bool {
    MEDIA.contains(&dir)
        && !name.is_empty()
        && !name.starts_with('.')
        && !name.contains(['/', '\\', '\0', ':'])
        && (dir != "tts-models" || name.ends_with(".onnx") || name.ends_with(".onnx.json"))
}

/// Klasördeki yedeklenebilir düz dosyalar (symlink ve alt klasör atlanır).
fn media_files(base: &Path, dir: &str) -> Result<Vec<String>, String> {
    let mut names = Vec::new();
    let entries = match fs::read_dir(base.join(dir)) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(names),
        Err(e) => return Err(text(e)),
    };
    for entry in entries {
        let entry = entry.map_err(text)?;
        let is_file = entry.file_type().map_err(text)?.is_file();
        if let Ok(name) = entry.file_name().into_string() {
            if is_file && allowed(dir, &name) {
                names.push(name);
            }
        }
    }
    names.sort();
    Ok(names)
}

fn counts(conn: &Connection) -> Result<BTreeMap<String, i64>, String> {
    COUNTED
        .iter()
        .map(|t| {
            let n = conn.query_row(&format!("SELECT COUNT(*) FROM {t}"), [], |r| r.get(0));
            Ok((t.to_string(), n.map_err(err)?))
        })
        .collect()
}

/// `VACUUM INTO`: WAL dahil tutarlı tek dosyalık kopya.
fn snapshot(conn: &Connection, to: &Path) -> Result<(), String> {
    let to = to.to_str().ok_or("Geçersiz veri yolu")?;
    conn.execute("VACUUM INTO ?1", [to]).map(drop).map_err(err)
}

pub fn export_backup<W: Write + Seek>(conn: &Connection, paths: &AppPaths, out: W) -> Result<W, String> {
    let staging = Staging::new(&paths.base)?;
    let db_copy = staging.0.join(DB_NAME);
    snapshot(conn, &db_copy)?;
    let manifest = Manifest {
        app: "photudy".into(),
        schema_version: db::health(conn).map_err(err)?.schema_version,
        exported_at: conn
            .query_row("SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now')", [], |r| r.get(0))
            .map_err(err)?,
        counts: counts(conn)?,
    };

    let packed = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    // PDF/görsel/model zaten sıkışık: olduğu gibi sakla.
    let stored = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Stored)
        .large_file(true);
    let mut zip = ZipWriter::new(out);
    zip.start_file(MANIFEST, packed).map_err(text)?;
    zip.write_all(&serde_json::to_vec_pretty(&manifest).map_err(text)?).map_err(text)?;
    zip.start_file(DB_NAME, packed.large_file(true)).map_err(text)?;
    io::copy(&mut File::open(&db_copy).map_err(text)?, &mut zip).map_err(text)?;
    for dir in MEDIA {
        for name in media_files(&paths.base, dir)? {
            zip.start_file(format!("{dir}/{name}"), stored).map_err(text)?;
            let mut file = File::open(paths.base.join(dir).join(&name)).map_err(text)?;
            io::copy(&mut file, &mut zip).map_err(text)?;
        }
    }
    zip.finish().map_err(text)
}

/// `photudy-yedek-YYYY-AA-GG.zip`; var olan dosyanın üstüne yazmaz.
pub fn export_to_dir(conn: &Connection, paths: &AppPaths, dir: &Path) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(text)?;
    let date: String = conn
        .query_row("SELECT date('now','localtime')", [], |r| r.get(0))
        .map_err(err)?;
    for n in 1..1000 {
        let suffix = if n == 1 { String::new() } else { format!("-{n}") };
        let path = dir.join(format!("photudy-yedek-{date}{suffix}.zip"));
        let file = match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(file) => file,
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(text(e)),
        };
        return match export_backup(conn, paths, file).and_then(|f| f.sync_all().map_err(text)) {
            Ok(()) => Ok(path),
            Err(e) => {
                let _ = fs::remove_file(&path);
                Err(e)
            }
        };
    }
    Err("Benzersiz yedek adı üretilemedi".into())
}

/// Arşivi doğrulayarak `staging` içine açar; tek bir şüpheli girdi tüm yedeği reddettirir.
fn unpack(bytes: &[u8], staging: &Path) -> Result<Manifest, String> {
    let invalid = |why: &str| format!("Geçersiz yedek dosyası: {why}");
    let mut zip = ZipArchive::new(Cursor::new(bytes)).map_err(|_| invalid("zip okunamadı"))?;
    let manifest: Manifest = {
        let file = zip.by_name(MANIFEST).map_err(|_| invalid("manifest.json yok"))?;
        serde_json::from_reader(file.take(1 << 20)).map_err(|_| invalid("manifest.json bozuk"))?
    };
    if manifest.app != "photudy" {
        return Err(invalid("Photudy yedeği değil"));
    }
    for dir in MEDIA {
        fs::create_dir_all(staging.join(dir)).map_err(text)?;
    }
    let mut left = MAX_UNPACKED;
    let mut has_db = false;
    for i in 0..zip.len() {
        let file = zip.by_index(i).map_err(|_| invalid("zip bozuk"))?;
        let name = file.name().to_string();
        if name == MANIFEST {
            continue;
        }
        let safe = name == DB_NAME || name.split_once('/').is_some_and(|(d, f)| allowed(d, f));
        if !safe || file.is_dir() || file.is_symlink() {
            return Err(invalid(&format!("izin verilmeyen girdi: {name}")));
        }
        has_db |= name == DB_NAME;
        let mut out = File::create_new(staging.join(&name)).map_err(text)?;
        // CRC uyuşmazlığı burada hata verir.
        let written = io::copy(&mut file.take(left + 1), &mut out).map_err(|_| invalid("dosya bozuk"))?;
        left = left.checked_sub(written).ok_or_else(|| invalid("çok büyük"))?;
    }
    if !has_db {
        return Err(invalid("veritabanı yok"));
    }
    Ok(manifest)
}

/// Bütünlük + sürüm denetimi; eski sürüm yedek geçici kopyada güncellenir.
fn check_db(path: &Path) -> Result<(), String> {
    let invalid = |_| "Geçersiz yedek dosyası: veritabanı bozuk".to_string();
    {
        let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(invalid)?;
        let check: String = conn.query_row("PRAGMA integrity_check", [], |r| r.get(0)).map_err(invalid)?;
        let version: i64 = conn
            .query_row("SELECT MAX(version) FROM schema_migrations", [], |r| r.get(0))
            .map_err(invalid)?;
        let mut fresh = Connection::open_in_memory().map_err(err)?;
        db::migrate(&mut fresh).map_err(err)?;
        if check != "ok" || version < 1 {
            return Err("Geçersiz yedek dosyası: veritabanı bozuk".into());
        }
        if version > db::health(&fresh).map_err(err)?.schema_version {
            return Err("Bu yedek daha yeni bir Photudy sürümünden; önce uygulamayı güncelleyin".into());
        }
    }
    let mut conn = Connection::open(path).map_err(invalid)?;
    db::migrate(&mut conn).map_err(invalid)?;
    // v0.1.0 yedeği: hazır engel listesi açılıştaki gibi eklenir (yeni yedekte işaret zaten var).
    pomodoro::seed_presets(&conn)?;
    // Tablolar eksikse burada düşer.
    counts(&conn).map(drop)
}

/// Taşımaları kaydeder; `commit` çağrılmazsa hepsi ters sırayla geri alınır.
#[derive(Default)]
struct Moves(Vec<(PathBuf, PathBuf)>);

impl Moves {
    fn rename(&mut self, from: PathBuf, to: PathBuf) -> Result<(), String> {
        fs::rename(&from, &to).map_err(text)?;
        self.0.push((from, to));
        Ok(())
    }

    fn commit(mut self) {
        self.0.clear();
    }
}

impl Drop for Moves {
    fn drop(&mut self) {
        for (from, to) in self.0.iter().rev() {
            if let Err(e) = fs::rename(to, from) {
                eprintln!("yedek geri alma: {}: {e}", to.display());
            }
        }
    }
}

/// Doğrulanmış yedeği etkin veritabanı ve medya klasörlerinin yerine koyar. Önceki veriler
/// `photudy.db.pre-restore.bak` ve `pre-restore-media/` içinde kalır (bir sonraki geri yüklemeye dek).
pub fn import_backup(conn: &mut Connection, paths: &AppPaths, bytes: &[u8]) -> Result<BackupSummary, String> {
    let staging = Staging::new(&paths.base)?;
    let manifest = unpack(bytes, &staging.0)?;
    let new_db = staging.0.join(DB_NAME);
    check_db(&new_db)?;

    let bak = paths.base.join("photudy.db.pre-restore.bak");
    let fresh_bak = staging.0.join("current.db");
    snapshot(conn, &fresh_bak)?;
    fs::rename(&fresh_bak, &bak).map_err(text)?;

    let old = paths.base.join("pre-restore-media");
    let _ = fs::remove_dir_all(&old);
    let mut moves = Moves::default();
    for dir in MEDIA {
        fs::create_dir_all(paths.base.join(dir)).map_err(text)?;
        fs::create_dir_all(old.join(dir)).map_err(text)?;
        // Alt klasörler (ör. tts-models/piper) yerinde kalır.
        for name in media_files(&paths.base, dir)? {
            moves.rename(paths.base.join(dir).join(&name), old.join(dir).join(&name))?;
        }
        for name in media_files(&staging.0, dir)? {
            moves.rename(staging.0.join(dir).join(&name), paths.base.join(dir).join(&name))?;
        }
    }

    // SQLite backup API: açık bağlantıya tek işlemde yazar, dosya takası/WAL riski yok.
    let restore = |conn: &mut Connection, from: &Path| -> Result<(), String> {
        conn.restore(rusqlite::MAIN_DB, from, None::<fn(rusqlite::backup::Progress)>)
            .map_err(err)?;
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;").map_err(err)
    };
    if let Err(e) = restore(conn, &new_db) {
        restore(conn, &bak).map_err(|r| format!("{e}; geri alma da başarısız ({r}), yedek: {}", bak.display()))?;
        return Err(e);
    }
    moves.commit();

    Ok(BackupSummary {
        exported_at: manifest.exported_at,
        schema_version: db::health(conn).map_err(err)?.schema_version,
        counts: counts(conn)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn app() -> (tempfile::TempDir, AppPaths, Connection) {
        let tmp = tempfile::tempdir().unwrap();
        let paths = AppPaths::new(tmp.path());
        paths.ensure().unwrap();
        let conn = db::open(&paths.db).unwrap();
        (tmp, paths, conn)
    }

    fn export(conn: &Connection, paths: &AppPaths) -> Vec<u8> {
        export_backup(conn, paths, Cursor::new(Vec::new())).unwrap().into_inner()
    }

    fn zip_of(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        for (name, body) in entries {
            zip.start_file(*name, SimpleFileOptions::default()).unwrap();
            zip.write_all(body).unwrap();
        }
        zip.finish().unwrap().into_inner()
    }

    const GOOD_MANIFEST: &[u8] = br#"{"app":"photudy","schema_version":1,"exported_at":"x","counts":{}}"#;

    #[test]
    fn roundtrip_restores_rows_and_files() {
        let (_a, src, conn) = app();
        conn.execute_batch(
            "INSERT INTO books (id, title, file_path) VALUES (7, 'Fizik', 'fizik.pdf');
             INSERT INTO school_photos (id, file_path, caption) VALUES (3, 'kampus.png', 'bahar');",
        )
        .unwrap();
        db::set_setting(&conn, "theme", "dark").unwrap();
        pomodoro::seed_presets(&conn).unwrap();
        conn.execute("DELETE FROM focus_rules WHERE value <> 'steam'", []).unwrap();
        fs::write(src.pdfs.join("fizik.pdf"), b"%PDF-1.7 icerik").unwrap();
        fs::write(src.school_photos.join("kampus.png"), b"\x89PNG foto").unwrap();
        fs::write(src.tts_models.join("tr_TR-x.onnx"), b"model").unwrap();
        let bytes = export(&conn, &src);
        assert!(!src.base.join(".backup-tmp").exists());

        let (_b, dst, mut other) = app();
        db::set_setting(&other, "old", "1").unwrap();
        fs::write(dst.pdfs.join("eski.pdf"), b"eski").unwrap();
        fs::create_dir(dst.tts_models.join("piper")).unwrap();
        fs::write(dst.tts_models.join("piper/piper"), b"bin").unwrap();
        let summary = import_backup(&mut other, &dst, &bytes).unwrap();

        assert_eq!(summary.counts["books"], 1);
        assert_eq!(summary.counts["school_photos"], 1);
        assert_eq!(db::get_settings(&other).unwrap(), db::get_settings(&conn).unwrap());
        let title: String = other.query_row("SELECT title FROM books WHERE id = 7", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Fizik");
        let rules: Vec<_> = pomodoro::list_rules(&other).unwrap().into_iter().map(|r| r.value).collect();
        assert_eq!(rules, ["steam"]); // silinen hazır kurallar geri gelmez
        assert_eq!(fs::read(dst.pdfs.join("fizik.pdf")).unwrap(), b"%PDF-1.7 icerik");
        assert_eq!(fs::read(dst.school_photos.join("kampus.png")).unwrap(), b"\x89PNG foto");
        assert_eq!(fs::read(dst.tts_models.join("tr_TR-x.onnx")).unwrap(), b"model");
        assert!(dst.tts_models.join("piper/piper").exists());
        assert!(!dst.pdfs.join("eski.pdf").exists());
        assert!(dst.base.join("pre-restore-media/pdfs/eski.pdf").exists());
        assert!(dst.base.join("photudy.db.pre-restore.bak").exists());
        let mode: String = other.query_row("PRAGMA journal_mode", [], |r| r.get(0)).unwrap();
        assert_eq!(mode, "wal");
        // Geri yüklenen veri diske de yazılmış olmalı.
        drop(other);
        assert_eq!(db::get_settings(&db::open(&dst.db).unwrap()).unwrap()["theme"], "dark");
    }

    #[test]
    fn old_backup_without_presets_gets_them_once() {
        let (_a, src, conn) = app(); // v0.1.0: `focus_presets_seeded` yok
        let bytes = export(&conn, &src);
        let (_b, dst, mut other) = app();
        import_backup(&mut other, &dst, &bytes).unwrap();
        let count = |c: &Connection| pomodoro::list_rules(c).unwrap().len();
        let seeded = count(&other);
        assert!(seeded > 0);
        other.execute("DELETE FROM focus_rules WHERE value = 'steam'", []).unwrap();
        pomodoro::seed_presets(&other).unwrap(); // sonraki açılış
        assert_eq!(count(&other), seeded - 1);
    }

    #[test]
    fn bad_archives_are_rejected_and_nothing_changes() {
        let (tmp, paths, mut conn) = app();
        db::set_setting(&conn, "keep", "1").unwrap();
        fs::write(paths.pdfs.join("keep.pdf"), b"keep").unwrap();
        let cases = [
            b"not a zip".to_vec(),
            zip_of(&[(DB_NAME, b"x")]),
            zip_of(&[(MANIFEST, GOOD_MANIFEST)]),
            zip_of(&[(MANIFEST, GOOD_MANIFEST), ("../evil", b"x")]),
            zip_of(&[(MANIFEST, GOOD_MANIFEST), ("pdfs/../../evil", b"x")]),
            zip_of(&[(MANIFEST, GOOD_MANIFEST), ("tts-models/piper", b"x")]),
            zip_of(&[(MANIFEST, GOOD_MANIFEST), (DB_NAME, b"bozuk veritabani")]),
        ];
        for (i, bytes) in cases.iter().enumerate() {
            assert!(import_backup(&mut conn, &paths, bytes).is_err(), "durum {i}");
        }
        assert!(!tmp.path().join("evil").exists() && !tmp.path().parent().unwrap().join("evil").exists());
        assert_eq!(db::get_settings(&conn).unwrap()["keep"], "1");
        assert!(paths.pdfs.join("keep.pdf").exists());
    }
}
