use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::Serialize;
use serde_json::json;

use crate::db::{self, err};

#[derive(Debug, Serialize)]
pub struct Notebook {
    pub id: i64,
    pub title: String,
    pub subject: Option<String>,
    pub color: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub page_count: i64,
}

#[derive(Debug, Serialize)]
pub struct NotebookPage {
    pub id: i64,
    pub notebook_id: i64,
    pub title: String,
    pub content_json: String,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

const NOTEBOOK_SELECT: &str = "SELECT id, title, subject, color, created_at, updated_at,
    (SELECT COUNT(*) FROM notebook_pages p WHERE p.notebook_id = notebooks.id) FROM notebooks";
const PAGE_SELECT: &str = "SELECT id, notebook_id, title, content_json, sort_order, created_at, updated_at
    FROM notebook_pages";

fn notebook_row(r: &Row) -> rusqlite::Result<Notebook> {
    Ok(Notebook {
        id: r.get(0)?,
        title: r.get(1)?,
        subject: r.get(2)?,
        color: r.get(3)?,
        created_at: r.get(4)?,
        updated_at: r.get(5)?,
        page_count: r.get(6)?,
    })
}

fn page_row(r: &Row) -> rusqlite::Result<NotebookPage> {
    Ok(NotebookPage {
        id: r.get(0)?,
        notebook_id: r.get(1)?,
        title: r.get(2)?,
        content_json: r.get(3)?,
        sort_order: r.get(4)?,
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
    })
}

fn get(conn: &Connection, id: i64) -> Result<Notebook, String> {
    conn.query_row(&format!("{NOTEBOOK_SELECT} WHERE id = ?1"), [id], notebook_row)
        .optional()
        .map_err(err)?
        .ok_or_else(|| "Defter bulunamadı".to_string())
}

fn get_page(conn: &Connection, id: i64) -> Result<NotebookPage, String> {
    conn.query_row(&format!("{PAGE_SELECT} WHERE id = ?1"), [id], page_row)
        .optional()
        .map_err(err)?
        .ok_or_else(|| "Sayfa bulunamadı".to_string())
}

fn clean_title(title: &str) -> Result<&str, String> {
    Some(title.trim())
        .filter(|t| !t.is_empty())
        .ok_or_else(|| "Başlık boş olamaz".to_string())
}

fn blank_to_none(s: &str) -> Option<&str> {
    Some(s.trim()).filter(|s| !s.is_empty())
}

pub fn list(conn: &Connection) -> Result<Vec<Notebook>, String> {
    let mut stmt = conn
        .prepare(&format!("{NOTEBOOK_SELECT} ORDER BY title, id"))
        .map_err(err)?;
    let rows = stmt.query_map([], notebook_row).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

pub fn create(conn: &Connection, title: &str, subject: &str, color: &str) -> Result<Notebook, String> {
    conn.execute(
        "INSERT INTO notebooks (title, subject, color) VALUES (?1, ?2, ?3)",
        params![clean_title(title)?, blank_to_none(subject), blank_to_none(color)],
    )
    .map_err(err)?;
    get(conn, conn.last_insert_rowid())
}

pub fn update(conn: &Connection, id: i64, title: &str, subject: &str, color: &str) -> Result<Notebook, String> {
    conn.execute(
        "UPDATE notebooks SET title = ?2, subject = ?3, color = ?4,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![id, clean_title(title)?, blank_to_none(subject), blank_to_none(color)],
    )
    .map_err(err)?;
    get(conn, id)
}

/// Sayfalar `ON DELETE CASCADE` ile silinir.
pub fn delete(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM notebooks WHERE id = ?1", [id])
        .map_err(err)?;
    Ok(())
}

pub fn list_pages(conn: &Connection, notebook_id: i64) -> Result<Vec<NotebookPage>, String> {
    let mut stmt = conn
        .prepare(&format!("{PAGE_SELECT} WHERE notebook_id = ?1 ORDER BY sort_order, id"))
        .map_err(err)?;
    let rows = stmt.query_map([notebook_id], page_row).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

pub fn create_page(conn: &Connection, notebook_id: i64, title: &str) -> Result<NotebookPage, String> {
    get(conn, notebook_id)?;
    conn.execute(
        "INSERT INTO notebook_pages (notebook_id, title, sort_order)
         VALUES (?1, ?2, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM notebook_pages WHERE notebook_id = ?1))",
        params![notebook_id, clean_title(title)?],
    )
    .map_err(err)?;
    get_page(conn, conn.last_insert_rowid())
}

pub fn update_page(conn: &Connection, id: i64, title: &str, content_json: &str) -> Result<NotebookPage, String> {
    let title = clean_title(title)?;
    if !serde_json::from_str::<serde_json::Value>(content_json).is_ok_and(|v| v.is_object()) {
        return Err("Sayfa içeriği geçerli JSON nesnesi olmalı".into());
    }
    let before = get_page(conn, id)?;
    if before.title == title && before.content_json == content_json {
        return Ok(before);
    }
    conn.execute(
        "UPDATE notebook_pages SET title = ?2, content_json = ?3,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        params![id, title, content_json],
    )
    .map_err(err)?;
    conn.execute(
        "UPDATE notebooks SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?1",
        [before.notebook_id],
    )
    .map_err(err)?;
    let notebook = get(conn, before.notebook_id)?;
    let payload = json!({"id": id, "title": title, "notebook_id": notebook.id, "notebook": notebook.title});
    db::log_coalesced_event(conn, "notebook_edited", id, &payload.to_string()).map_err(err)?;
    get_page(conn, id)
}

pub fn delete_page(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM notebook_pages WHERE id = ?1", [id])
        .map_err(err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{list_recent_study_events, tests::temp_db};

    #[test]
    fn notebook_and_page_lifecycle() {
        let (_tmp, conn) = temp_db();
        assert!(create(&conn, "  ", "", "").is_err());
        let nb = create(&conn, "Kalkülüs 1", "Mat", "#2563eb").unwrap();
        let nb = update(&conn, nb.id, "Kalkülüs I", "", "#16a34a").unwrap();
        assert_eq!((nb.title.as_str(), nb.subject.as_deref(), nb.page_count), ("Kalkülüs I", None, 0));

        let first = create_page(&conn, nb.id, "Limit").unwrap();
        let second = create_page(&conn, nb.id, "Türev").unwrap();
        assert!(second.sort_order > first.sort_order);
        assert_eq!(list(&conn).unwrap()[0].page_count, 2);
        assert!(create_page(&conn, 999, "x").is_err());

        let doc = r#"{"type":"doc","content":[]}"#;
        assert!(update_page(&conn, first.id, "Limit", "bozuk").is_err());
        assert_eq!(update_page(&conn, first.id, "Limitler", doc).unwrap().content_json, doc);
        update_page(&conn, first.id, "Limitler 2", doc).unwrap();
        let events = list_recent_study_events(&conn, 10).unwrap();
        assert_eq!(events.len(), 1, "art arda kayıtlar tek olayda toplanır");
        assert_eq!(events[0].event_type, "notebook_edited");
        assert!(events[0].payload_json.contains("Limitler 2"));

        delete_page(&conn, second.id).unwrap();
        assert_eq!(list_pages(&conn, nb.id).unwrap().len(), 1);
        delete(&conn, nb.id).unwrap();
        assert!(list(&conn).unwrap().is_empty());
        let left: i64 = conn
            .query_row("SELECT COUNT(*) FROM notebook_pages", [], |r| r.get(0))
            .unwrap();
        assert_eq!(left, 0);
    }
}
