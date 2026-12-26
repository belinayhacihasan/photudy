//! Pomodoro oturumları, istatistik ve odak kuralları (`pomodoro_sessions`, `focus_rules`).

use rusqlite::{params, Connection, Row};
use serde::Serialize;
use serde_json::json;

use crate::db::{self, err};
use crate::focus::{normalize_app, normalize_domain};

#[derive(Debug, Serialize)]
pub struct PomodoroSession {
    pub id: i64,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub duration_min: i64,
    pub break_min: i64,
    pub completed: bool,
    pub focus_mode_used: bool,
    pub label: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct DayStat {
    pub date: String,
    pub minutes: i64,
    pub sessions: i64,
}

#[derive(Debug, Serialize)]
pub struct PomodoroStats {
    pub today_minutes: i64,
    pub today_sessions: i64,
    /// Eskiden yeniye 7 gün; son eleman bugün.
    pub week: Vec<DayStat>,
    /// Tamamlanan ve odak modu kullanılan oturum sayısı.
    pub focus_total: i64,
    pub streak: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct FocusRule {
    pub id: i64,
    pub rule_type: String,
    pub value: String,
    pub mode: String,
    pub enabled: bool,
}

/// Hazır engel listesi (`seed_presets`).
const PRESETS: [(&str, &str); 13] = [
    ("site", "youtube.com"),
    ("site", "instagram.com"),
    ("site", "tiktok.com"),
    ("site", "x.com"),
    ("site", "twitter.com"),
    ("site", "facebook.com"),
    ("site", "reddit.com"),
    ("site", "netflix.com"),
    ("site", "twitch.tv"),
    ("site", "discord.com"),
    ("site", "web.whatsapp.com"),
    ("app", "discord"),
    ("app", "steam"),
];

const SESSION_COLUMNS: &str =
    "id, started_at, ended_at, duration_min, break_min, completed, focus_mode_used, label";
const RULE_COLUMNS: &str = "id, rule_type, value, mode, enabled";

fn session(r: &Row) -> rusqlite::Result<PomodoroSession> {
    Ok(PomodoroSession {
        id: r.get(0)?,
        started_at: r.get(1)?,
        ended_at: r.get(2)?,
        duration_min: r.get(3)?,
        break_min: r.get(4)?,
        completed: r.get(5)?,
        focus_mode_used: r.get(6)?,
        label: r.get(7)?,
    })
}

fn rule(r: &Row) -> rusqlite::Result<FocusRule> {
    Ok(FocusRule {
        id: r.get(0)?,
        rule_type: r.get(1)?,
        value: r.get(2)?,
        mode: r.get(3)?,
        enabled: r.get(4)?,
    })
}

pub fn list_sessions(conn: &Connection, limit: i64) -> Result<Vec<PomodoroSession>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {SESSION_COLUMNS} FROM pomodoro_sessions ORDER BY started_at DESC, id DESC LIMIT ?1"
        ))
        .map_err(err)?;
    let rows = stmt.query_map([limit.clamp(1, 500)], session).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

#[allow(clippy::too_many_arguments)]
pub fn record_session(
    conn: &Connection,
    started_at: &str,
    ended_at: &str,
    duration_min: i64,
    break_min: i64,
    completed: bool,
    focus_mode_used: bool,
    label: Option<&str>,
) -> Result<PomodoroSession, String> {
    if !(1..=600).contains(&duration_min) || !(0..=180).contains(&break_min) {
        return Err("Geçersiz süre".into());
    }
    let valid: bool = conn
        .query_row(
            "SELECT julianday(?1) IS NOT NULL AND julianday(?2) >= julianday(?1)",
            [started_at, ended_at],
            |r| r.get::<_, Option<bool>>(0).map(|v| v.unwrap_or(false)),
        )
        .map_err(err)?;
    if !valid {
        return Err("Geçersiz zaman aralığı".into());
    }
    let label = label.map(str::trim).filter(|l| !l.is_empty());
    let tx = conn.unchecked_transaction().map_err(err)?;
    tx.execute(
        "INSERT INTO pomodoro_sessions (started_at, ended_at, duration_min, break_min, completed, focus_mode_used, label)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![started_at, ended_at, duration_min, break_min, completed, focus_mode_used, label],
    )
    .map_err(err)?;
    let id = tx.last_insert_rowid();
    let payload = json!({ "id": id, "duration_min": duration_min, "label": label, "completed": completed }).to_string();
    if completed {
        db::log_study_event(&tx, "pomodoro_completed", &payload).map_err(err)?;
    }
    if focus_mode_used {
        db::log_study_event(&tx, "focus_session_ended", &payload).map_err(err)?;
    }
    let row = tx
        .query_row(
            &format!("SELECT {SESSION_COLUMNS} FROM pomodoro_sessions WHERE id = ?1"),
            [id],
            session,
        )
        .map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(row)
}

