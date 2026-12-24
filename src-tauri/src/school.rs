//! My School: profil, okul linkleri, kampüs fotoğrafları. Linkler yalnızca sistem tarayıcısında açılır.

use std::fs;
use std::path::Path;
use std::process::Command;

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;

use crate::books::{blank_to_none, resolve, safe_stem, write_unique};
use crate::db::err;

const MAX_PHOTO_BYTES: usize = 20 * 1024 * 1024;

#[derive(Debug, Default, Serialize)]
pub struct SchoolProfile {
    pub university_name: String,
    pub department: String,
    pub student_name: String,
}

#[derive(Debug, Serialize)]
pub struct SchoolLink {
    pub id: i64,
    pub label: String,
    pub url: String,
    pub category: String,
    pub icon: Option<String>,
    pub sort_order: i64,
}

#[derive(Debug, Serialize)]
pub struct SchoolPhoto {
    pub id: i64,
    /// `school-photos/` içindeki dosya adı.
    pub file_path: String,
    pub caption: String,
    pub sort_order: i64,
    pub created_at: String,
}

pub fn get_profile(conn: &Connection) -> Result<SchoolProfile, String> {
    conn.query_row(
        "SELECT university_name, department, student_name FROM school_profile WHERE id = 1",
        [],
        |r| {
            Ok(SchoolProfile {
                university_name: r.get(0)?,
                department: r.get(1)?,
                student_name: r.get(2)?,
            })
        },
    )
    .optional()
    .map_err(err)
    .map(Option::unwrap_or_default)
}

pub fn save_profile(
    conn: &Connection,
    university_name: &str,
    department: &str,
    student_name: &str,
) -> Result<SchoolProfile, String> {
    conn.execute(
        "INSERT INTO school_profile (id, university_name, department, student_name) VALUES (1, ?1, ?2, ?3)
         ON CONFLICT(id) DO UPDATE SET university_name = ?1, department = ?2, student_name = ?3,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')",
        params![university_name.trim(), department.trim(), student_name.trim()],
    )
    .map_err(err)?;
    get_profile(conn)
}

/// Yalnızca `http`/`https` ve sunucu adı olan adresler. Dönen değer normalize edilmiş adrestir.
pub fn clean_url(url: &str) -> Result<String, String> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    let bad = || "Geçersiz adres: yalnızca http:// veya https:// kabul edilir".to_string();
    // `Url::parse` sekme/satır sonunu sessizce siler ve `http:host` biçimini onarır: önceden reddet.
    if !(lower.starts_with("http://") || lower.starts_with("https://"))
        || url.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err(bad());
    }
    let parsed = tauri::Url::parse(url).map_err(|_| bad())?;
    if parsed.host_str().is_none_or(str::is_empty) {
        return Err(bad());
    }
    Ok(parsed.into())
}

