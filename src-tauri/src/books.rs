use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::os::unix::fs::FileExt;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;
use serde_json::json;

use crate::db::{self, err};

#[derive(Debug, Serialize)]
pub struct Book {
    pub id: i64,
    pub title: String,
    pub subject: Option<String>,
    /// `pdfs/` içindeki dosya adı.
    pub file_path: String,
    pub total_pages: Option<i64>,
    pub last_page: i64,
    pub bookmarks_json: String,
    pub created_at: String,
    /// Kitabın yanında son açılan defter sayfası.
    pub notebook_page_id: Option<i64>,
}

const COLUMNS: &str =
    "id, title, subject, file_path, total_pages, last_page, bookmarks_json, created_at, notebook_page_id";

fn from_row(r: &Row) -> rusqlite::Result<Book> {
    Ok(Book {
        id: r.get(0)?,
        title: r.get(1)?,
        subject: r.get(2)?,
        file_path: r.get(3)?,
        total_pages: r.get(4)?,
        last_page: r.get(5)?,
        bookmarks_json: r.get(6)?,
        created_at: r.get(7)?,
        notebook_page_id: r.get(8)?,
    })
}

fn get(conn: &Connection, id: i64) -> Result<Book, String> {
    let sql = format!("SELECT {COLUMNS} FROM books WHERE id = ?1");
    conn.query_row(&sql, [id], from_row)
        .optional()
        .map_err(err)?
        .ok_or_else(|| "Kitap bulunamadı".to_string())
}

