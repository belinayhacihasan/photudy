//! Günlük görevler. `completed_at` UTC ISO damgasıdır; arayüz yerel saate çevirir.

use rusqlite::{params, Connection, Row};
use serde::Serialize;
use serde_json::json;

use crate::db::{self, err, is_date};

#[derive(Debug, Serialize)]
pub struct DailyTask {
    pub id: i64,
    pub task_date: String,
    pub title: String,
    pub priority: i64,
    pub sort_order: i64,
    pub progress_pct: i64,
    pub progress_note: String,
    pub completed: bool,
    pub completed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// Takvimden gelen görevlerde dolu; saat yalnız etkinliğin başlangıç gününde.
    pub event_id: Option<i64>,
    pub event_type: Option<String>,
    pub event_time: Option<String>,
    pub event_subject: Option<String>,
}

/// Görevler + bağlı etkinlik alanları; `WHERE`/`ORDER BY` sütun adları yalın kalır.
const SOURCE: &str = "(SELECT t.*, e.type AS event_type, e.subject AS event_subject, \
    CASE WHEN t.task_date = substr(e.start_at,1,10) AND length(e.start_at) >= 16 \
         THEN substr(e.start_at,12,5) END AS event_time \
    FROM daily_tasks t LEFT JOIN calendar_events e ON e.id = t.event_id)";
const COLUMNS: &str = "id, task_date, title, priority, sort_order, progress_pct, progress_note, \
                       completed, completed_at, created_at, updated_at, \
                       event_id, event_type, event_time, event_subject";
const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

fn from_row(r: &Row) -> rusqlite::Result<DailyTask> {
    Ok(DailyTask {
        id: r.get(0)?,
        task_date: r.get(1)?,
        title: r.get(2)?,
        priority: r.get(3)?,
        sort_order: r.get(4)?,
        progress_pct: r.get(5)?,
        progress_note: r.get(6)?,
        completed: r.get(7)?,
        completed_at: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
        event_id: r.get(11)?,
        event_type: r.get(12)?,
        event_time: r.get(13)?,
        event_subject: r.get(14)?,
    })
}

fn get(conn: &Connection, id: i64) -> Result<DailyTask, String> {
    conn.query_row(
        &format!("SELECT {COLUMNS} FROM {SOURCE} WHERE id = ?1"),
        [id],
        from_row,
    )
    .map_err(err)
}

fn query(conn: &Connection, tail: &str, args: &[&str]) -> Result<Vec<DailyTask>, String> {
    let mut stmt = conn
        .prepare(&format!("SELECT {COLUMNS} FROM {SOURCE} {tail}"))
        .map_err(err)?;
    let rows = stmt
        .query_map(rusqlite::params_from_iter(args), from_row)
        .map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

fn check(date: &str, title: &str, priority: i64) -> Result<(), String> {
    if !is_date(date) {
        return Err("Geçersiz tarih".into());
    }
    if title.is_empty() {
        return Err("Başlık boş olamaz".into());
    }
    if !(1..=3).contains(&priority) {
        return Err("Öncelik 1-3 olmalı".into());
    }
    Ok(())
}

pub(crate) fn next_sort_order(conn: &Connection, date: &str) -> Result<i64, String> {
    conn.query_row(
        "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM daily_tasks WHERE task_date = ?1",
        [date],
        |r| r.get(0),
    )
    .map_err(err)
}

fn log(conn: &Connection, event_type: &str, payload: serde_json::Value) -> Result<(), String> {
    db::log_study_event(conn, event_type, &payload.to_string()).map_err(err)?;
    Ok(())
}

pub fn list(conn: &Connection, task_date: &str) -> Result<Vec<DailyTask>, String> {
    query(
        conn,
        "WHERE task_date = ?1 ORDER BY completed, priority, sort_order, id",
        &[task_date],
    )
}

pub fn create(
    conn: &Connection,
    task_date: &str,
    title: &str,
    priority: i64,
) -> Result<DailyTask, String> {
    let title = title.trim();
    check(task_date, title, priority)?;
    get(conn, insert(conn, task_date, title, priority, None)?)
}

pub(crate) fn insert(conn: &Connection, task_date: &str, title: &str, priority: i64, event_id: Option<i64>) -> Result<i64, String> {
    let order = next_sort_order(conn, task_date)?;
    conn.execute(
        "INSERT INTO daily_tasks (task_date, title, priority, sort_order, event_id) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![task_date, title, priority, order, event_id],
    )
    .map_err(err)?;
    Ok(conn.last_insert_rowid())
}

/// Gün veya öncelik değişirse görev yeni grubunun sonuna gider.
pub fn update(
    conn: &Connection,
    id: i64,
    title: &str,
    priority: i64,
    task_date: &str,
) -> Result<DailyTask, String> {
    let title = title.trim();
    check(task_date, title, priority)?;
    let old = get(conn, id)?;
    let order = if old.task_date == task_date && old.priority == priority {
        old.sort_order
    } else {
        next_sort_order(conn, task_date)?
    };
    conn.execute(
        &format!(
            "UPDATE daily_tasks SET title = ?1, priority = ?2, task_date = ?3, sort_order = ?4,
                 updated_at = {NOW} WHERE id = ?5"
        ),
        params![title, priority, task_date, order, id],
    )
    .map_err(err)?;
    get(conn, id)
}

/// Tamamlanınca %100 + damga (zaten tamamlanmışsa ilk damga korunur).
/// Geri alınınca damga silinir, %100 ise %0'a döner.
pub fn toggle_complete(conn: &Connection, id: i64, completed: bool) -> Result<DailyTask, String> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let old = get(&tx, id)?;
    let sql = if completed {
        format!(
            "UPDATE daily_tasks SET completed = 1, progress_pct = 100,
                 completed_at = COALESCE(completed_at, {NOW}), updated_at = {NOW} WHERE id = ?1"
        )
    } else {
        format!(
            "UPDATE daily_tasks SET completed = 0, completed_at = NULL,
                 progress_pct = CASE WHEN progress_pct = 100 THEN 0 ELSE progress_pct END,
                 updated_at = {NOW} WHERE id = ?1"
        )
    };
    tx.execute(&sql, [id]).map_err(err)?;
    let task = get(&tx, id)?;
    if completed && !old.completed {
        log(
            &tx,
            "task_completed",
            json!({ "id": id, "title": task.title, "completed_at": task.completed_at }),
        )?;
    }
    tx.commit().map_err(err)?;
    Ok(task)
}