/// Sistem varsayılan tarayıcısı; uygulama WebView'ı hiç kullanılmaz. Kabuk yok, URL tek argüman.
pub fn open_external(url: &str) -> Result<(), String> {
    let url = clean_url(url)?;
    let mut command = if cfg!(target_os = "macos") {
        Command::new("open")
    } else if cfg!(target_os = "windows") {
        // `cmd /C start` adresteki `&` ile komut çalıştırır; bu çağrı kabuktan geçmez.
        let mut c = Command::new("rundll32");
        c.arg("url.dll,FileProtocolHandler");
        c
    } else {
        Command::new("xdg-open")
    };
    let mut child = command.arg(url).spawn().map_err(|e| format!("Tarayıcı açılamadı: {e}"))?;
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

const LINK_COLUMNS: &str = "id, label, url, category, icon, sort_order";

fn link_row(r: &Row) -> rusqlite::Result<SchoolLink> {
    Ok(SchoolLink {
        id: r.get(0)?,
        label: r.get(1)?,
        url: r.get(2)?,
        category: r.get(3)?,
        icon: r.get(4)?,
        sort_order: r.get(5)?,
    })
}

fn get_link(conn: &Connection, id: i64) -> Result<SchoolLink, String> {
    conn.query_row(&format!("SELECT {LINK_COLUMNS} FROM school_links WHERE id = ?1"), [id], link_row)
        .optional()
        .map_err(err)?
        .ok_or_else(|| "Link bulunamadı".to_string())
}

pub fn list_links(conn: &Connection) -> Result<Vec<SchoolLink>, String> {
    let mut stmt = conn
        .prepare(&format!("SELECT {LINK_COLUMNS} FROM school_links ORDER BY sort_order, id"))
        .map_err(err)?;
    let rows = stmt.query_map([], link_row).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

fn check_link<'a>(label: &'a str, url: &str, category: &str) -> Result<(&'a str, String), String> {
    let label = label.trim();
    if label.is_empty() {
        return Err("Link adı boş olamaz".into());
    }
    if !["obs", "mail", "lms", "other"].contains(&category) {
        return Err("Geçersiz kategori".into());
    }
    Ok((label, clean_url(url)?))
}

pub fn create_link(
    conn: &Connection,
    label: &str,
    url: &str,
    category: &str,
    icon: &str,
) -> Result<SchoolLink, String> {
    let (label, url) = check_link(label, url, category)?;
    conn.execute(
        "INSERT INTO school_links (label, url, category, icon, sort_order)
         VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM school_links))",
        params![label, url, category, blank_to_none(icon)],
    )
    .map_err(err)?;
    get_link(conn, conn.last_insert_rowid())
}

pub fn update_link(
    conn: &Connection,
    id: i64,
    label: &str,
    url: &str,
    category: &str,
    icon: &str,
) -> Result<SchoolLink, String> {
    let (label, url) = check_link(label, url, category)?;
    conn.execute(
        "UPDATE school_links SET label = ?2, url = ?3, category = ?4, icon = ?5 WHERE id = ?1",
        params![id, label, url, category, blank_to_none(icon)],
    )
    .map_err(err)?;
    get_link(conn, id)
}

pub fn reorder_links(conn: &Connection, ordered_ids: &[i64]) -> Result<(), String> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    for (order, id) in (0i64..).zip(ordered_ids) {
        let n = tx
            .execute("UPDATE school_links SET sort_order = ?2 WHERE id = ?1", params![id, order])
            .map_err(err)?;
        if n == 0 {
            return Err("Link bulunamadı".into());
        }
    }
    tx.commit().map_err(err)
}

pub fn delete_link(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM school_links WHERE id = ?1", [id]).map_err(err)?;
    Ok(())
}

/// (ad, adres, kategori, simge). `src/lib/ipc.ts` içindeki kopyayla aynı.
type Template = [(&'static str, &'static str, &'static str, &'static str)];

const GENERIC: &Template = &[
    ("OBS (adresi düzenle)", "https://obs.example.com/", "obs", "🎓"),
    ("Kurumsal Mail (adresi düzenle)", "https://mail.example.com/", "mail", "✉️"),
    ("LMS / Ders Sistemi (adresi düzenle)", "https://lms.example.com/", "lms", "📚"),
    ("Kütüphane (adresi düzenle)", "https://kutuphane.example.com/", "other", "🏛️"),
];

/// Aynı adresli link varsa atlanır: tekrar yüklemek çoğaltmaz.
pub fn apply_template(conn: &Connection, template_id: &str) -> Result<Vec<SchoolLink>, String> {
    let template = match template_id {
        "generic" => GENERIC,
        _ => return Err("Bilinmeyen şablon".into()),
    };
    for (label, url, category, icon) in template {
        let exists: bool = conn
            .query_row("SELECT EXISTS(SELECT 1 FROM school_links WHERE url = ?1)", [url], |r| r.get(0))
            .map_err(err)?;
        if !exists {
            create_link(conn, label, url, category, icon)?;
        }
    }
    list_links(conn)
}

const PHOTO_COLUMNS: &str = "id, file_path, caption, sort_order, created_at";

