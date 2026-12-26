//! Takvim etkinlikleri. Tarihler yerel saatte metin: `YYYY-MM-DD` (tüm gün) veya `YYYY-MM-DDTHH:MM`.

use rusqlite::{params, Connection, Row};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::db::{self, err, is_date};
use crate::tasks;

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

fn default_priority(event_type: &str) -> i64 {
    if event_type == "study_plan" {
        2
    } else {
        1
    }
}

/// Etkinliğin kapladığı günler (en çok 60).
fn days(conn: &Connection, e: &CalendarEvent) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(
            "WITH RECURSIVE d(day, n) AS (
                 SELECT substr(?1,1,10), 1
                 UNION ALL SELECT date(day,'+1 day'), n + 1 FROM d WHERE day < substr(?2,1,10) AND n < 60
             ) SELECT day FROM d WHERE day IS NOT NULL",
        )
        .map_err(err)?;
    let end = e.end_at.as_ref().unwrap_or(&e.start_at);
    let rows = stmt.query_map(params![e.start_at, end], |r| r.get(0)).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

/// Düzenlemeyi tamamlanmamış bağlı görevlere yansıtır; tamamlananlara dokunmaz.
fn sync_tasks(conn: &Connection, old: &CalendarEvent, new: &CalendarEvent) -> Result<(), String> {
    let exec = |sql: &str, args: &[&dyn rusqlite::ToSql]| conn.execute(sql, args).map(drop).map_err(err);
    if old.title != new.title {
        exec("UPDATE daily_tasks SET title = ?1 WHERE event_id = ?2 AND completed = 0", &[&new.title, &new.id])?;
    }
    // Kullanıcının elle değiştirdiği öncelik korunur.
    let (was, now) = (default_priority(&old.event_type), default_priority(&new.event_type));
    if was != now {
        exec(
            "UPDATE daily_tasks SET priority = ?1 WHERE event_id = ?2 AND completed = 0 AND priority = ?3",
            &[&now, &new.id, &was],
        )?;
    }
    let (old_days, new_days) = (days(conn, old)?, days(conn, new)?);
    // Gün aynıysa görev eklenmez: kullanıcının sildiği görev geri gelmesin.
    if old_days == new_days {
        return Ok(());
    }
    // (id, gün, tamamlandı, ilerleme/not var)
    let mut stmt = conn
        .prepare(
            "SELECT id, task_date, completed, progress_pct > 0 OR progress_note <> ''
             FROM daily_tasks WHERE event_id = ?1 ORDER BY task_date, id",
        )
        .map_err(err)?;
    let linked: Vec<(i64, String, bool, bool)> = stmt
        .query_map([new.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .map_err(err)?
        .collect::<rusqlite::Result<_>>()
        .map_err(err)?;
    let in_range = |day: &String| new_days.contains(day);
    let missing: Vec<&String> = new_days
        .iter()
        .filter(|d| !old_days.contains(d) && !linked.iter().any(|t| (t.2 || in_range(&t.1)) && t.1 == **d))
        .collect();
    let mut orphans: Vec<_> = linked.iter().filter(|t| !t.2 && !in_range(&t.1)).collect();
    if orphans.len() > missing.len() {
        orphans.sort_by_key(|t| !t.3); // yer yetmiyorsa üzerinde çalışılanlar önce
    }
    let mut spare: Vec<_> = linked.iter().filter(|t| !t.2 && !t.3 && in_range(&t.1)).collect();
    let mut missing = missing.into_iter();
    for task in orphans {
        let mut target = missing.next();
        if target.is_none() && task.3 {
            // İlerlemeli görev, aralıktaki el değmemiş bir görevin yerini alır.
            if let Some(empty) = spare.pop() {
                exec("DELETE FROM daily_tasks WHERE id = ?1", &[&empty.0])?;
                target = Some(&empty.1);
            }
        }
        match target {
            Some(day) => {
                let order = tasks::next_sort_order(conn, day)?;
                exec("UPDATE daily_tasks SET task_date = ?1, sort_order = ?2 WHERE id = ?3", &[day, &order, &task.0])?;
            }
            // Yer yok: ilerleme/not kaybolmasın, elle eklenmiş görev gibi kalsın.
            None if task.3 => exec("UPDATE daily_tasks SET event_id = NULL WHERE id = ?1", &[&task.0])?,
            None => exec("DELETE FROM daily_tasks WHERE id = ?1", &[&task.0])?,
        }
    }
    for day in missing {
        tasks::insert(conn, day, &new.title, default_priority(&new.event_type), Some(new.id))?;
    }
    Ok(())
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
    for day in days(&tx, &created)? {
        tasks::insert(&tx, &day, &created.title, default_priority(&created.event_type), Some(id))?;
    }
    tx.commit().map_err(err)?;
    Ok(created)
}

pub fn update(conn: &Connection, id: i64, input: EventInput) -> Result<CalendarEvent, String> {
    let e = clean(input)?;
    let tx = conn.unchecked_transaction().map_err(err)?;
    let old = get(&tx, id)?;
    tx.execute(
        "UPDATE calendar_events SET title = ?1, type = ?2, subject = ?3, start_at = ?4,
             end_at = ?5, color = ?6, notes = ?7,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = ?8",
        params![e.title, e.event_type, e.subject, e.start_at, e.end_at, e.color, e.notes, id],
    )
    .map_err(err)?;
    let updated = get(&tx, id)?;
    sync_tasks(&tx, &old, &updated)?;
    tx.commit().map_err(err)?;
    Ok(updated)
}

pub fn delete(conn: &Connection, id: i64) -> Result<(), String> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    // Tamamlananlar geçmişte kalır (`event_id` NULL olur).
    tx.execute("DELETE FROM daily_tasks WHERE event_id = ?1 AND completed = 0", [id]).map_err(err)?;
    tx.execute("DELETE FROM calendar_events WHERE id = ?1", [id]).map_err(err)?;
    tx.commit().map_err(err)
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

    /// (gün, başlık, ilerleme, tamamlandı)
    fn linked(conn: &Connection) -> Vec<(String, String, i64, bool)> {
        let mut stmt = conn
            .prepare("SELECT task_date, title, progress_pct, completed FROM daily_tasks ORDER BY task_date, id")
            .unwrap();
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).unwrap();
        rows.collect::<rusqlite::Result<_>>().unwrap()
    }

    fn dates(conn: &Connection) -> Vec<String> {
        linked(conn).into_iter().map(|t| t.0[5..].to_string()).collect()
    }

    fn task_id(conn: &Connection, day: &str) -> i64 {
        tasks::list(conn, day).unwrap()[0].id
    }

    #[test]
    fn create_makes_linked_tasks_for_every_type_and_day() {
        let (_tmp, conn) = db::tests::temp_db();
        for (i, kind) in EVENT_TYPES.into_iter().enumerate() {
            create(&conn, input(kind, kind, &format!("2026-03-1{i}T09:30"), None)).unwrap();
            let task = &tasks::list(&conn, &format!("2026-03-1{i}")).unwrap()[0];
            assert_eq!(task.event_type.as_deref(), Some(kind));
            assert_eq!(task.event_time.as_deref(), Some("09:30"));
            assert_eq!(task.priority, if kind == "study_plan" { 2 } else { 1 });
        }
        let mut long = input("uzun", "study_plan", "2026-05-01T08:00", Some("2026-09-01"));
        long.subject = Some("Fizik".into());
        let long = create(&conn, long).unwrap();
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM daily_tasks WHERE event_id = ?1", [long.id], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 60);
        let second = &tasks::list(&conn, "2026-05-02").unwrap()[0];
        assert_eq!((second.event_id, &second.event_time), (Some(long.id), &None));
        assert_eq!(second.event_subject.as_deref(), Some("Fizik"));
        let manual = tasks::create(&conn, "2026-05-02", "elle", 1).unwrap();
        assert!(manual.event_id.is_none() && manual.event_type.is_none());
    }

    #[test]
    fn edit_moves_tasks_and_keeps_progress() {
        let (_tmp, conn) = db::tests::temp_db();
        let e = create(&conn, input("A", "study_plan", "2026-03-01", Some("2026-03-03"))).unwrap();
        let id = e.id;
        tasks::toggle_complete(&conn, task_id(&conn, "2026-03-01"), true).unwrap();
        let worked = task_id(&conn, "2026-03-02");
        tasks::update_progress(&conn, worked, 40, "not").unwrap();

        // Yalnız başlık: tamamlanan aynı kalır.
        update(&conn, id, input("B", "study_plan", "2026-03-01", Some("2026-03-03"))).unwrap();
        let titles: Vec<String> = linked(&conn).into_iter().map(|t| t.1).collect();
        assert_eq!(titles, ["A", "B", "B"]);

        // Kaydırma: aynı görev taşınır, tamamlanan yerinde.
        update(&conn, id, input("B", "study_plan", "2026-03-10", Some("2026-03-11"))).unwrap();
        assert_eq!(dates(&conn), ["03-01", "03-10", "03-11"]);
        let moved = &tasks::list(&conn, "2026-03-10").unwrap()[0];
        assert_eq!((moved.id, moved.progress_pct, moved.progress_note.as_str()), (worked, 40, "not"));

        // Daraltma: ilerlemeli görev boş olanın yerine geçer.
        update(&conn, id, input("B", "study_plan", "2026-03-11", None)).unwrap();
        assert_eq!(dates(&conn), ["03-01", "03-11"]);
        assert_eq!(task_id(&conn, "2026-03-11"), worked);

        // Tamamlanan güne ikinci görev üretilmez.
        update(&conn, id, input("B", "study_plan", "2026-03-01", Some("2026-03-02"))).unwrap();
        assert_eq!(dates(&conn), ["03-01", "03-02"]);
        assert_eq!(task_id(&conn, "2026-03-02"), worked);

        // Gidecek yer yoksa ilerlemeli görev bağsız kalır.
        update(&conn, id, input("B", "study_plan", "2026-03-01", None)).unwrap();
        let loose = &tasks::list(&conn, "2026-03-02").unwrap()[0];
        assert_eq!((loose.id, loose.event_id), (worked, None));
    }

    #[test]
    fn deleted_task_stays_deleted_until_day_changes() {
        let (_tmp, conn) = db::tests::temp_db();
        let e = create(&conn, input("S", "exam", "2026-03-05T09:00", None)).unwrap();
        tasks::delete(&conn, task_id(&conn, "2026-03-05")).unwrap();
        let mut same = input("S", "exam", "2026-03-05T11:00", None);
        same.notes = Some("yeni not".into());
        same.color = Some("#f00".into());
        update(&conn, e.id, same).unwrap();
        assert!(linked(&conn).is_empty());
        update(&conn, e.id, input("S", "exam", "2026-03-06", None)).unwrap();
        assert_eq!(dates(&conn), ["03-06"]);

        // Aralık uzayınca silinen gün geri gelmez.
        let p = create(&conn, input("P", "study_plan", "2026-04-01", Some("2026-04-02"))).unwrap();
        tasks::delete(&conn, task_id(&conn, "2026-04-01")).unwrap();
        update(&conn, p.id, input("P", "study_plan", "2026-04-01", Some("2026-04-03"))).unwrap();
        assert_eq!(dates(&conn), ["03-06", "04-02", "04-03"]);
    }

    #[test]
    fn delete_keeps_only_completed_tasks() {
        let (_tmp, conn) = db::tests::temp_db();
        let e = create(&conn, input("P", "study_plan", "2026-03-01", Some("2026-03-03"))).unwrap();
        let done = task_id(&conn, "2026-03-01");
        tasks::toggle_complete(&conn, done, true).unwrap();
        delete(&conn, e.id).unwrap();
        assert_eq!(dates(&conn), ["03-01"]);
        let kept = &tasks::list(&conn, "2026-03-01").unwrap()[0];
        assert_eq!((kept.id, kept.event_id, &kept.event_type), (done, None, &None));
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
