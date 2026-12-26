//! Dr. Pengino Po Photon'un gerçek çalışma bağlamı ve ruh hali kayıtları.

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::db::{self, err, StudyEvent};
use crate::flashcards::IS_NEW;
use crate::pomodoro;

#[derive(Debug, Serialize)]
pub struct UpcomingEvent {
    pub id: i64,
    pub title: String,
    #[serde(rename = "type")]
    pub event_type: String,
    pub subject: Option<String>,
    pub start_at: String,
    pub days_left: i64,
}

#[derive(Debug, Serialize)]
pub struct PartialTask {
    pub id: i64,
    pub title: String,
    pub progress_pct: i64,
    pub progress_note: String,
}

#[derive(Debug, Serialize)]
pub struct TaskSummary {
    pub total: i64,
    pub completed: i64,
    pub partial: Vec<PartialTask>,
}

#[derive(Debug, Serialize)]
pub struct FocusSummary {
    pub today_minutes: i64,
    pub today_sessions: i64,
    pub week_minutes: i64,
    pub week_sessions: i64,
}

#[derive(Debug, Serialize)]
pub struct CardSummary {
    pub due: i64,
    pub reviewed_today: i64,
}

#[derive(Debug, Serialize)]
pub struct MoodLog {
    pub id: i64,
    pub mood: String,
    pub response_id: Option<String>,
    pub micro_action_done: bool,
    pub created_at: String,
}

/// Sohbet satırı: metin değil veri (`kind` + `payload_json`); arayüz güncel dilde çizer.
#[derive(Debug, Serialize)]
pub struct PhotonMessage {
    pub id: i64,
    pub me: bool,
    pub kind: String,
    pub payload_json: String,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct NewMessage {
    pub me: bool,
    pub kind: String,
    pub payload_json: String,
}

const MESSAGE_COLUMNS: &str = "id, me, kind, payload_json, created_at";

fn message_row(r: &Row) -> rusqlite::Result<PhotonMessage> {
    Ok(PhotonMessage {
        id: r.get(0)?,
        me: r.get(1)?,
        kind: r.get(2)?,
        payload_json: r.get(3)?,
        created_at: r.get(4)?,
    })
}

/// Hepsi tek işlemde: biri geçersizse hiçbiri yazılmaz.
pub fn add_messages(conn: &Connection, messages: &[NewMessage]) -> Result<Vec<PhotonMessage>, String> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let sql = format!("INSERT INTO photon_messages (me, kind, payload_json) VALUES (?1, ?2, ?3) RETURNING {MESSAGE_COLUMNS}");
    let mut saved = Vec::with_capacity(messages.len());
    for m in messages {
        if m.kind.trim().is_empty() {
            return Err("Mesaj türü boş olamaz".into());
        }
        if !serde_json::from_str::<serde_json::Value>(&m.payload_json).is_ok_and(|v| v.is_object()) {
            return Err("Mesaj içeriği geçerli JSON nesnesi olmalı".into());
        }
        saved.push(tx.query_row(&sql, params![m.me, m.kind, m.payload_json], message_row).map_err(err)?);
    }
    tx.commit().map_err(err)?;
    Ok(saved)
}

/// En yeni `limit` kayıt (`before_id`'den eski), eskiden yeniye sıralı.
pub fn list_messages(conn: &Connection, before_id: Option<i64>, limit: i64) -> Result<Vec<PhotonMessage>, String> {
    let sql = format!(
        "SELECT {MESSAGE_COLUMNS} FROM photon_messages WHERE ?1 IS NULL OR id < ?1 ORDER BY id DESC LIMIT ?2"
    );
    let mut stmt = conn.prepare(&sql).map_err(err)?;
    let found = stmt.query_map(params![before_id, limit.clamp(1, 200)], message_row).map_err(err)?;
    let mut list: Vec<_> = found.collect::<rusqlite::Result<_>>().map_err(err)?;
    list.reverse();
    Ok(list)
}

#[derive(Debug, Serialize)]
pub struct Momentum {
    pub score: i64,
    pub band: &'static str,
}

