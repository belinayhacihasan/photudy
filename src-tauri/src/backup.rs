//! Tam yedek: `.zip` = `manifest.json` + `photudy.db` + medya klasörlerindeki düz dosyalar.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};

use rusqlite::{Connection, ErrorCode, OpenFlags};
use serde::{Deserialize, Serialize};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::db::{self, err};
use crate::paths::AppPaths;
use crate::pomodoro;

const MEDIA: [&str; 3] = ["pdfs", "school-photos", "tts-models"];
const DB_NAME: &str = "photudy.db";
const MANIFEST: &str = "manifest.json";
/// Zip bombasına karşı açılmış boyut sınırı; arşivin kendi boyutu buna eklenir (medya sıkıştırılmadan
/// saklanır). Yalnız sabit sınır olsa 8 GB'ı aşan kitaplık yedeklenir ama geri yüklenemezdi.
const MAX_UNPACKED: u64 = if cfg!(test) { 4 << 20 } else { 8 << 30 };
/// Geri yüklemeden önceki medya dosyaları.
const PREVIOUS: &str = "pre-restore-media";
/// `PREVIOUS` içinde, medya taşınırken durur. Açılışta varsa işlem yarıda kesilmiştir.
const PENDING: &str = "pending";
/// `schema_migrations` dışındaki tüm tablolar.
const COUNTED: [&str; 18] = [
    "app_settings",
    "book_annotations",
    "books",
    "calendar_events",
    "daily_tasks",
    "flashcard_decks",
    "flashcard_reviews",
    "flashcards",
    "focus_rules",
    "notebook_pages",
    "notebooks",
    "photon_messages",
    "photon_mood_logs",
    "pomodoro_sessions",
    "school_links",
    "school_photos",
    "school_profile",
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
    /// Veritabanında kayıtlı olup dosyası bulunmayan kitap/fotoğraf sayısı.
    pub missing: usize,
}

#[derive(Debug, Serialize)]
pub struct Exported {
    pub path: String,
    pub missing: usize,
}

fn text(e: impl std::fmt::Display) -> String {
    format!("Yedekleme hatası: {e}")
}