fn photo_row(r: &Row) -> rusqlite::Result<SchoolPhoto> {
    Ok(SchoolPhoto {
        id: r.get(0)?,
        file_path: r.get(1)?,
        caption: r.get(2)?,
        sort_order: r.get(3)?,
        created_at: r.get(4)?,
    })
}

fn get_photo(conn: &Connection, id: i64) -> Result<SchoolPhoto, String> {
    conn.query_row(&format!("SELECT {PHOTO_COLUMNS} FROM school_photos WHERE id = ?1"), [id], photo_row)
        .optional()
        .map_err(err)?
        .ok_or_else(|| "Fotoğraf bulunamadı".to_string())
}

pub fn list_photos(conn: &Connection) -> Result<Vec<SchoolPhoto>, String> {
    let mut stmt = conn
        .prepare(&format!("SELECT {PHOTO_COLUMNS} FROM school_photos ORDER BY sort_order, id"))
        .map_err(err)?;
    let rows = stmt.query_map([], photo_row).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

/// Uzantı ve dosya imzası birlikte doğrulanır.
pub fn import_photo(
    conn: &Connection,
    dir: &Path,
    filename: &str,
    caption: &str,
    bytes: &[u8],
) -> Result<SchoolPhoto, String> {
    let name = filename.rsplit(['/', '\\']).next().unwrap_or_default();
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    let ext = ext.to_ascii_lowercase();
    let valid = match ext.as_str() {
        "png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "jpg" | "jpeg" => bytes.starts_with(&[0xff, 0xd8, 0xff]),
        "webp" => bytes.len() > 12 && bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP",
        _ => false,
    };
    if !valid {
        return Err("Yalnızca geçerli PNG, JPG veya WEBP eklenebilir".into());
    }
    if bytes.len() > MAX_PHOTO_BYTES {
        return Err("Fotoğraf 20 MB sınırını aşıyor".into());
    }
    let file = write_unique(dir, &safe_stem(stem), &ext, bytes)?;
    let inserted = conn.execute(
        "INSERT INTO school_photos (file_path, caption, sort_order)
         VALUES (?1, ?2, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM school_photos))",
        params![file, caption.trim()],
    );
    if let Err(e) = inserted {
        let _ = fs::remove_file(dir.join(&file));
        return Err(err(e));
    }
    get_photo(conn, conn.last_insert_rowid())
}

pub fn read_photo(conn: &Connection, dir: &Path, id: i64) -> Result<Vec<u8>, String> {
    let photo = get_photo(conn, id)?;
    fs::read(resolve(dir, &photo.file_path)?).map_err(|e| format!("Fotoğraf okunamadı: {e}"))
}

pub fn update_photo_caption(conn: &Connection, id: i64, caption: &str) -> Result<SchoolPhoto, String> {
    conn.execute("UPDATE school_photos SET caption = ?2 WHERE id = ?1", params![id, caption.trim()])
        .map_err(err)?;
    get_photo(conn, id)
}

