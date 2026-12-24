//! Takvim etkinlikleri. Tarihler yerel saatte metin: `YYYY-MM-DD` (tüm gün) veya `YYYY-MM-DDTHH:MM`.

use rusqlite::{params, Connection, Row};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::db::{self, err, is_date};

pub const EVENT_TYPES: [&str; 4] = ["exam", "homework", "exam_registration", "study_plan"];

#[derive(Debug, Clone, Deserialize)]
pub struct EventInput {
    pub title: String,
    #[serde(rename = "type")]
    pub event_type: String,
    pub subject: Option<String>,
    pub start_at: String,
    pub end_at: Option<String>,
    pub color: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CalendarEvent {
    pub id: i64,
    pub title: String,
    #[serde(rename = "type")]
    pub event_type: String,
    pub subject: Option<String>,
    pub start_at: String,
    pub end_at: Option<String>,
    pub color: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

const COLUMNS: &str =
    "id, title, type, subject, start_at, end_at, color, notes, created_at, updated_at";

fn from_row(r: &Row) -> rusqlite::Result<CalendarEvent> {
    Ok(CalendarEvent {
        id: r.get(0)?,
        title: r.get(1)?,
        event_type: r.get(2)?,
        subject: r.get(3)?,
        start_at: r.get(4)?,
        end_at: r.get(5)?,
        color: r.get(6)?,
        notes: r.get(7)?,
        created_at: r.get(8)?,
        updated_at: r.get(9)?,
    })
}

fn get(conn: &Connection, id: i64) -> Result<CalendarEvent, String> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM calendar_events WHERE id = ?1"),
        [id],
        from_row,
    )
    .map_err(err)
}

/// Boş metinleri NULL yapar, zorunlu alanları doğrular.
fn clean(mut input: EventInput) -> Result<EventInput, String> {
    let blank = |v: Option<String>| v.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    input.title = input.title.trim().to_string();
    input.subject = blank(input.subject);
    input.end_at = blank(input.end_at);
    input.color = blank(input.color);
    input.notes = blank(input.notes);
    if input.title.is_empty() {
        return Err("Başlık boş olamaz".into());
    }
    if !EVENT_TYPES.contains(&input.event_type.as_str()) {
        return Err(format!("Geçersiz etkinlik tipi: {}", input.event_type));
    }
    let valid = |s: &str| s.get(..10).is_some_and(is_date);
    if !valid(&input.start_at) || input.end_at.as_deref().is_some_and(|e| !valid(e)) {
        return Err("Geçersiz tarih".into());
    }
    if input.end_at.as_ref().is_some_and(|e| *e < input.start_at) {
        return Err("Bitiş, başlangıçtan önce olamaz".into());
    }
    Ok(input)
}

/// `from`/`to` gün bazında ve dahildir; aralıkla kesişen çok günlü etkinlikler de döner.
pub fn list(
    conn: &Connection,
    from: Option<&str>,
    to: Option<&str>,
    event_type: Option<&str>,
) -> Result<Vec<CalendarEvent>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {COLUMNS} FROM calendar_events
             WHERE (?1 IS NULL OR substr(COALESCE(end_at, start_at), 1, 10) >= ?1)
               AND (?2 IS NULL OR substr(start_at, 1, 10) <= ?2)
               AND (?3 IS NULL OR type = ?3)
             ORDER BY start_at, id"
        ))
        .map_err(err)?;
    let rows = stmt
        .query_map(params![from, to, event_type], from_row)
        .map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

pub fn create(conn: &Connection, input: EventInput) -> Result<CalendarEvent, String> {
    let e = clean(input)?;
    let tx = conn.unchecked_transaction().map_err(err)?;
    tx.execute(
        "INSERT INTO calendar_events (title, type, subject, start_at, end_at, color, notes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![e.title, e.event_type, e.subject, e.start_at, e.end_at, e.color, e.notes],
    )
    .map_err(err)?;
    let id = tx.last_insert_rowid();
    let payload = json!({ "id": id, "title": e.title, "type": e.event_type, "start_at": e.start_at });
    db::log_study_event(&tx, "calendar_event_added", &payload.to_string()).map_err(err)?;
    let created = get(&tx, id)?;
    tx.commit().map_err(err)?;
    Ok(created)
}

pub fn update(conn: &Connection, id: i64, input: EventInput) -> Result<CalendarEvent, String> {
    let e = clean(input)?;
    conn.execute(
        "UPDATE calendar_events SET title = ?1, type = ?2, subject = ?3, start_at = ?4,
             end_at = ?5, color = ?6, notes = ?7,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?8",
        params![e.title, e.event_type, e.subject, e.start_at, e.end_at, e.color, e.notes, id],
    )
    .map_err(err)?;
    get(conn, id)
}

pub fn delete(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM calendar_events WHERE id = ?1", [id])
        .map_err(err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(title: &str, event_type: &str, start: &str, end: Option<&str>) -> EventInput {
        EventInput {
            title: title.into(),
            event_type: event_type.into(),
            subject: Some("  ".into()),
            start_at: start.into(),
            end_at: end.map(Into::into),
            color: None,
            notes: None,
        }
    }

    #[test]
    fn crud_filters_and_added_event() {
        let (_tmp, conn) = db::tests::temp_db();
        let exam = create(&conn, input("Fizik", "exam", "2026-03-10T09:00", None)).unwrap();
        create(&conn, input("Plan", "study_plan", "2026-02-27", Some("2026-03-02"))).unwrap();
        create(&conn, input("Ödev", "homework", "2026-04-01", None)).unwrap();
        assert_eq!(exam.subject, None);

        let march = list(&conn, Some("2026-03-01"), Some("2026-03-10"), None).unwrap();
        let titles: Vec<&str> = march.iter().map(|e| e.title.as_str()).collect();
        assert_eq!(titles, ["Plan", "Fizik"]);
        assert_eq!(list(&conn, None, None, Some("homework")).unwrap().len(), 1);
        assert_eq!(list(&conn, None, None, None).unwrap().len(), 3);

        let events = db::list_recent_study_events(&conn, 10).unwrap();
        assert_eq!(events.len(), 3);
        assert!(events.iter().all(|e| e.event_type == "calendar_event_added"));

        let updated = update(&conn, exam.id, input("Fizik II", "exam", "2026-03-11", None)).unwrap();
        assert_eq!(updated.title, "Fizik II");
        delete(&conn, exam.id).unwrap();
        assert_eq!(list(&conn, None, None, None).unwrap().len(), 2);
        assert!(update(&conn, exam.id, input("x", "exam", "2026-03-11", None)).is_err());
    }

    #[test]
    fn rejects_invalid_input() {
        let (_tmp, conn) = db::tests::temp_db();
        for bad in [
            input(" ", "exam", "2026-03-10", None),
            input("x", "party", "2026-03-10", None),
            input("x", "exam", "yarın", None),
            input("x", "exam", "2026-03-10", Some("2026-03-09")),
        ] {
            assert!(create(&conn, bad).is_err());
        }
        assert!(db::list_recent_study_events(&conn, 10).unwrap().is_empty());
    }
}