#[derive(Debug, Serialize)]
pub struct PhotonContext {
    pub today: String,
    pub hour: i64,
    pub upcoming: Vec<UpcomingEvent>,
    pub tasks: TaskSummary,
    pub focus: FocusSummary,
    pub cards: CardSummary,
    pub events: Vec<StudyEvent>,
    pub moods: Vec<MoodLog>,
    pub momentum: Momentum,
}

fn rows<T>(
    conn: &Connection,
    sql: &str,
    arg: &str,
    map: impl FnMut(&rusqlite::Row) -> rusqlite::Result<T>,
) -> Result<Vec<T>, String> {
    let mut stmt = conn.prepare(sql).map_err(err)?;
    let out = stmt.query_map([arg], map).map_err(err)?;
    out.collect::<rusqlite::Result<_>>().map_err(err)
}

fn mood_row(r: &rusqlite::Row) -> rusqlite::Result<MoodLog> {
    Ok(MoodLog {
        id: r.get(0)?,
        mood: r.get(1)?,
        response_id: r.get(2)?,
        micro_action_done: r.get(3)?,
        created_at: r.get(4)?,
    })
}

const MOOD_COLUMNS: &str = "id, mood, response_id, micro_action_done, created_at";

/// Cezasız momentum: taban 20, her şey yalnızca ekler. `src/lib/ipc.ts` içindeki kopyayla aynı.
fn momentum(focus: &FocusSummary, avg_progress: f64, reviewed: i64, micro_done: i64) -> Momentum {
    let score = 20.0
        + (focus.today_minutes as f64 / 100.0).min(1.0) * 30.0
        + avg_progress / 100.0 * 25.0
        + (reviewed as f64 / 30.0).min(1.0) * 15.0
        + micro_done.min(3) as f64 * 5.0
        + (focus.week_minutes as f64 / 600.0).min(1.0) * 10.0;
    let score = score.round().min(100.0) as i64;
    let band = match score {
        ..25 => "Kızılötesi",
        25..45 => "Görünür Işık",
        45..65 => "Morötesi",
        65..85 => "X-Işını",
        _ => "Gama Fotonu",
    };
    Momentum { score, band }
}