/// %100 görevi tamamlar; %100 altı tamamlanmış görevi yeniden açar.
pub fn update_progress(
    conn: &Connection,
    id: i64,
    progress_pct: i32,
    progress_note: &str,
) -> Result<DailyTask, String> {
    let pct = progress_pct.clamp(0, 100);
    let done = pct == 100;
    let note = progress_note.trim();
    let tx = conn.unchecked_transaction().map_err(err)?;
    let old = get(&tx, id)?;
    tx.execute(
        &format!(
            "UPDATE daily_tasks SET progress_pct = ?1, progress_note = ?2, completed = ?3,
                 completed_at = CASE WHEN ?3 THEN COALESCE(completed_at, {NOW}) END,
                 updated_at = {NOW} WHERE id = ?4"
        ),
        params![pct, note, done, id],
    )
    .map_err(err)?;
    let task = get(&tx, id)?;
    let summary: String = note.chars().take(200).collect();
    log(
        &tx,
        "task_progress_updated",
        json!({ "id": id, "title": task.title, "progress_pct": pct, "note": summary }),
    )?;
    if done && !old.completed {
        log(
            &tx,
            "task_completed",
            json!({ "id": id, "title": task.title, "completed_at": task.completed_at }),
        )?;
    }
    tx.commit().map_err(err)?;
    Ok(task)
}

pub fn reorder(conn: &Connection, task_date: &str, ordered_ids: &[i64]) -> Result<(), String> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    for (order, id) in (0i64..).zip(ordered_ids) {
        let changed = tx
            .execute(
                "UPDATE daily_tasks SET sort_order = ?1 WHERE id = ?2 AND task_date = ?3",
                params![order, id, task_date],
            )
            .map_err(err)?;
        if changed != 1 {
            // Düşen transaction geri alınır.
            return Err(format!("Görev {id} bu güne ait değil"));
        }
    }
    tx.commit().map_err(err)
}

/// Arama için katlama: SQLite LIKE Türkçe harflerde büyük/küçük ayırdığından Rust'ta yapılır.
fn fold(s: &str) -> String {
    s.replace(['İ', 'I', 'ı'], "i").to_lowercase()
}

pub fn completed_history(
    conn: &Connection,
    search: Option<&str>,
    limit: Option<i64>,
) -> Result<Vec<DailyTask>, String> {
    let needle = fold(search.unwrap_or("").trim());
    let limit = limit.unwrap_or(200).clamp(0, 1000) as usize;
    let all = query(conn, "WHERE completed = 1 ORDER BY completed_at DESC, id DESC", &[])?;
    Ok(all
        .into_iter()
        .filter(|t| fold(&t.title).contains(&needle) || fold(&t.progress_note).contains(&needle))
        .take(limit)
        .collect())
}