pub fn list(conn: &Connection, subject: Option<&str>) -> Result<Vec<Book>, String> {
    let sql = format!(
        "SELECT {COLUMNS} FROM books WHERE ?1 IS NULL OR subject = ?1 ORDER BY id DESC"
    );
    let mut stmt = conn.prepare(&sql).map_err(err)?;
    let rows = stmt.query_map([subject], from_row).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

fn clean_title(title: &str) -> Result<&str, String> {
    Some(title.trim())
        .filter(|t| !t.is_empty())
        .ok_or_else(|| "Başlık boş olamaz".to_string())
}

pub(crate) fn blank_to_none(s: &str) -> Option<&str> {
    Some(s.trim()).filter(|s| !s.is_empty())
}

/// Kullanıcı dosya adından yalnızca harf/rakam/`-`/`_` bırakır; dizin parçası kalamaz.
pub(crate) fn safe_stem(filename: &str) -> String {
    let name = filename.rsplit(['/', '\\']).next().unwrap_or_default();
    let stem = name
        .strip_suffix(".pdf")
        .or_else(|| name.strip_suffix(".PDF"))
        .unwrap_or(name);
    let clean: String = stem
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' { c } else { '_' })
        .take(40)
        .collect();
    if clean.is_empty() {
        "kitap".into()
    } else {
        clean
    }
}

/// Benzersiz adla yazar (`create_new`: var olanın üstüne asla yazmaz).
pub(crate) fn write_unique(dir: &Path, stem: &str, ext: &str, bytes: &[u8]) -> Result<String, String> {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or_default();
    for n in 0..1000 {
        let name = format!("{stem}-{millis}-{n}.{ext}");
        match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(dir.join(&name))
        {
            Ok(mut file) => {
                if let Err(e) = file.write_all(bytes).and_then(|_| file.sync_all()) {
                    let _ = fs::remove_file(dir.join(&name));
                    return Err(format!("Dosya yazılamadı: {e}"));
                }
                return Ok(name);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(format!("Dosya yazılamadı: {e}")),
        }
    }
    Err("Benzersiz dosya adı üretilemedi".into())
}

/// Path traversal koruması: yalın dosya adı olmalı ve (symlink çözülünce de) `dir` içinde kalmalı.
pub(crate) fn resolve(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let mut parts = Path::new(name).components();
    if !matches!((parts.next(), parts.next()), (Some(Component::Normal(_)), None)) {
        return Err("Geçersiz dosya yolu".into());
    }
    let file = dir
        .join(name)
        .canonicalize()
        .map_err(|e| format!("Dosya bulunamadı: {e}"))?;
    let root = dir.canonicalize().map_err(|e| e.to_string())?;
    if !file.starts_with(root) {
        return Err("Geçersiz dosya yolu".into());
    }
    Ok(file)
}

pub fn import(
    conn: &Connection,
    dir: &Path,
    title: &str,
    subject: &str,
    filename: &str,
    bytes: &[u8],
    total_pages: i64,
) -> Result<Book, String> {
    let title = clean_title(title)?;
    // PDF başlığı ilk 1024 bayt içinde olabilir.
    if !bytes[..bytes.len().min(1024)].windows(5).any(|w| w == b"%PDF-") {
        return Err("Dosya geçerli bir PDF değil".into());
    }
    let name = write_unique(dir, &safe_stem(filename), "pdf", bytes)?;
    let inserted = conn.execute(
        "INSERT INTO books (title, subject, file_path, total_pages) VALUES (?1, ?2, ?3, ?4)",
        params![
            title,
            blank_to_none(subject),
            name,
            Some(total_pages).filter(|n| *n > 0)
        ],
    );
    if let Err(e) = inserted {
        let _ = fs::remove_file(dir.join(&name));
        return Err(err(e));
    }
    get(conn, conn.last_insert_rowid())
}

/// Parça başına üst sınır; büyük aralığı arayüz böler (`pdf.ts`).
const MAX_RANGE: u64 = 8 * 1024 * 1024;

/// DB yalnız yol için gerekir; dosya kilit bırakıldıktan sonra okunur.
pub fn pdf_path(conn: &Connection, dir: &Path, id: i64) -> Result<PathBuf, String> {
    resolve(dir, &get(conn, id)?.file_path)
}

pub fn pdf_size(path: &Path) -> Result<u64, String> {
    fs::metadata(path).map(|m| m.len()).map_err(|e| format!("PDF okunamadı: {e}"))
}

/// `[begin, end)` baytları.
pub fn read_range(path: &Path, begin: u64, end: u64) -> Result<Vec<u8>, String> {
    if begin >= end || end - begin > MAX_RANGE || end > pdf_size(path)? {
        return Err("Geçersiz dosya aralığı".into());
    }
    let mut bytes = vec![0; (end - begin) as usize];
    File::open(path)
        .and_then(|f| f.read_exact_at(&mut bytes, begin))
        .map_err(|e| format!("PDF okunamadı: {e}"))?;
    Ok(bytes)
}

pub fn update_meta(conn: &Connection, id: i64, title: &str, subject: &str) -> Result<Book, String> {
    conn.execute(
        "UPDATE books SET title = ?2, subject = ?3 WHERE id = ?1",
        params![id, clean_title(title)?, blank_to_none(subject)],
    )
    .map_err(err)?;
    get(conn, id)
}

pub fn update_progress(
    conn: &Connection,
    id: i64,
    last_page: i64,
    total_pages: Option<i64>,
) -> Result<Book, String> {
    let before = get(conn, id)?;
    let total = total_pages.filter(|n| *n > 0).or(before.total_pages);
    let page = last_page.clamp(1, total.unwrap_or(i64::MAX).max(1));
    conn.execute(
        "UPDATE books SET last_page = ?2, total_pages = ?3 WHERE id = ?1",
        params![id, page, total],
    )
    .map_err(err)?;
    if page != before.last_page {
        let payload = json!({"id": id, "title": before.title, "last_page": page, "total_pages": total});
        db::log_coalesced_event(conn, "book_read_progress", id, &payload.to_string()).map_err(err)?;
    }
    get(conn, id)
}

pub fn update_bookmarks(conn: &Connection, id: i64, bookmarks_json: &str) -> Result<Book, String> {
    match serde_json::from_str::<serde_json::Value>(bookmarks_json) {
        Ok(v) if v.is_array() => {}
        _ => return Err("Yer imleri geçerli bir JSON dizisi olmalı".into()),
    }
    conn.execute(
        "UPDATE books SET bookmarks_json = ?2 WHERE id = ?1",
        params![id, bookmarks_json],
    )
    .map_err(err)?;
    get(conn, id)
}

pub fn delete(conn: &Connection, dir: &Path, id: i64) -> Result<(), String> {
    let book = get(conn, id)?;
    conn.execute("DELETE FROM books WHERE id = ?1", [id])
        .map_err(err)?;
    // Dosya zaten yoksa (ya da yol güvensizse) kayıt silinmiş olması yeterli.
    if let Ok(file) = resolve(dir, &book.file_path) {
        fs::remove_file(file).map_err(|e| format!("PDF silinemedi: {e}"))?;
    }
    Ok(())
}

pub fn set_notebook_page(conn: &Connection, book_id: i64, page_id: Option<i64>) -> Result<(), String> {
    get(conn, book_id)?;
    if let Some(page_id) = page_id {
        conn.query_row("SELECT 1 FROM notebook_pages WHERE id = ?1", [page_id], |_| Ok(()))
            .optional()
            .map_err(err)?
            .ok_or_else(|| "Sayfa bulunamadı".to_string())?;
    }
    conn.execute("UPDATE books SET notebook_page_id = ?2 WHERE id = ?1", params![book_id, page_id])
        .map(drop)
        .map_err(err)
}

/// PDF üstündeki vurgu/not; asıl dosya değişmez.
#[derive(Debug, Serialize)]
pub struct BookAnnotation {
    pub id: i64,
    pub book_id: i64,
    pub page: i64,
    /// `highlight` | `note`
    pub kind: String,
    pub color: String,
    /// `[[x,y,w,h], …]`, sayfaya oranlı (0–1).
    pub rects_json: String,
    pub text: String,
    pub created_at: String,
    pub updated_at: String,
}

const ANNOTATION_SELECT: &str =
    "SELECT id, book_id, page, kind, color, rects_json, text, created_at, updated_at FROM book_annotations";

fn annotation_row(r: &Row) -> rusqlite::Result<BookAnnotation> {
    Ok(BookAnnotation {
        id: r.get(0)?,
        book_id: r.get(1)?,
        page: r.get(2)?,
        kind: r.get(3)?,
        color: r.get(4)?,
        rects_json: r.get(5)?,
        text: r.get(6)?,
        created_at: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

fn get_annotation(conn: &Connection, id: i64) -> Result<BookAnnotation, String> {
    conn.query_row(&format!("{ANNOTATION_SELECT} WHERE id = ?1"), [id], annotation_row)
        .optional()
        .map_err(err)?
        .ok_or_else(|| "Not bulunamadı".to_string())
}

fn check_annotation(color: &str, rects_json: &str, text: &str) -> Result<(), String> {
    if !color.strip_prefix('#').is_some_and(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit())) {
        return Err("Geçersiz renk".into());
    }
    let valid = serde_json::from_str::<Vec<[f64; 4]>>(rects_json).is_ok_and(|rects| {
        (1..=500).contains(&rects.len())
            && rects.iter().all(|r| r.iter().all(|v| (0.0..=1.0).contains(v)) && r[2] > 0.0 && r[3] > 0.0)
    });
    if !valid {
        return Err("Geçersiz vurgu alanı".into());
    }
    if text.chars().count() > 20_000 {
        return Err("Not metni çok uzun".into());
    }
    Ok(())
}

pub fn list_annotations(conn: &Connection, book_id: i64) -> Result<Vec<BookAnnotation>, String> {
    let sql = format!("{ANNOTATION_SELECT} WHERE book_id = ?1 ORDER BY page, id");
    let mut stmt = conn.prepare(&sql).map_err(err)?;
    let rows = stmt.query_map([book_id], annotation_row).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

pub fn create_annotation(
    conn: &Connection,
    book_id: i64,
    page: i64,
    kind: &str,
    color: &str,
    rects_json: &str,
    text: &str,
) -> Result<BookAnnotation, String> {
    get(conn, book_id)?;
    if page < 1 {
        return Err("Geçersiz sayfa numarası".into());
    }
    if !matches!(kind, "highlight" | "note") {
        return Err("Geçersiz not türü".into());
    }
    check_annotation(color, rects_json, text)?;
    conn.execute(
        "INSERT INTO book_annotations (book_id, page, kind, color, rects_json, text) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![book_id, page, kind, color, rects_json, text],
    )
    .map_err(err)?;
    get_annotation(conn, conn.last_insert_rowid())
}

pub fn update_annotation(
    conn: &Connection,
    id: i64,
    color: &str,
    rects_json: &str,
    text: &str,
) -> Result<BookAnnotation, String> {
    check_annotation(color, rects_json, text)?;
    conn.execute(
        "UPDATE book_annotations SET color = ?2, rects_json = ?3, text = ?4,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![id, color, rects_json, text],
    )
    .map_err(err)?;
    get_annotation(conn, id)
}

pub fn delete_annotation(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM book_annotations WHERE id = ?1", [id])
        .map(drop)
        .map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{list_recent_study_events, tests::temp_db};

    fn read(conn: &Connection, dir: &Path, id: i64) -> Result<Vec<u8>, String> {
        let path = pdf_path(conn, dir, id)?;
        read_range(&path, 0, pdf_size(&path)?)
    }

    const PDF: &[u8] = b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\nbody\n%%EOF";

    #[test]
    fn book_lifecycle() {
        let (tmp, conn) = temp_db();
        let dir = tmp.path().join("pdfs");
        fs::create_dir(&dir).unwrap();
        let original = tmp.path().join("orijinal.pdf");
        fs::write(&original, PDF).unwrap();

        let bytes = fs::read(&original).unwrap();
        let book = import(&conn, &dir, " Analiz ", "Mat", "../../Ders Kitabı.pdf", &bytes, 10).unwrap();
        fs::remove_file(&original).unwrap();
        assert_eq!(book.title, "Analiz");
        assert!(!book.file_path.contains('/'));
        assert!(dir.join(&book.file_path).is_file());
        assert_eq!(read(&conn, &dir, book.id).unwrap(), PDF);

        let twin = import(&conn, &dir, "Analiz 2", "", "../../Ders Kitabı.pdf", PDF, 0).unwrap();
        assert_ne!(twin.file_path, book.file_path);
        assert_eq!((twin.subject.as_deref(), twin.total_pages), (None, None));
        assert_eq!(list(&conn, None).unwrap().len(), 2);
        assert_eq!(list(&conn, Some("Mat")).unwrap().len(), 1);

        assert_eq!(update_progress(&conn, book.id, 4, None).unwrap().last_page, 4);
        assert_eq!(update_progress(&conn, book.id, 99, None).unwrap().last_page, 10);
        let events = list_recent_study_events(&conn, 10).unwrap();
        assert_eq!(events.len(), 1, "art arda ilerleme tek olayda toplanır");
        assert_eq!(events[0].event_type, "book_read_progress");
        assert!(events[0].payload_json.contains("\"last_page\":10"));

        let marks = r#"[{"page":3,"label":"limit"}]"#;
        assert_eq!(update_bookmarks(&conn, book.id, marks).unwrap().bookmarks_json, marks);
        assert!(update_bookmarks(&conn, book.id, "{}").is_err());
        assert!(update_bookmarks(&conn, book.id, "bozuk").is_err());
        assert_eq!(update_meta(&conn, book.id, "Yeni", "Fizik").unwrap().subject.as_deref(), Some("Fizik"));

        delete(&conn, &dir, book.id).unwrap();
        assert!(!dir.join(&book.file_path).exists());
        assert!(read(&conn, &dir, book.id).is_err());
        assert_eq!(list(&conn, None).unwrap().len(), 1);
    }

    #[test]
    fn range_bounds() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("x.pdf");
        fs::write(&path, PDF).unwrap();
        let len = PDF.len() as u64;
        assert_eq!(pdf_size(&path).unwrap(), len);
        assert_eq!(read_range(&path, 1, 4).unwrap(), b"PDF");
        assert_eq!(read_range(&path, len - 1, len).unwrap(), b"F");
        for (begin, end) in [(0, 0), (4, 1), (0, len + 1), (len, len + 1), (0, u64::MAX)] {
            assert!(read_range(&path, begin, end).is_err(), "{begin}..{end}");
        }
        File::create(&path).unwrap().set_len(MAX_RANGE + 1).unwrap();
        assert!(read_range(&path, 0, MAX_RANGE + 1).is_err());
        assert_eq!(read_range(&path, 1, MAX_RANGE + 1).unwrap().len() as u64, MAX_RANGE);
        fs::remove_file(&path).unwrap();
        assert!(read_range(&path, 0, 1).is_err());
    }

    #[test]
    fn annotations_crud_validation_and_cleanup() {
        let (tmp, conn) = temp_db();
        let dir = tmp.path().join("pdfs");
        fs::create_dir(&dir).unwrap();
        let book = import(&conn, &dir, "x", "", "x.pdf", PDF, 5).unwrap();
        let rects = "[[0,0,1,1],[0.1,0.2,0.3,0.05]]";
        let add = |page, kind, color, rects: &str, text: &str| {
            create_annotation(&conn, book.id, page, kind, color, rects, text)
        };
        let late = add(3, "note", "#00AAff", rects, "مرحبا").unwrap();
        let early = add(1, "highlight", "#ffee00", rects, "").unwrap();
        let ids = || list_annotations(&conn, book.id).unwrap().iter().map(|a| a.id).collect::<Vec<_>>();
        assert_eq!(ids(), [early.id, late.id]);

        let many = format!("[{}]", ["[0,0,1,1]"; 501].join(","));
        for bad in ["[]", "{}", "[[0,0,1]]", "[[0,0,0,1]]", "[[0,0,1,0]]", "[[-0.1,0,1,1]]", "[[0,0,1.1,1]]", "[[1e999,0,1,1]]", &many] {
            assert!(add(1, "highlight", "#ffee00", bad, "").is_err(), "{bad}");
        }
        for color in ["ffee00", "#ffee0", "#ffee000", "#gggggg", "red"] {
            assert!(add(1, "highlight", color, rects, "").is_err(), "{color}");
        }
        assert!(add(0, "note", "#ffee00", rects, "").is_err());
        assert!(add(1, "draw", "#ffee00", rects, "").is_err());
        assert!(add(1, "note", "#ffee00", rects, &"ş".repeat(20_001)).is_err());
        assert!(create_annotation(&conn, 99, 1, "note", "#ffee00", rects, "").is_err());

        let edited = update_annotation(&conn, late.id, "#112233", "[[0,0,0.5,0.5]]", &"ş".repeat(20_000)).unwrap();
        assert_eq!((edited.color.as_str(), edited.page, edited.text.chars().count()), ("#112233", 3, 20_000));
        assert!(update_annotation(&conn, late.id, "#112233", "[]", "").is_err());
        assert!(update_annotation(&conn, 99, "#112233", rects, "").is_err());
        delete_annotation(&conn, early.id).unwrap();
        assert_eq!(ids(), [late.id]);

        conn.execute_batch(
            "INSERT INTO notebooks (id, title) VALUES (1, 'd');
             INSERT INTO notebook_pages (id, notebook_id, title) VALUES (5, 1, 's');",
        )
        .unwrap();
        assert!(set_notebook_page(&conn, book.id, Some(99)).is_err());
        assert!(set_notebook_page(&conn, 99, None).is_err());
        set_notebook_page(&conn, book.id, Some(5)).unwrap();
        assert_eq!(get(&conn, book.id).unwrap().notebook_page_id, Some(5));
        // Defter silinince sayfası da gider, kitap bağı boşalır.
        conn.execute("DELETE FROM notebooks WHERE id = 1", []).unwrap();
        assert_eq!(get(&conn, book.id).unwrap().notebook_page_id, None);

        delete(&conn, &dir, book.id).unwrap();
        assert!(ids().is_empty());
    }

    #[test]
    fn rejects_non_pdf_and_path_traversal() {
        let (tmp, conn) = temp_db();
        let dir = tmp.path().join("pdfs");
        fs::create_dir(&dir).unwrap();
        assert!(import(&conn, &dir, "x", "", "x.pdf", b"merhaba", 1).is_err());
        fs::write(tmp.path().join("secret"), "s").unwrap();
        std::os::unix::fs::symlink(tmp.path().join("secret"), dir.join("link.pdf")).unwrap();
        for name in ["../secret", "/etc/passwd", "link.pdf", ".."] {
            conn.execute("DELETE FROM books", []).unwrap();
            conn.execute("INSERT INTO books (id, title, file_path) VALUES (1, 't', ?1)", [name])
                .unwrap();
            assert!(read(&conn, &dir, 1).is_err(), "{name}");
        }
    }
}
