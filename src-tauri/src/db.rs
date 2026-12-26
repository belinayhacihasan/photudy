use std::collections::BTreeMap;
use std::path::Path;

use rusqlite::{params, Connection, Result, TransactionBehavior};
use serde::Serialize;

/// Sıralı migration'lar; indeks + 1 = sürüm. Yayınlanmış bir girdi değiştirilmez, yenisi eklenir.
pub(crate) const MIGRATIONS: &[&str] = &[r#"
CREATE TABLE calendar_events (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('exam','homework','exam_registration','study_plan')),
    subject TEXT,
    start_at TEXT NOT NULL,
    end_at TEXT,
    color TEXT,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_calendar_events_start ON calendar_events(start_at);

CREATE TABLE daily_tasks (
    id INTEGER PRIMARY KEY,
    task_date TEXT NOT NULL,
    title TEXT NOT NULL,
    priority INTEGER NOT NULL DEFAULT 2 CHECK (priority IN (1,2,3)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    progress_pct INTEGER NOT NULL DEFAULT 0 CHECK (progress_pct BETWEEN 0 AND 100),
    progress_note TEXT NOT NULL DEFAULT '',
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0,1)),
    completed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_daily_tasks_date ON daily_tasks(task_date, priority, sort_order);
CREATE INDEX idx_daily_tasks_completed ON daily_tasks(completed, completed_at);

CREATE TABLE books (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    subject TEXT,
    file_path TEXT NOT NULL,
    total_pages INTEGER,
    last_page INTEGER NOT NULL DEFAULT 1,
    bookmarks_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_books_subject ON books(subject);

CREATE TABLE notebooks (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    subject TEXT,
    color TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE notebook_pages (
    id INTEGER PRIMARY KEY,
    notebook_id INTEGER NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content_json TEXT NOT NULL DEFAULT '{}',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_notebook_pages_notebook ON notebook_pages(notebook_id, sort_order);

CREATE TABLE flashcard_decks (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    language_code TEXT,
    card_theme TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE flashcards (
    id INTEGER PRIMARY KEY,
    deck_id INTEGER NOT NULL REFERENCES flashcard_decks(id) ON DELETE CASCADE,
    front TEXT NOT NULL,
    back TEXT NOT NULL,
    front_lang TEXT,
    back_lang TEXT,
    fsrs_state_json TEXT NOT NULL DEFAULT '{}',
    due_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_flashcards_deck_due ON flashcards(deck_id, due_at);

CREATE TABLE flashcard_reviews (
    id INTEGER PRIMARY KEY,
    card_id INTEGER NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 4),
    reviewed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    elapsed_ms INTEGER
);
CREATE INDEX idx_flashcard_reviews_card ON flashcard_reviews(card_id, reviewed_at);

CREATE TABLE pomodoro_sessions (
    id INTEGER PRIMARY KEY,
    started_at TEXT NOT NULL,
    ended_at TEXT,
    duration_min INTEGER NOT NULL,
    break_min INTEGER NOT NULL DEFAULT 0,
    completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0,1)),
    focus_mode_used INTEGER NOT NULL DEFAULT 0 CHECK (focus_mode_used IN (0,1)),
    label TEXT
);
CREATE INDEX idx_pomodoro_sessions_started ON pomodoro_sessions(started_at);

CREATE TABLE focus_rules (
    id INTEGER PRIMARY KEY,
    rule_type TEXT NOT NULL CHECK (rule_type IN ('site','app')),
    value TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'allow' CHECK (mode IN ('allow','block')),
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1))
);
CREATE UNIQUE INDEX idx_focus_rules_unique ON focus_rules(rule_type, value);

CREATE TABLE school_profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    university_name TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    student_name TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE school_links (
    id INTEGER PRIMARY KEY,
    label TEXT NOT NULL,
    url TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other' CHECK (category IN ('obs','mail','lms','other')),
    icon TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_school_links_sort ON school_links(sort_order);

CREATE TABLE school_photos (
    id INTEGER PRIMARY KEY,
    file_path TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_school_photos_sort ON school_photos(sort_order);

CREATE TABLE study_events (
    id INTEGER PRIMARY KEY,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_study_events_created ON study_events(created_at);
CREATE INDEX idx_study_events_type ON study_events(event_type, created_at);

CREATE TABLE photon_mood_logs (
    id INTEGER PRIMARY KEY,
    mood TEXT NOT NULL,
    response_id TEXT,
    micro_action_done INTEGER NOT NULL DEFAULT 0 CHECK (micro_action_done IN (0,1)),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_photon_mood_logs_created ON photon_mood_logs(created_at);

CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"#, r#"
CREATE TABLE photon_messages (
    id INTEGER PRIMARY KEY,
    me INTEGER NOT NULL CHECK (me IN (0,1)),
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
"#, r#"
ALTER TABLE daily_tasks ADD COLUMN event_id INTEGER REFERENCES calendar_events(id) ON DELETE SET NULL;
CREATE INDEX idx_daily_tasks_event ON daily_tasks(event_id);
-- Bugünkü ve gelecekteki etkinlik günlerine görev (etkinlik başına en çok 60 gün; `calendar.rs` ile aynı).
WITH RECURSIVE days(id, title, priority, day, last, n) AS (
    SELECT id, title, CASE type WHEN 'study_plan' THEN 2 ELSE 1 END,
           substr(start_at,1,10), substr(COALESCE(end_at,start_at),1,10), 1
    FROM calendar_events
    WHERE substr(COALESCE(end_at,start_at),1,10) >= date('now','localtime')
    UNION ALL
    SELECT id, title, priority, date(day,'+1 day'), last, n + 1 FROM days WHERE day < last AND n < 60
)
INSERT INTO daily_tasks (task_date, title, priority, sort_order, event_id)
SELECT day, title, priority,
       (SELECT COALESCE(MAX(sort_order), -1) FROM daily_tasks t WHERE t.task_date = days.day)
           + ROW_NUMBER() OVER (PARTITION BY day ORDER BY id),
       id
FROM days WHERE day >= date('now','localtime');
"#, r#"
CREATE TABLE book_annotations (
    id INTEGER PRIMARY KEY,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    page INTEGER NOT NULL CHECK (page >= 1),
    kind TEXT NOT NULL CHECK (kind IN ('highlight','note')),
    color TEXT NOT NULL,
    rects_json TEXT NOT NULL,
    text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_book_annotations_page ON book_annotations(book_id, page);
ALTER TABLE books ADD COLUMN notebook_page_id INTEGER REFERENCES notebook_pages(id) ON DELETE SET NULL;
"#];

#[derive(Debug, Serialize)]
pub struct Health {
    pub ok: bool,
    pub table_count: i64,
    pub schema_version: i64,
    pub sqlite_version: String,
}

#[derive(Debug, Serialize)]
pub struct StudyEvent {
    pub id: i64,
    pub event_type: String,
    pub payload_json: String,
    pub created_at: String,
}

pub fn err(e: rusqlite::Error) -> String {
    e.to_string()
}

/// `YYYY-MM-DD` biçim denetimi.
pub fn is_date(s: &str) -> bool {
    s.len() == 10
        && s.bytes().enumerate().all(|(i, b)| match i {
            4 | 7 => b == b'-',
            _ => b.is_ascii_digit(),
        })
}

pub fn open(path: &Path) -> Result<Connection> {
    let mut conn = Connection::open(path)?;
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")?;
    migrate(&mut conn)?;
    Ok(conn)
}

pub fn migrate(conn: &mut Connection) -> Result<()> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        );",
    )?;
    let current = schema_version(conn)?;
    for (version, sql) in (1i64..).zip(MIGRATIONS) {
        if version <= current {
            continue;
        }
        // Yazma kilidiyle yeniden bak: `--remind` ile uygulama aynı anda yükseltebilir.
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        if version <= schema_version(&tx)? {
            continue;
        }
        tx.execute_batch(sql)?;
        tx.execute(
            "INSERT INTO schema_migrations (version) VALUES (?1)",
            [version],
        )?;
        tx.commit()?;
    }
    Ok(())
}

fn schema_version(conn: &Connection) -> Result<i64> {
    conn.query_row(
        "SELECT COALESCE(MAX(version), 0) FROM schema_migrations",
        [],
        |r| r.get(0),
    )
}

pub fn health(conn: &Connection) -> Result<Health> {
    Ok(Health {
        ok: true,
        table_count: conn.query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
            [],
            |r| r.get(0),
        )?,
        schema_version: schema_version(conn)?,
        sqlite_version: rusqlite::version().to_string(),
    })
}

pub fn get_settings(conn: &Connection) -> Result<BTreeMap<String, String>> {
    let mut stmt = conn.prepare("SELECT key, value FROM app_settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    rows.collect()
}

pub fn set_setting(conn: &Connection, key: &str, value: &str) -> Result<()> {
    conn.execute(
        "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

pub fn log_study_event(conn: &Connection, event_type: &str, payload_json: &str) -> Result<i64> {
    conn.execute(
        "INSERT INTO study_events (event_type, payload_json) VALUES (?1, ?2)",
        params![event_type, payload_json],
    )?;
    Ok(conn.last_insert_rowid())
}

/// Aynı kayıt için art arda gelen olayları tek satırda toplar (10 dk pencere): `$.id` eşleşen
/// taze olay varsa güncellenir, yoksa yenisi eklenir.
pub fn log_coalesced_event(conn: &Connection, event_type: &str, id: i64, payload_json: &str) -> Result<()> {
    let updated = conn.execute(
        "UPDATE study_events SET payload_json = ?3, created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
         WHERE id = (SELECT id FROM study_events
                     WHERE event_type = ?1 AND json_extract(payload_json, '$.id') = ?2
                       AND created_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes')
                     ORDER BY id DESC LIMIT 1)",
        params![event_type, id, payload_json],
    )?;
    if updated == 0 {
        log_study_event(conn, event_type, payload_json)?;
    }
    Ok(())
}

pub fn list_recent_study_events(conn: &Connection, limit: u32) -> Result<Vec<StudyEvent>> {
    let mut stmt = conn.prepare(
        "SELECT id, event_type, payload_json, created_at FROM study_events
         ORDER BY id DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map([limit], |r| {
        Ok(StudyEvent {
            id: r.get(0)?,
            event_type: r.get(1)?,
            payload_json: r.get(2)?,
            created_at: r.get(3)?,
        })
    })?;
    rows.collect()
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    const TABLES: [&str; 19] = [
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
        "schema_migrations",
        "school_links",
        "school_photos",
        "school_profile",
        "study_events",
    ];

    pub(crate) fn temp_db() -> (tempfile::TempDir, Connection) {
        let tmp = tempfile::tempdir().unwrap();
        let conn = open(&tmp.path().join("photudy.db")).unwrap();
        (tmp, conn)
    }

    #[test]
    fn migration_creates_all_tables_and_is_idempotent() {
        let (tmp, conn) = temp_db();
        set_setting(&conn, "keep", "1").unwrap();
        drop(conn);
        let conn = open(&tmp.path().join("photudy.db")).unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
                 ORDER BY name",
            )
            .unwrap();
        let names: Vec<String> = stmt
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_>>()
            .unwrap();
        assert_eq!(names, TABLES);
        let health = health(&conn).unwrap();
        assert_eq!(health.table_count, 19);
        assert_eq!(health.schema_version, MIGRATIONS.len() as i64);
        assert_eq!(get_settings(&conn).unwrap()["keep"], "1");
    }

    /// v0.1.0 (şema 1) veritabanı kayıpsız yükselir.
    #[test]
    fn schema_1_upgrades_without_loss() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("photudy.db");
        let old = Connection::open(&path).unwrap();
        old.execute_batch(MIGRATIONS[0]).unwrap();
        old.execute_batch(
            "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT '');
             INSERT INTO schema_migrations (version) VALUES (1);
             INSERT INTO books (title, file_path, last_page) VALUES ('Fizik', 'f.pdf', 42);
             INSERT INTO app_settings VALUES ('theme', 'dark');",
        )
        .unwrap();
        drop(old);
        let conn = open(&path).unwrap();
        assert_eq!(health(&conn).unwrap().schema_version, 4);
        let page: i64 = conn.query_row("SELECT last_page FROM books WHERE title = 'Fizik'", [], |r| r.get(0)).unwrap();
        assert_eq!(page, 42);
        conn.execute_batch(
            "INSERT INTO book_annotations (book_id, page, kind, color, rects_json) VALUES (1, 1, 'note', '#ffee00', '[[0,0,1,1]]');
             UPDATE books SET notebook_page_id = NULL;",
        )
        .unwrap();
        assert_eq!(get_settings(&conn).unwrap()["theme"], "dark");
        conn.execute("INSERT INTO photon_messages (me, kind) VALUES (1, 'x')", []).unwrap();
    }

    /// Migration 3: bugün/gelecek günlere görev üretir, geçmişe üretmez, 60 günde keser.
    #[test]
    fn schema_3_backfills_event_tasks() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("photudy.db");
        let old = Connection::open(&path).unwrap();
        old.execute_batch(MIGRATIONS[0]).unwrap();
        old.execute_batch(
            "CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT '');
             INSERT INTO schema_migrations (version) VALUES (1);
             INSERT INTO daily_tasks (task_date, title, sort_order) VALUES (date('now','localtime'), 'elle', 4);
             INSERT INTO calendar_events (title, type, start_at, end_at) VALUES
               ('geçmiş', 'exam', date('now','localtime','-1 day'), NULL),
               ('bugün', 'exam', date('now','localtime') || 'T10:30', NULL),
               ('süren', 'study_plan', date('now','localtime','-2 days'), date('now','localtime','+1 day')),
               ('uzun', 'homework', date('now','localtime','+1 day'), date('now','localtime','+100 days'));",
        )
        .unwrap();
        drop(old);
        let conn = open(&path).unwrap();
        let count = |sql: &str| conn.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap();
        let of = |title: &str| count(&format!("SELECT COUNT(*) FROM daily_tasks WHERE title = '{title}'"));
        assert_eq!((of("geçmiş"), of("bugün"), of("süren"), of("uzun")), (0, 1, 2, 60));
        assert_eq!(count("SELECT COUNT(*) FROM daily_tasks WHERE task_date < date('now','localtime')"), 0);
        assert_eq!(count("SELECT COUNT(*) FROM daily_tasks WHERE title <> 'elle' AND event_id IS NULL"), 0);
        assert_eq!(count("SELECT sort_order FROM daily_tasks WHERE title = 'bugün'"), 5);
        assert_eq!(count("SELECT priority FROM daily_tasks WHERE title = 'süren' LIMIT 1"), 2);
    }

    #[test]
    fn foreign_keys_are_enforced_and_cascade() {
        let (_tmp, conn) = temp_db();
        let orphan = "INSERT INTO notebook_pages (notebook_id, title) VALUES (99, 'x')";
        assert!(conn.execute(orphan, []).is_err());
        conn.execute_batch(
            "INSERT INTO flashcard_decks (id, name) VALUES (1, 'd');
             INSERT INTO flashcards (id, deck_id, front, back) VALUES (1, 1, 'f', 'b');
             INSERT INTO flashcard_reviews (card_id, rating) VALUES (1, 3);
             DELETE FROM flashcard_decks WHERE id = 1;",
        )
        .unwrap();
        let left: i64 = conn
            .query_row("SELECT COUNT(*) FROM flashcard_reviews", [], |r| r.get(0))
            .unwrap();
        assert_eq!(left, 0);
    }

    #[test]
    fn settings_upsert() {
        let (_tmp, conn) = temp_db();
        assert!(get_settings(&conn).unwrap().is_empty());
        set_setting(&conn, "theme", "light").unwrap();
        set_setting(&conn, "theme", "dark").unwrap();
        let settings = get_settings(&conn).unwrap();
        assert_eq!(settings.len(), 1);
        assert_eq!(settings["theme"], "dark");
    }

    #[test]
    fn study_events_newest_first_with_limit() {
        let (_tmp, conn) = temp_db();
        log_study_event(&conn, "a", "{}").unwrap();
        let second = log_study_event(&conn, "b", r#"{"n":1}"#).unwrap();
        let events = list_recent_study_events(&conn, 1).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].id, second);
        assert_eq!(events[0].event_type, "b");
        assert_eq!(events[0].payload_json, r#"{"n":1}"#);
        assert!(!events[0].created_at.is_empty());
    }
}