pub fn context(conn: &Connection) -> Result<PhotonContext, String> {
    let (today, hour): (String, i64) = conn
        .query_row(
            "SELECT date('now','localtime'), CAST(strftime('%H','now','localtime') AS INTEGER)",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(err)?;

    // Takvim saatleri yerel ve dilimsiz saklanır: yalnızca gün kısmı karşılaştırılır.
    let upcoming = rows(
        conn,
        "SELECT id, title, type, subject, start_at,
                CAST(julianday(substr(start_at,1,10)) - julianday(?1) AS INTEGER)
         FROM calendar_events
         WHERE substr(start_at,1,10) BETWEEN ?1 AND date(?1,'+7 days')
         ORDER BY start_at, id",
        &today,
        |r| {
            Ok(UpcomingEvent {
                id: r.get(0)?,
                title: r.get(1)?,
                event_type: r.get(2)?,
                subject: r.get(3)?,
                start_at: r.get(4)?,
                days_left: r.get(5)?,
            })
        },
    )?;

    let (total, completed, avg_progress): (i64, i64, f64) = conn
        .query_row(
            "SELECT COUNT(*), COALESCE(SUM(completed),0), COALESCE(AVG(progress_pct),0)
             FROM daily_tasks WHERE task_date = ?1",
            [&today],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(err)?;
    let partial = rows(
        conn,
        "SELECT id, title, progress_pct, progress_note FROM daily_tasks
         WHERE task_date = ?1 AND completed = 0 AND progress_pct BETWEEN 1 AND 99
         ORDER BY priority, sort_order, id LIMIT 3",
        &today,
        |r| {
            Ok(PartialTask {
                id: r.get(0)?,
                title: r.get(1)?,
                progress_pct: r.get(2)?,
                progress_note: r.get(3)?,
            })
        },
    )?;

    let stats = pomodoro::stats(conn)?;
    let focus = FocusSummary {
        today_minutes: stats.today_minutes,
        today_sessions: stats.today_sessions,
        week_minutes: stats.week.iter().map(|d| d.minutes).sum(),
        week_sessions: stats.week.iter().map(|d| d.sessions).sum(),
    };

    let cards = conn
        .query_row(
            &format!(
                "SELECT (SELECT COUNT(*) FROM flashcards c
                          WHERE NOT ({IS_NEW}) AND c.due_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')),
                        (SELECT COUNT(*) FROM flashcard_reviews
                          WHERE date(reviewed_at,'localtime') = ?1)"
            ),
            [&today],
            |r| Ok(CardSummary { due: r.get(0)?, reviewed_today: r.get(1)? }),
        )
        .map_err(err)?;

    let micro_done: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM photon_mood_logs
             WHERE micro_action_done = 1 AND date(created_at,'localtime') = ?1",
            [&today],
            |r| r.get(0),
        )
        .map_err(err)?;
    let moods = rows(
        conn,
        &format!("SELECT {MOOD_COLUMNS} FROM photon_mood_logs ORDER BY id DESC LIMIT CAST(?1 AS INTEGER)"),
        "10",
        mood_row,
    )?;

    let momentum = momentum(&focus, avg_progress, cards.reviewed_today, micro_done);
    Ok(PhotonContext {
        today,
        hour,
        upcoming,
        tasks: TaskSummary { total, completed, partial },
        focus,
        cards,
        events: db::list_recent_study_events(conn, 15).map_err(err)?,
        moods,
        momentum,
    })
}

fn get_mood(conn: &Connection, id: i64) -> Result<MoodLog, String> {
    conn.query_row(
        &format!("SELECT {MOOD_COLUMNS} FROM photon_mood_logs WHERE id = ?1"),
        [id],
        mood_row,
    )
    .optional()
    .map_err(err)?
    .ok_or_else(|| "Ruh hali kaydı bulunamadı".to_string())
}

pub fn log_mood(conn: &Connection, mood: &str, response_id: &str) -> Result<MoodLog, String> {
    let mood = mood.trim();
    if mood.is_empty() || mood.len() > 40 {
        return Err("Geçersiz ruh hali".into());
    }
    let tx = conn.unchecked_transaction().map_err(err)?;
    tx.execute(
        "INSERT INTO photon_mood_logs (mood, response_id) VALUES (?1, ?2)",
        params![mood, response_id],
    )
    .map_err(err)?;
    let id = tx.last_insert_rowid();
    let payload = json!({ "id": id, "mood": mood, "response_id": response_id });
    db::log_study_event(&tx, "photon_mood_checked", &payload.to_string()).map_err(err)?;
    tx.commit().map_err(err)?;
    get_mood(conn, id)
}

/// İkinci çağrı etkisizdir: olay bir kez yazılır.
pub fn mark_micro_action_done(conn: &Connection, log_id: i64) -> Result<MoodLog, String> {
    let log = get_mood(conn, log_id)?;
    if !log.micro_action_done {
        let tx = conn.unchecked_transaction().map_err(err)?;
        tx.execute("UPDATE photon_mood_logs SET micro_action_done = 1 WHERE id = ?1", [log_id])
            .map_err(err)?;
        let payload = json!({ "id": log_id, "mood": log.mood });
        db::log_study_event(&tx, "photon_micro_action_done", &payload.to_string()).map_err(err)?;
        tx.commit().map_err(err)?;
    }
    get_mood(conn, log_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::tests::temp_db;

    #[test]
    fn empty_database_has_gentle_floor() {
        let (_tmp, conn) = temp_db();
        let c = context(&conn).unwrap();
        assert_eq!((c.momentum.score, c.momentum.band), (20, "Kızılötesi"));
        assert!(c.upcoming.is_empty() && c.tasks.partial.is_empty() && c.moods.is_empty());
        assert!((0..24).contains(&c.hour));
    }

    #[test]
    fn context_reads_real_data_and_micro_action_raises_momentum() {
        let (_tmp, conn) = temp_db();
        conn.execute_batch(
            "INSERT INTO calendar_events (title, type, start_at)
                 VALUES ('Analiz Vizesi', 'exam', date('now','localtime','+3 days') || 'T10:00'),
                        ('Uzak', 'exam', date('now','localtime','+30 days') || 'T10:00'),
                        ('Geçmiş', 'homework', date('now','localtime','-1 day') || 'T10:00');
             INSERT INTO daily_tasks (task_date, title, progress_pct, progress_note)
                 VALUES (date('now','localtime'), 'İntegral seti', 20, '3. soruda kaldım');
             INSERT INTO daily_tasks (task_date, title, progress_pct, completed)
                 VALUES (date('now','localtime'), 'Okuma', 100, 1);
             INSERT INTO pomodoro_sessions (started_at, ended_at, duration_min, completed)
                 VALUES (strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'), 50, 1);
             INSERT INTO flashcard_decks (id, name) VALUES (1, 'd');
             INSERT INTO flashcards (id, deck_id, front, back, fsrs_state_json, due_at)
                 VALUES (1, 1, 'f', 'b', '{\"state\":\"Review\"}', '2000-01-01T00:00:00.000Z'),
                        (2, 1, 'g', 'h', '{}', '2000-01-01T00:00:00.000Z');
             INSERT INTO flashcard_reviews (card_id, rating) VALUES (1, 3);",
        )
        .unwrap();

        let c = context(&conn).unwrap();
        assert_eq!(c.upcoming.len(), 1);
        assert_eq!((c.upcoming[0].title.as_str(), c.upcoming[0].days_left), ("Analiz Vizesi", 3));
        assert_eq!((c.tasks.total, c.tasks.completed, c.tasks.partial.len()), (2, 1, 1));
        assert_eq!(c.tasks.partial[0].progress_pct, 20);
        assert_eq!(c.tasks.partial[0].progress_note, "3. soruda kaldım");
        assert_eq!((c.focus.today_minutes, c.focus.today_sessions, c.focus.week_minutes), (50, 1, 50));
        assert_eq!((c.cards.due, c.cards.reviewed_today), (1, 1));

        let log = log_mood(&conn, "tired", "tired-0").unwrap();
        assert!(!log.micro_action_done);
        assert!(log_mood(&conn, " ", "x").is_err());
        assert!(mark_micro_action_done(&conn, log.id).unwrap().micro_action_done);
        mark_micro_action_done(&conn, log.id).unwrap();
        assert!(mark_micro_action_done(&conn, 999).is_err());

        let after = context(&conn).unwrap();
        assert_eq!(after.momentum.score, c.momentum.score + 5);
        assert_eq!(after.moods.len(), 1);
        let types: Vec<_> = after.events.iter().map(|e| e.event_type.as_str()).collect();
        assert_eq!(types, ["photon_micro_action_done", "photon_mood_checked"]);
    }

    #[test]
    fn messages_are_saved_atomically_and_paged() {
        let (_tmp, conn) = temp_db();
        let msg = |kind: &str, payload: &str| NewMessage { me: true, kind: kind.into(), payload_json: payload.into() };
        let many: Vec<_> = (0..250).map(|n| msg("k", &format!("{{\"n\":{n}}}"))).collect();
        assert_eq!(add_messages(&conn, &many).unwrap().len(), 250);
        for bad in [msg(" ", "{}"), msg("k", "[1]"), msg("k", "bozuk")] {
            assert!(add_messages(&conn, &[msg("k", "{}"), bad]).is_err());
        }
        let last = list_messages(&conn, None, 1000).unwrap();
        assert_eq!((last.len(), last[0].id, last[199].id), (200, 51, 250), "bozuk grup hiç yazılmadı");
        let older = list_messages(&conn, Some(51), 0).unwrap();
        assert_eq!((older.len(), older[0].id, older[0].me), (1, 50, true));
    }
}