pub fn delete_session(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM pomodoro_sessions WHERE id = ?1", [id])
        .map_err(err)?;
    Ok(())
}

/// Gün sınırları yerel saate göre.
pub fn stats(conn: &Connection) -> Result<PomodoroStats, String> {
    let mut stmt = conn
        .prepare(
            "WITH RECURSIVE days(n) AS (VALUES (6) UNION ALL SELECT n - 1 FROM days WHERE n > 0)
             SELECT date('now','localtime', '-' || n || ' days') AS day,
                    COALESCE(SUM(s.duration_min), 0), COALESCE(SUM(s.completed), 0)
             FROM days LEFT JOIN pomodoro_sessions s
               ON date(s.started_at,'localtime') = date('now','localtime', '-' || n || ' days')
             GROUP BY n ORDER BY day",
        )
        .map_err(err)?;
    let week: Vec<DayStat> = stmt
        .query_map([], |r| {
            Ok(DayStat { date: r.get(0)?, minutes: r.get(1)?, sessions: r.get(2)? })
        })
        .map_err(err)?
        .collect::<rusqlite::Result<_>>()
        .map_err(err)?;
    let focus_total = conn
        .query_row(
            "SELECT COUNT(*) FROM pomodoro_sessions WHERE completed = 1 AND focus_mode_used = 1",
            [],
            |r| r.get(0),
        )
        .map_err(err)?;
    // Seri: bugünden (henüz oturum yoksa dünden) geriye kesintisiz günler.
    let streak = conn
        .query_row(
            "WITH RECURSIVE done(d) AS (
                 SELECT DISTINCT date(started_at,'localtime') FROM pomodoro_sessions WHERE completed = 1
             ), run(d) AS (
                 SELECT MAX(d) FROM done
                 WHERE d IN (date('now','localtime'), date('now','localtime','-1 day'))
                 UNION ALL
                 SELECT date(run.d, '-1 day') FROM run WHERE date(run.d, '-1 day') IN (SELECT d FROM done)
             )
             SELECT COUNT(d) FROM run",
            [],
            |r| r.get(0),
        )
        .map_err(err)?;
    let today = week.last().ok_or("İstatistik okunamadı")?;
    Ok(PomodoroStats {
        today_minutes: today.minutes,
        today_sessions: today.sessions,
        focus_total,
        streak,
        week,
    })
}