/// Dolu disk "yedek bozuk" diye bildirilmesin: kullanıcı sağlam yedeğini atmasın.
fn unpack_error(e: io::Error) -> String {
    match e.kind() {
        io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => text(e),
        _ => "Geçersiz yedek dosyası: dosya bozuk".into(),
    }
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

fn missing_files(conn: &Connection, root: &Path) -> Result<usize, String> {
    let mut missing = 0;
    for (table, dir) in [("books", "pdfs"), ("school_photos", "school-photos")] {
        let mut stmt = conn.prepare(&format!("SELECT file_path FROM {table}")).map_err(err)?;
        for name in stmt.query_map([], |r| r.get::<_, String>(0)).map_err(err)? {
            let name = name.map_err(err)?;
            missing += usize::from(!(allowed(dir, &name) && root.join(dir).join(&name).is_file()));
        }
    }
    Ok(missing)
}

/// Yedeğin anlık görüntüsü; artık veritabanı bağlantısı gerekmez.
pub struct Snapshot {
    staging: Staging,
    manifest: Manifest,
    base: PathBuf,
    missing: usize,
}

/// Veritabanı kilidi altında çalışır, kısadır: DB kopyası + medya dosyalarına sert bağ
/// (yedek yazılırken silinen kitap yine yedeğe girer).
pub fn prepare_export(conn: &Connection, paths: &AppPaths) -> Result<Snapshot, String> {
    let staging = Staging::new(&paths.base)?;
    snapshot(conn, &staging.0.join(DB_NAME))?;
    for dir in MEDIA {
        fs::create_dir(staging.0.join(dir)).map_err(text)?;
        for name in media_files(&paths.base, dir)? {
            let (from, to) = (paths.base.join(dir).join(&name), staging.0.join(dir).join(&name));
            if fs::hard_link(&from, &to).is_err() {
                fs::copy(&from, &to).map_err(text)?;
            }
        }
    }
    let manifest = Manifest {
        app: "photudy".into(),
        schema_version: db::health(conn).map_err(err)?.schema_version,
        exported_at: conn
            .query_row("SELECT strftime('%Y-%m-%dT%H:%M:%SZ','now')", [], |r| r.get(0))
            .map_err(err)?,
        counts: counts(conn)?,
    };
    let missing = missing_files(conn, &staging.0)?;
    Ok(Snapshot { staging, manifest, base: paths.base.clone(), missing })
}

fn write_zip(snap: &Snapshot, out: File) -> Result<(), String> {
    let packed = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .large_file(true);
    // PDF/görsel/model zaten sıkışık: olduğu gibi sakla.
    let stored = packed.compression_method(CompressionMethod::Stored);
    let mut zip = ZipWriter::new(BufWriter::new(out));
    zip.start_file(MANIFEST, packed).map_err(text)?;
    zip.write_all(&serde_json::to_vec_pretty(&snap.manifest).map_err(text)?).map_err(text)?;
    let from = &snap.staging.0;
    zip.start_file(DB_NAME, packed).map_err(text)?;
    io::copy(&mut File::open(from.join(DB_NAME)).map_err(text)?, &mut zip).map_err(text)?;
    for dir in MEDIA {
        for name in media_files(from, dir)? {
            zip.start_file(format!("{dir}/{name}"), stored).map_err(text)?;
            let mut file = File::open(from.join(dir).join(&name)).map_err(text)?;
            io::copy(&mut file, &mut zip).map_err(text)?;
        }
    }
    let file = zip.finish().map_err(text)?.into_inner().map_err(text)?;
    file.sync_all().map_err(text)
}

/// Önce geçici ada yazar, bitince yeniden adlandırır: yarım yedek dosyası kalmaz.
/// Üstüne yazma onayını dosya penceresi sorar.
pub fn write_backup(snap: Snapshot, target: &Path) -> Result<Exported, String> {
    let (Some(parent), Some(name)) = (target.parent(), target.file_name().and_then(|n| n.to_str())) else {
        return Err("Geçersiz dosya yolu".into());
    };
    if !target.is_absolute() || !name.ends_with(".zip") {
        return Err("Geçersiz dosya yolu".into());
    }
    // Canlı verinin üstüne yazılmasın.
    if parent.canonicalize().map_err(text)?.starts_with(snap.base.canonicalize().map_err(text)?) {
        return Err("Yedek, uygulamanın veri klasörüne kaydedilemez".into());
    }
    let part = parent.join(format!(".{name}.{}.part", std::process::id()));
    let done = File::create(&part)
        .map_err(text)
        .and_then(|out| write_zip(&snap, out))
        .and_then(|()| fs::rename(&part, target).map_err(text));
    if let Err(e) = done {
        let _ = fs::remove_file(&part);
        return Err(e);
    }
    Ok(Exported { path: target.display().to_string(), missing: snap.missing })
}

/// Açılıp doğrulanmış, henüz uygulanmamış yedek.
pub struct Unpacked {
    staging: Staging,
    manifest: Manifest,
}

/// Arşivi doğrulayarak geçici dizine akışla açar (RAM'e alınmaz); tek bir şüpheli girdi
/// tüm yedeği reddettirir. Veritabanı bağlantısı gerekmez.
pub fn read_backup(paths: &AppPaths, source: &Path) -> Result<Unpacked, String> {
    let invalid = |why: &str| format!("Geçersiz yedek dosyası: {why}");
    let source = File::open(source).map_err(text)?;
    let mut left = MAX_UNPACKED + source.metadata().map_err(text)?.len();
    let staging = Staging::new(&paths.base)?;
    let mut zip = ZipArchive::new(BufReader::new(source)).map_err(|_| invalid("zip okunamadı"))?;
    let manifest: Manifest = {
        let file = zip.by_name(MANIFEST).map_err(|_| invalid("manifest.json yok"))?;
        serde_json::from_reader(file.take(1 << 20)).map_err(|_| invalid("manifest.json bozuk"))?
    };
    if manifest.app != "photudy" {
        return Err(invalid("Photudy yedeği değil"));
    }
    for dir in MEDIA {
        fs::create_dir_all(staging.0.join(dir)).map_err(text)?;
    }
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
        let mut out = File::create_new(staging.0.join(&name)).map_err(text)?;
        // CRC uyuşmazlığı burada hata verir. Eski dosyalar yerinden oynamadan yenileri diske insin.
        let written = io::copy(&mut file.take(left + 1), &mut out)
            .and_then(|n| out.sync_all().map(|()| n))
            .map_err(unpack_error)?;
        left = left.checked_sub(written).ok_or_else(|| invalid("çok büyük"))?;
    }
    if !has_db {
        return Err(invalid("veritabanı yok"));
    }
    check_db(&staging.0.join(DB_NAME))?;
    Ok(Unpacked { staging, manifest })
}