pub fn delete_photo(conn: &Connection, dir: &Path, id: i64) -> Result<(), String> {
    let photo = get_photo(conn, id)?;
    conn.execute("DELETE FROM school_photos WHERE id = ?1", [id]).map_err(err)?;
    // Dosya zaten yoksa (ya da yol güvensizse) kayıt silinmiş olması yeterli.
    if let Ok(file) = resolve(dir, &photo.file_path) {
        fs::remove_file(file).map_err(|e| format!("Fotoğraf silinemedi: {e}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::tests::temp_db;

    const PNG: &[u8] = b"\x89PNG\r\n\x1a\nbody";

    #[test]
    fn profile_and_link_lifecycle() {
        let (_tmp, conn) = temp_db();
        assert_eq!(get_profile(&conn).unwrap().university_name, "");
        save_profile(&conn, " Uni ", "Fizik", "Ada").unwrap();
        let p = save_profile(&conn, "Uni", "Matematik", "Ada").unwrap();
        assert_eq!((p.university_name.as_str(), p.department.as_str()), ("Uni", "Matematik"));

        let a = create_link(&conn, "A", "https://a.example.com", "obs", "").unwrap();
        let b = create_link(&conn, "B", "http://b.example.com/x?y=1&z=2", "other", "📌").unwrap();
        assert!(create_link(&conn, " ", "https://a.example.com", "obs", "").is_err());
        assert!(create_link(&conn, "C", "https://c.example.com", "??", "").is_err());
        assert_eq!(update_link(&conn, a.id, "A2", "https://a2.example.com", "mail", "").unwrap().label, "A2");
        assert!(update_link(&conn, a.id, "A2", "file:///etc/passwd", "mail", "").is_err());
        reorder_links(&conn, &[b.id, a.id]).unwrap();
        assert_eq!(list_links(&conn).unwrap()[0].id, b.id);
        assert!(reorder_links(&conn, &[a.id, 999]).is_err());
        assert_eq!(list_links(&conn).unwrap()[0].id, b.id, "hatalı sıralama geri alınır");
        delete_link(&conn, b.id).unwrap();
        assert_eq!(list_links(&conn).unwrap().len(), 1);
    }

    #[test]
    fn rejects_dangerous_urls() {
        for bad in [
            "javascript:alert(1)",
            "file:///etc/passwd",
            "data:text/html,x",
            "",
            "   ",
            "https://",
            "http:example.com",
            "example.com",
            "https://a.com/\nx",
            "-https://a.com",
            "ftp://a.com",
        ] {
            assert!(clean_url(bad).is_err(), "{bad:?}");
            assert!(open_external(bad).is_err(), "{bad:?}");
        }
        assert_eq!(clean_url(" HTTPS://Example.com/a ").unwrap(), "https://example.com/a");
    }

    #[test]
    fn templates_load_once_and_stay_editable() {
        let (_tmp, conn) = temp_db();
        assert_eq!(apply_template(&conn, "generic").unwrap().len(), GENERIC.len());
        assert_eq!(apply_template(&conn, "generic").unwrap().len(), GENERIC.len());
        let all = list_links(&conn).unwrap();
        assert_eq!(get_profile(&conn).unwrap().university_name, "");
        delete_link(&conn, all[0].id).unwrap();
        assert_eq!(apply_template(&conn, "generic").unwrap().len(), GENERIC.len());
        assert!(apply_template(&conn, "yok").is_err());
    }

    #[test]
    fn photo_lifecycle_and_traversal() {
        let (tmp, conn) = temp_db();
        let dir = tmp.path().join("school-photos");
        fs::create_dir(&dir).unwrap();
        let photo = import_photo(&conn, &dir, "../../Kampüs.PNG", " Bahçe ", PNG).unwrap();
        assert!(!photo.file_path.contains('/') && photo.file_path.ends_with(".png"));
        assert_eq!(photo.caption, "Bahçe");
        assert_eq!(read_photo(&conn, &dir, photo.id).unwrap(), PNG);
        assert!(import_photo(&conn, &dir, "x.gif", "", b"GIF89a").is_err());
        assert!(import_photo(&conn, &dir, "x.png", "", b"<svg/>").is_err());
        assert_eq!(update_photo_caption(&conn, photo.id, "Yeni").unwrap().caption, "Yeni");
        delete_photo(&conn, &dir, photo.id).unwrap();
        assert!(!dir.join(&photo.file_path).exists());
        assert!(list_photos(&conn).unwrap().is_empty());

        fs::write(tmp.path().join("secret"), "s").unwrap();
        std::os::unix::fs::symlink(tmp.path().join("secret"), dir.join("link.png")).unwrap();
        for name in ["../secret", "/etc/passwd", "link.png", ".."] {
            conn.execute("DELETE FROM school_photos", []).unwrap();
            conn.execute("INSERT INTO school_photos (id, file_path) VALUES (1, ?1)", [name]).unwrap();
            assert!(read_photo(&conn, &dir, 1).is_err(), "{name}");
        }
    }
}