pub fn list_rules(conn: &Connection) -> Result<Vec<FocusRule>, String> {
    let mut stmt = conn
        .prepare(&format!("SELECT {RULE_COLUMNS} FROM focus_rules ORDER BY rule_type, value"))
        .map_err(err)?;
    let rows = stmt.query_map([], rule).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

/// Aynı hedef tekrar eklenirse modu güncellenir ve etkinleşir.
pub fn create_rule(conn: &Connection, rule_type: &str, value: &str, mode: &str) -> Result<FocusRule, String> {
    let value = match rule_type {
        "site" => normalize_domain(value)?,
        "app" => normalize_app(value)?,
        _ => return Err("Geçersiz kural türü".into()),
    };
    if !matches!(mode, "allow" | "block") {
        return Err("Geçersiz kural modu".into());
    }
    conn.query_row(
        &format!(
            "INSERT INTO focus_rules (rule_type, value, mode) VALUES (?1, ?2, ?3)
             ON CONFLICT(rule_type, value) DO UPDATE SET mode = excluded.mode, enabled = 1
             RETURNING {RULE_COLUMNS}"
        ),
        params![rule_type, value, mode],
        rule,
    )
    .map_err(err)
}

pub fn toggle_rule(conn: &Connection, id: i64, enabled: bool) -> Result<FocusRule, String> {
    conn.query_row(
        &format!("UPDATE focus_rules SET enabled = ?2 WHERE id = ?1 RETURNING {RULE_COLUMNS}"),
        params![id, enabled],
        rule,
    )
    .map_err(err)
}

pub fn delete_rule(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM focus_rules WHERE id = ?1", [id])
        .map_err(err)?;
    Ok(())
}

/// Hazır engel listesini veritabanı başına bir kez ekler: kullanıcının aynı hedefli kuralı
/// ezilmez, silinen kural geri gelmez. v0.1.0 yedeği geri yüklenince de çağrılır.
pub fn seed_presets(conn: &Connection) -> Result<(), String> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    let first = tx
        .execute("INSERT OR IGNORE INTO app_settings (key, value) VALUES ('focus_presets_seeded', '1')", [])
        .map_err(err)?
        == 1;
    if first {
        for (rule_type, value) in PRESETS {
            tx.execute(
                "INSERT OR IGNORE INTO focus_rules (rule_type, value, mode) VALUES (?1, ?2, 'block')",
                [rule_type, value],
            )
            .map_err(err)?;
        }
    }
    tx.commit().map_err(err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::tests::temp_db;

    fn at(conn: &Connection, offset: &str) -> String {
        conn.query_row("SELECT strftime('%Y-%m-%dT%H:%M:%fZ','now', ?1)", [offset], |r| r.get(0))
            .unwrap()
    }

    #[test]
    fn sessions_crud_stats_and_events() {
        let (_tmp, conn) = temp_db();
        let empty = stats(&conn).unwrap();
        assert_eq!((empty.week.len(), empty.streak, empty.today_minutes), (7, 0, 0));

        let add = |offset: &str, min: i64, done: bool, focus: bool| {
            let t = at(&conn, offset);
            record_session(&conn, &t, &t, min, 5, done, focus, Some("  İntegral ")).unwrap()
        };
        let first = add("+0 days", 25, true, true);
        assert_eq!(first.label.as_deref(), Some("İntegral"));
        add("+0 days", 10, false, false);
        add("-1 days", 50, true, false);
        add("-3 days", 25, true, false); // -2 boş: seri burada kesilir
        add("-20 days", 25, true, false);

        let s = stats(&conn).unwrap();
        assert_eq!((s.today_minutes, s.today_sessions, s.streak, s.focus_total), (35, 1, 2, 1));
        assert_eq!(s.week.iter().map(|d| d.minutes).collect::<Vec<_>>(), [0, 0, 0, 25, 0, 50, 35]);

        let events = db::list_recent_study_events(&conn, 50).unwrap();
        let count = |t: &str| events.iter().filter(|e| e.event_type == t).count();
        assert_eq!((count("pomodoro_completed"), count("focus_session_ended")), (4, 1));

        assert_eq!(list_sessions(&conn, 100).unwrap().len(), 5);
        delete_session(&conn, first.id).unwrap();
        assert_eq!(list_sessions(&conn, 100).unwrap().len(), 4);
        let t = at(&conn, "+0 days");
        assert!(record_session(&conn, &t, &t, 0, 0, true, false, None).is_err());
        assert!(record_session(&conn, "bozuk", &t, 5, 0, true, false, None).is_err());
    }

    #[test]
    fn rules_are_normalized_and_upserted() {
        let (_tmp, conn) = temp_db();
        let r = create_rule(&conn, "site", "https://www.Wikipedia.org/wiki/X", "allow").unwrap();
        assert_eq!(r.value, "wikipedia.org");
        assert!(!toggle_rule(&conn, r.id, false).unwrap().enabled);
        let again = create_rule(&conn, "site", "wikipedia.org", "block").unwrap();
        assert_eq!((again.id, again.mode.as_str(), again.enabled), (r.id, "block", true));
        create_rule(&conn, "app", "/usr/bin/Okular", "allow").unwrap();
        assert!(create_rule(&conn, "site", "  ", "allow").is_err());
        assert!(create_rule(&conn, "site", "wikipedia.org", "deny").is_err());
        assert_eq!(list_rules(&conn).unwrap().len(), 2);
        delete_rule(&conn, r.id).unwrap();
        assert_eq!(list_rules(&conn).unwrap()[0].value, "okular");
    }

    #[test]
    fn presets_are_seeded_once_without_touching_user_rules() {
        let (_tmp, conn) = temp_db();
        let own = create_rule(&conn, "site", "youtube.com", "allow").unwrap();
        toggle_rule(&conn, own.id, false).unwrap();
        seed_presets(&conn).unwrap();
        let rules = list_rules(&conn).unwrap();
        assert_eq!(rules.len(), PRESETS.len());
        for r in &rules {
            // Değerler normalize edilmiş biçimde: kullanıcı elle eklerse çiftlenmez.
            let normal = if r.rule_type == "site" { normalize_domain(&r.value) } else { normalize_app(&r.value) };
            assert_eq!(normal.unwrap(), r.value);
            let expected = if r.id == own.id { ("allow", false) } else { ("block", true) };
            assert_eq!((r.mode.as_str(), r.enabled), expected, "{}", r.value);
        }
        // Silinen geri gelmez (sonraki açılış).
        for r in rules {
            delete_rule(&conn, r.id).unwrap();
        }
        seed_presets(&conn).unwrap();
        assert!(list_rules(&conn).unwrap().is_empty());
    }
}