/// Bütünlük + sürüm denetimi; eski sürüm yedek geçici kopyada güncellenir.
fn check_db(path: &Path) -> Result<(), String> {
    let invalid = |e: rusqlite::Error| match e.sqlite_error_code() {
        Some(ErrorCode::DiskFull) => text(e),
        _ => "Geçersiz yedek dosyası: veritabanı bozuk".into(),
    };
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

/// Yarıda kesilmiş (güç kesintisi, SIGKILL) geri yüklemenin kenara aldığı dosyaları yerine koyar.
/// Yedekten gelmiş dosyalar silinmez: veritabanı çoktan yazılmışsa da onun dosyaları yerinde kalır.
pub fn recover(paths: &AppPaths) -> Result<(), String> {
    let old = paths.base.join(PREVIOUS);
    if !old.join(PENDING).exists() {
        return Ok(());
    }
    for dir in MEDIA {
        for name in media_files(&old, dir)? {
            fs::rename(old.join(dir).join(&name), paths.base.join(dir).join(&name)).map_err(text)?;
        }
    }
    fs::remove_file(old.join(PENDING)).map_err(text)
}

/// Etkin medyayı `pre-restore-media/` içine, yedektekini onun yerine taşır.
fn swap_media(paths: &AppPaths, staging: &Path) -> Result<Moves, String> {
    recover(paths)?; // önceki işlem yarım kaldıysa eski dosyaların tek kopyası orada
    let old = paths.base.join(PREVIOUS);
    let _ = fs::remove_dir_all(&old);
    fs::create_dir_all(&old).map_err(text)?;
    File::create(old.join(PENDING)).map_err(text)?;
    let mut moves = Moves::default();
    for dir in MEDIA {
        fs::create_dir_all(paths.base.join(dir)).map_err(text)?;
        fs::create_dir_all(old.join(dir)).map_err(text)?;
        // Alt klasörler (ör. tts-models/piper) yerinde kalır.
        for name in media_files(&paths.base, dir)? {
            moves.rename(paths.base.join(dir).join(&name), old.join(dir).join(&name))?;
        }
        for name in media_files(staging, dir)? {
            moves.rename(staging.join(dir).join(&name), paths.base.join(dir).join(&name))?;
        }
    }
    Ok(moves)
}

/// Doğrulanmış yedeği etkin veritabanı ve medya klasörlerinin yerine koyar. Önceki veriler
/// `photudy.db.pre-restore.bak` ve `pre-restore-media/` içinde kalır (bir sonraki geri yüklemeye dek).
pub fn apply_backup(conn: &mut Connection, paths: &AppPaths, unpacked: Unpacked) -> Result<BackupSummary, String> {
    let Unpacked { staging, manifest } = unpacked;
    let new_db = staging.0.join(DB_NAME);

    let bak = paths.base.join("photudy.db.pre-restore.bak");
    let fresh_bak = staging.0.join("current.db");
    snapshot(conn, &fresh_bak)?;
    fs::rename(&fresh_bak, &bak).map_err(text)?;

    let moves = swap_media(paths, &staging.0)?;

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
    let _ = fs::remove_file(paths.base.join(PREVIOUS).join(PENDING));

    Ok(BackupSummary {
        exported_at: manifest.exported_at,
        schema_version: db::health(conn).map_err(err)?.schema_version,
        counts: counts(conn)?,
        missing: missing_files(conn, &paths.base)?,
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

    fn export_to(conn: &Connection, paths: &AppPaths, target: &Path) -> Result<Exported, String> {
        write_backup(prepare_export(conn, paths)?, target)
    }

    fn export(conn: &Connection, paths: &AppPaths) -> Vec<u8> {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("y.zip");
        export_to(conn, paths, &target).unwrap();
        fs::read(target).unwrap()
    }

    fn import_from(conn: &mut Connection, paths: &AppPaths, source: &Path) -> Result<BackupSummary, String> {
        let unpacked = read_backup(paths, source)?;
        apply_backup(conn, paths, unpacked)
    }

    fn import(conn: &mut Connection, paths: &AppPaths, bytes: &[u8]) -> Result<BackupSummary, String> {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("y.zip"), bytes).unwrap();
        import_from(conn, paths, &dir.path().join("y.zip"))
    }

    fn zip_of(entries: &[(&str, &[u8])]) -> Vec<u8> {
        let mut zip = ZipWriter::new(std::io::Cursor::new(Vec::new()));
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
             INSERT INTO school_photos (id, file_path, caption) VALUES (3, 'kampus.png', 'bahar');
             INSERT INTO book_annotations (book_id, page, kind, color, rects_json, text) VALUES
               (7, 2, 'highlight', '#ffee00', '[[0.1,0.2,0.3,0.05]]', ''),
               (7, 3, 'note', '#00aaff', '[[0.5,0.5,0.2,0.1]]', 'türev notu');",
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
        let summary = import(&mut other, &dst, &bytes).unwrap();

        assert_eq!(summary.counts["books"], 1);
        assert_eq!(summary.counts["school_photos"], 1);
        assert_eq!(db::get_settings(&other).unwrap(), db::get_settings(&conn).unwrap());
        let title: String = other.query_row("SELECT title FROM books WHERE id = 7", [], |r| r.get(0)).unwrap();
        assert_eq!(title, "Fizik");
        assert_eq!(summary.counts["book_annotations"], 2);
        let notes = |c: &Connection| crate::books::list_annotations(c, 7).unwrap();
        let got: Vec<_> = notes(&other).into_iter().map(|a| (a.page, a.kind, a.color, a.rects_json, a.text)).collect();
        let want: Vec<_> = notes(&conn).into_iter().map(|a| (a.page, a.kind, a.color, a.rects_json, a.text)).collect();
        assert_eq!(got, want);
        // Geri yüklemeden sonra da yabancı anahtarlar açık.
        let fk: i64 = other.query_row("PRAGMA foreign_keys", [], |r| r.get(0)).unwrap();
        assert_eq!(fk, 1);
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
        import(&mut other, &dst, &bytes).unwrap();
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
            assert!(import(&mut conn, &paths, bytes).is_err(), "durum {i}");
        }
        assert!(!tmp.path().join("evil").exists() && !tmp.path().parent().unwrap().join("evil").exists());
        assert_eq!(db::get_settings(&conn).unwrap()["keep"], "1");
        assert!(paths.pdfs.join("keep.pdf").exists());
    }

    #[test]
    fn v010_backup_opens() {
        let tmp = tempfile::tempdir().unwrap();
        let old = Connection::open(tmp.path().join(DB_NAME)).unwrap();
        old.execute_batch(db::MIGRATIONS[0]).unwrap();
        old.execute_batch(
            "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT '');
             INSERT INTO schema_migrations (version) VALUES (1);
             INSERT INTO books (title, file_path, last_page) VALUES ('Fizik', 'f.pdf', 9);",
        )
        .unwrap();
        drop(old);
        let db_bytes = fs::read(tmp.path().join(DB_NAME)).unwrap();
        let bytes = zip_of(&[(MANIFEST, GOOD_MANIFEST), (DB_NAME, &db_bytes), ("pdfs/f.pdf", b"%PDF-1.4")]);
        let (_b, dst, mut conn) = app();
        let summary = import(&mut conn, &dst, &bytes).unwrap();
        assert_eq!((summary.schema_version, summary.counts["books"], summary.counts["photon_messages"], summary.missing), (db::MIGRATIONS.len() as i64, 1, 0, 0));
    }

    #[test]
    fn missing_files_are_counted_and_target_is_guarded() {
        let (_a, src, conn) = app();
        conn.execute_batch(
            "INSERT INTO books (title, file_path) VALUES ('Kayıp', 'yok.pdf');
             INSERT INTO school_photos (file_path) VALUES ('yok.png');",
        )
        .unwrap();
        let out = tempfile::tempdir().unwrap();
        let target = out.path().join("y.zip");
        fs::write(&target, b"eski").unwrap(); // üstüne yazma pencerede onaylandı
        assert_eq!(export_to(&conn, &src, &target).unwrap().missing, 2);
        let (_b, dst, mut other) = app();
        assert_eq!(import_from(&mut other, &dst, &target).unwrap().missing, 2);
        for bad in [src.base.join("y.zip"), src.pdfs.join("y.zip"), out.path().join("y.db"), "y.zip".into(), out.path().join("yok/y.zip")] {
            assert!(export_to(&conn, &src, &bad).is_err(), "{bad:?}");
        }
        // Yazma yarıda kalırsa ne yarım dosya ne eski yedeğin kaybı olur.
        fs::create_dir(out.path().join("klasor.zip")).unwrap();
        assert!(export_to(&conn, &src, &out.path().join("klasor.zip")).is_err());
        let left: Vec<_> = fs::read_dir(out.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(left.len(), 2, "{left:?}");
        assert!(!src.base.join(".backup-tmp").exists());
    }

    #[test]
    fn truncated_or_corrupt_backup_changes_nothing() {
        let (_a, src, conn) = app();
        fs::write(src.pdfs.join("a.pdf"), vec![7u8; 100_000]).unwrap();
        let good = export(&conn, &src);
        let (_b, dst, mut other) = app();
        db::set_setting(&other, "keep", "1").unwrap();
        fs::write(dst.pdfs.join("keep.pdf"), b"keep").unwrap();
        let mut flipped = good.clone();
        let at = flipped.windows(8).position(|w| w == [7; 8]).unwrap();
        flipped[at] = 8; // CRC uyuşmaz
        for bytes in [&good[..good.len() / 2], &good[..good.len() - 10], &flipped] {
            assert!(import(&mut other, &dst, bytes).is_err());
        }
        assert_eq!(db::get_settings(&other).unwrap()["keep"], "1");
        assert!(dst.pdfs.join("keep.pdf").exists() && !dst.pdfs.join("a.pdf").exists());
        assert!(!dst.base.join(".backup-tmp").exists());
    }

    #[test]
    fn size_limit_stops_bombs_but_not_big_libraries() {
        let big = vec![0u8; 3 * MAX_UNPACKED as usize];
        let (_a, src, conn) = app();
        fs::write(src.pdfs.join("a.pdf"), &big).unwrap();
        let bytes = export(&conn, &src); // olduğu gibi saklanır: arşiv de büyük
        let (_b, dst, mut other) = app();
        import(&mut other, &dst, &bytes).unwrap();
        assert_eq!(fs::read(dst.pdfs.join("a.pdf")).unwrap(), big);
        let bomb = zip_of(&[(MANIFEST, GOOD_MANIFEST), ("pdfs/b.pdf", &big)]);
        assert!(bomb.len() < 100_000);
        assert_eq!(import(&mut other, &dst, &bomb).unwrap_err(), "Geçersiz yedek dosyası: çok büyük");
    }

    #[test]
    fn interrupted_restore_gives_files_back() {
        let (_a, src, conn) = app();
        fs::write(src.pdfs.join("yeni.pdf"), b"yeni").unwrap();
        let bytes = export(&conn, &src);
        let (_b, dst, mut other) = app();
        let (eski, kenarda) = (dst.pdfs.join("eski.pdf"), dst.base.join("pre-restore-media/pdfs/eski.pdf"));
        fs::write(&eski, b"eski").unwrap();
        fs::write(src.base.join("y.zip"), &bytes).unwrap();
        let unpacked = read_backup(&dst, &src.base.join("y.zip")).unwrap();
        // Güç kesintisi: dosyalar yer değiştirdi, veritabanı henüz eski.
        std::mem::forget(swap_media(&dst, &unpacked.staging.0).unwrap());
        assert!(!eski.exists() && kenarda.exists());
        recover(&dst).unwrap(); // sonraki açılış
        assert_eq!(fs::read(&eski).unwrap(), b"eski");
        // Biten geri yüklemede eski dosya kenarda kalır, açılışta geri karışmaz.
        import(&mut other, &dst, &bytes).unwrap();
        recover(&dst).unwrap();
        assert!(!eski.exists() && kenarda.exists() && dst.pdfs.join("yeni.pdf").exists());
    }

    #[test]
    fn full_disk_is_not_reported_as_corrupt_backup() {
        let full = unpack_error(io::Error::from_raw_os_error(libc::ENOSPC));
        assert!(full.starts_with("Yedekleme hatası: "), "{full}");
        assert_eq!(unpack_error(io::ErrorKind::InvalidData.into()), "Geçersiz yedek dosyası: dosya bozuk");
    }

    /// `cargo test --release big_backup -- --ignored --nocapture`
    #[test]
    #[ignore = "300 MB disk yazar; elle çalıştırılır"]
    fn big_backup_roundtrip() {
        let rss = || {
            let status = fs::read_to_string("/proc/self/status").unwrap();
            status.lines().find(|l| l.starts_with("VmHWM")).unwrap().to_string()
        };
        let sha = |p: &Path| {
            let out = std::process::Command::new("sha256sum").arg(p).output().unwrap();
            String::from_utf8(out.stdout).unwrap()[..64].to_string()
        };
        let (_a, src, conn) = app();
        let pdf = src.pdfs.join("buyuk.pdf");
        let mut random = File::open("/dev/urandom").unwrap().take(320 << 20);
        let mut file = File::create(&pdf).unwrap();
        file.write_all(b"%PDF-1.7\n").unwrap();
        io::copy(&mut random, &mut file).unwrap();
        conn.execute("INSERT INTO books (title, file_path, last_page) VALUES ('Büyük', 'buyuk.pdf', 77)", []).unwrap();
        pomodoro::seed_presets(&conn).unwrap(); // gerçek uygulama açılışta ekler
        let out = tempfile::tempdir().unwrap();
        let target = out.path().join("y.zip");
        let before = rss();
        let start = std::time::Instant::now();
        export_to(&conn, &src, &target).unwrap();
        println!("dışa: {:?}", start.elapsed());
        let (_b, dst, mut other) = app();
        let start = std::time::Instant::now();
        let summary = import_from(&mut other, &dst, &target).unwrap();
        println!("içe: {:?}; tepe RAM önce [{before}] sonra [{}]", start.elapsed(), rss());
        assert_eq!(summary.counts, counts(&conn).unwrap());
        assert_eq!(sha(&dst.pdfs.join("buyuk.pdf")), sha(&pdf));
        assert_eq!(summary.missing, 0);
    }
}