pub fn delete(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM daily_tasks WHERE id = ?1", [id])
        .map_err(err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const DAY: &str = "2026-03-10";

    fn events(conn: &Connection, event_type: &str) -> Vec<String> {
        db::list_recent_study_events(conn, 100)
            .unwrap()
            .into_iter()
            .filter(|e| e.event_type == event_type)
            .map(|e| e.payload_json)
            .collect()
    }

    fn titles(tasks: &[DailyTask]) -> Vec<&str> {
        tasks.iter().map(|t| t.title.as_str()).collect()
    }

    #[test]
    fn crud_priority_and_reorder() {
        let (_tmp, conn) = db::tests::temp_db();
        let low = create(&conn, DAY, "low", 3).unwrap();
        let a = create(&conn, DAY, "a", 1).unwrap();
        let b = create(&conn, DAY, "b", 1).unwrap();
        create(&conn, "2026-03-11", "other", 1).unwrap();
        assert!(create(&conn, DAY, "  ", 1).is_err());
        assert!(create(&conn, DAY, "x", 4).is_err());
        assert!(a.sort_order < b.sort_order);
        assert_eq!(titles(&list(&conn, DAY).unwrap()), ["a", "b", "low"]);

        reorder(&conn, DAY, &[b.id, a.id, low.id]).unwrap();
        assert_eq!(titles(&list(&conn, DAY).unwrap()), ["b", "a", "low"]);
        assert!(reorder(&conn, DAY, &[a.id, 999]).is_err());
        assert_eq!(titles(&list(&conn, DAY).unwrap()), ["b", "a", "low"]);

        let moved = update(&conn, low.id, "low2", 1, DAY).unwrap();
        assert_eq!(moved.title, "low2");
        assert_eq!(titles(&list(&conn, DAY).unwrap()), ["b", "a", "low2"]);
        delete(&conn, a.id).unwrap();
        assert_eq!(list(&conn, DAY).unwrap().len(), 2);
    }

    #[test]
    fn toggle_sets_and_clears_completed_at() {
        let (_tmp, conn) = db::tests::temp_db();
        let t = create(&conn, DAY, "t", 2).unwrap();
        create(&conn, DAY, "u", 2).unwrap();
        let done = toggle_complete(&conn, t.id, true).unwrap();
        let stamp = done.completed_at.clone().unwrap();
        assert!(done.completed && done.progress_pct == 100);
        assert!(stamp.len() == 24 && stamp.ends_with('Z') && is_date(&stamp[..10]));
        assert_eq!(titles(&list(&conn, DAY).unwrap()), ["u", "t"]);

        let again = toggle_complete(&conn, t.id, true).unwrap();
        assert_eq!(again.completed_at, Some(stamp));
        assert_eq!(events(&conn, "task_completed").len(), 1);

        let open = toggle_complete(&conn, t.id, false).unwrap();
        assert!(!open.completed && open.completed_at.is_none() && open.progress_pct == 0);
        assert!(toggle_complete(&conn, 999, true).is_err());
    }

    #[test]
    fn progress_note_clamp_and_completion() {
        let (_tmp, conn) = db::tests::temp_db();
        let t = create(&conn, DAY, "t", 2).unwrap();
        assert_eq!(update_progress(&conn, t.id, 5, "giriş").unwrap().progress_pct, 5);
        let part = update_progress(&conn, t.id, 20, "soru 3 kaldı").unwrap();
        assert_eq!(part.progress_note, "soru 3 kaldı");
        assert!(!part.completed && part.completed_at.is_none());
        let logged = events(&conn, "task_progress_updated");
        assert_eq!(logged.len(), 2);
        assert!(logged[0].contains("\"progress_pct\":20") && logged[0].contains("soru 3 kaldı"));

        let done = update_progress(&conn, t.id, 250, "bitti").unwrap();
        assert!(done.completed && done.completed_at.is_some() && done.progress_pct == 100);
        assert_eq!(events(&conn, "task_completed").len(), 1);

        let reopened = update_progress(&conn, t.id, -5, "").unwrap();
        assert!(!reopened.completed && reopened.completed_at.is_none());
        assert_eq!(reopened.progress_pct, 0);
    }

    #[test]
    fn history_searches_title_and_note() {
        let (_tmp, conn) = db::tests::temp_db();
        let a = create(&conn, DAY, "İntegral ödevi", 1).unwrap();
        let b = create(&conn, DAY, "Okuma", 2).unwrap();
        create(&conn, DAY, "açık integral", 2).unwrap();
        update_progress(&conn, b.id, 100, "Bölüm 4 ÖZET çıkarıldı").unwrap();
        toggle_complete(&conn, a.id, true).unwrap();
        conn.execute(
            "UPDATE daily_tasks SET completed_at = '2020-01-01T00:00:00.000Z' WHERE id = ?1",
            [b.id],
        )
        .unwrap();

        let all = completed_history(&conn, None, None).unwrap();
        assert_eq!(titles(&all), ["İntegral ödevi", "Okuma"]);
        assert_eq!(completed_history(&conn, None, Some(1)).unwrap().len(), 1);
        assert_eq!(
            titles(&completed_history(&conn, Some("integral"), None).unwrap()),
            ["İntegral ödevi"]
        );
        assert_eq!(
            titles(&completed_history(&conn, Some("özet"), None).unwrap()),
            ["Okuma"]
        );
        assert!(completed_history(&conn, Some("%"), None).unwrap().is_empty());
    }
}
