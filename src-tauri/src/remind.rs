//! 09:00 / 14:00 / 20:00 hatırlatmaları: `photudy --remind` (penceresiz) ve systemd kullanıcı zamanlayıcısı.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;
use std::{env, fs, thread};

use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::db::{self, err};
use crate::focus::{self, escape, RealSystem, System};
use crate::paths::AppPaths;
use crate::tasks;

pub const REMIND_ARG: &str = "--remind";
pub const ENABLED_KEY: &str = "reminders_enabled";
const LAST_KEY: &str = "reminder_last";
const SLOTS: [u32; 3] = [9, 14, 20];
const SHOWN: usize = 6;
const SERVICE: &str = "photudy-remind.service";
const TIMER: &str = "photudy-remind.timer";

/// Arayüzün `app_settings.native_texts` içine yazdığı etkin dil metinleri; yoksa İngilizce.
#[derive(Debug, Clone, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Texts {
    pub lang: String,
    pub dir: String,
    pub remind9: String,
    pub remind14: String,
    pub remind20: String,
    pub block_title: String,
    /// `{host}` engellenen alan adı.
    pub block_body: String,
    pub block_hint: String,
}

impl Default for Texts {
    fn default() -> Self {
        Self {
            lang: "en".into(),
            dir: "ltr".into(),
            remind9: "Today's tasks".into(),
            remind14: "Tasks still waiting".into(),
            remind20: "Last call for today".into(),
            block_title: "Photudy Focus Block".into(),
            block_body: "{host} is not allowed during focus mode.".into(),
            block_hint: "Back to studying; this site can wait for your break.".into(),
        }
    }
}

fn setting(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row("SELECT value FROM app_settings WHERE key = ?1", [key], |r| r.get(0))
        .optional()
        .ok()
        .flatten()
}

pub fn texts(conn: &Connection) -> Texts {
    setting(conn, "native_texts").and_then(|j| serde_json::from_str(&j).ok()).unwrap_or_default()
}

pub fn enabled(conn: &Connection) -> bool {
    setting(conn, ENABLED_KEY).as_deref() != Some("0")
}

// ---------------------------------------------------------------- bildirim

#[derive(Debug, PartialEq)]
struct Notice {
    /// "YYYY-MM-DDTHH": gün + dilim.
    key: String,
    title: String,
    body: String,
}

/// `now`: yerel "YYYY-MM-DDTHH:MM". Gönderilecek bir şey yoksa `None`.
/// Kaçan dilimler birikmez: yalnız son geçen dilim bildirilir.
fn pending(conn: &Connection, now: &str) -> Result<Option<Notice>, String> {
    let (Some(today), Some(hour)) = (now.get(..10), now.get(11..13).and_then(|h| h.parse::<u32>().ok())) else {
        return Err("Geçersiz tarih".into());
    };
    let Some(slot) = SLOTS.into_iter().rev().find(|s| hour >= *s) else { return Ok(None) };
    let key = format!("{today}T{slot:02}");
    if !enabled(conn) || setting(conn, LAST_KEY).as_deref() == Some(key.as_str()) {
        return Ok(None);
    }
    let open: Vec<_> = tasks::list(conn, today)?.into_iter().filter(|t| !t.completed).collect();
    if open.is_empty() {
        return Ok(None);
    }
    let mut lines: Vec<String> = open
        .iter()
        .take(SHOWN)
        .map(|t| {
            let time = t.event_time.as_deref().map(|h| format!("{h} ")).unwrap_or_default();
            // KDE gövdede işaretleme yorumlar.
            escape(&format!("• {time}{}", t.title))
        })
        .collect();
    if open.len() > SHOWN {
        lines.push(format!("+{}", open.len() - SHOWN));
    }
    let t = texts(conn);
    let title = match slot {
        9 => t.remind9,
        14 => t.remind14,
        _ => t.remind20,
    };
    Ok(Some(Notice { key, title, body: lines.join("\n") }))
}

fn notify(title: &str, body: &str) -> zbus::Result<()> {
    const NAME: &str = "org.freedesktop.Notifications";
    let conn = zbus::blocking::Connection::session()?;
    let hints = HashMap::from([("desktop-entry", zbus::zvariant::Value::from("photudy"))]);
    let actions: [&str; 0] = [];
    conn.call_method(
        Some(NAME),
        "/org/freedesktop/Notifications",
        Some(NAME),
        "Notify",
        &("Photudy", 0u32, "photudy", title, body, &actions[..], hints, 0i32),
    )?;
    Ok(())
}

/// Sırası gelen hatırlatmayı gönderir; odak modunda bekletir (`stop_focus_mode` yeniden çağırır).
fn deliver(
    conn: &Connection,
    now: &str,
    focused: bool,
    mut send: impl FnMut(&str, &str) -> Result<(), String>,
) -> Result<(), String> {
    if focused {
        return Ok(());
    }
    let Some(notice) = pending(conn, now)? else { return Ok(()) };
    send(&notice.title, &notice.body)?;
    db::set_setting(conn, LAST_KEY, &notice.key).map_err(err)
}

/// Veritabanı yoksa hiçbir şey oluşturmaz.
pub fn run(paths: &AppPaths) {
    if !paths.db.is_file() {
        return;
    }
    let result = db::open(&paths.db).map_err(err).and_then(|conn| {
        let now: String = conn
            .query_row("SELECT strftime('%Y-%m-%dT%H:%M','now','localtime')", [], |r| r.get(0))
            .map_err(err)?;
        let focused = focus::active_elsewhere(&RealSystem, &paths.failsafe());
        deliver(&conn, &now, focused, |title, body| {
            // Oturum açılışında bildirim sunucusu gecikebilir: 5 sn arayla 2 dk.
            let mut result = notify(title, body);
            for _ in 0..24 {
                if result.is_ok() {
                    break;
                }
                thread::sleep(Duration::from_secs(5));
                result = notify(title, body);
            }
            result.map_err(|e| e.to_string())
        })
    });
    if let Err(e) = result {
        eprintln!("hatırlatma: {e}");
    }
}

// ---------------------------------------------------------------- systemd

#[derive(Debug, Serialize, PartialEq)]
pub struct ReminderStatus {
    pub supported: bool,
    pub enabled: bool,
    pub active: bool,
}

type Ctl<'a> = &'a dyn Fn(&[&str]) -> Result<String, String>;

fn systemctl(args: &[&str]) -> Result<String, String> {
    RealSystem.run("systemctl", &[&["--user"], args].concat())
}

fn unit_dir() -> Option<PathBuf> {
    let absolute = |key: &str| env::var_os(key).map(PathBuf::from).filter(|p| p.is_absolute());
    absolute("XDG_CONFIG_HOME")
        .or_else(|| absolute("HOME").map(|h| h.join(".config")))
        .map(|p| p.join("systemd/user"))
}

fn units(exe: &str) -> [(&'static str, String); 2] {
    // Tırnak/ters bölü içeren yolu systemd zaten reddeder; yalnız `%` kaçışı gerekir.
    let exe = exe.replace('%', "%%");
    let calendar: String = SLOTS.iter().map(|h| format!("OnCalendar=*-*-* {h:02}:00:00\n")).collect();
    // `OnStartupSec`: oturum açılışında da çalışır; güç kesintisinde açık kalan odak ayarları geri alınır (`lib.rs`).
    [
        (SERVICE, format!("[Unit]\nDescription=Photudy reminder\n\n[Service]\nType=oneshot\nExecStart=\"{exe}\" {REMIND_ARG}\n")),
        (
            TIMER,
            format!(
                "[Unit]\nDescription=Photudy reminders\n\n[Timer]\n{calendar}Persistent=true\nAccuracySec=1s\n\
                 OnStartupSec=1s\n\n\
                 [Install]\nWantedBy=timers.target\n"
            ),
        ),
    ]
}

/// Birimleri ayara uydurur. systemd yoksa kurmaz.
fn apply(ctl: Ctl, dir: &Path, exe: &str, enabled: bool) -> Result<(), String> {
    let io = |e: std::io::Error| e.to_string();
    let supported = ctl(&["show-environment"]).is_ok();
    if !enabled {
        if !units(exe).iter().any(|(name, _)| dir.join(name).exists()) {
            return Ok(());
        }
        let _ = ctl(&["disable", "--now", TIMER]);
        for (name, _) in units(exe) {
            match fs::remove_file(dir.join(name)) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(io(e)),
                _ => {}
            }
        }
        let _ = ctl(&["daemon-reload"]);
        return Ok(());
    }
    if !supported {
        return Ok(());
    }
    fs::create_dir_all(dir).map_err(io)?;
    let mut changed = false;
    for (name, text) in units(exe) {
        let path = dir.join(name);
        if fs::read_to_string(&path).ok().as_deref() != Some(text.as_str()) {
            fs::write(&path, text).map_err(io)?;
            changed = true;
        }
    }
    if changed {
        ctl(&["daemon-reload"])?;
    }
    if changed || ctl(&["is-enabled", TIMER]).is_err() {
        ctl(&["enable", "--now", TIMER])?;
    }
    Ok(())
}

fn status_with(ctl: Ctl, enabled: bool) -> ReminderStatus {
    let supported = ctl(&["show-environment"]).is_ok();
    ReminderStatus { supported, enabled, active: supported && ctl(&["is-active", TIMER]).is_ok() }
}

pub fn status(enabled: bool) -> ReminderStatus {
    status_with(&systemctl, enabled)
}

pub fn sync(enabled: bool) {
    // Geliştirme/test derlemesi kullanıcının gerçek birimlerine dokunmaz.
    if cfg!(debug_assertions) {
        return;
    }
    let (Some(dir), Ok(exe)) = (unit_dir(), env::current_exe()) else { return };
    let Some(exe) = exe.to_str() else { return };
    // Çalışırken güncellenen ikilinin yolu " (deleted)" ile biter.
    if let Err(e) = apply(&systemctl, &dir, exe.trim_end_matches(" (deleted)"), enabled) {
        eprintln!("hatırlatma zamanlayıcısı: {e}");
    }
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use super::*;

    const DAY: &str = "2026-03-10";

    fn at(time: &str) -> String {
        format!("{DAY}T{time}")
    }

    /// Gönderilen bildirimleri toplar.
    fn tick(conn: &Connection, now: &str, focused: bool) -> Option<(String, String)> {
        let mut sent = None;
        deliver(conn, now, focused, |t, b| {
            sent = Some((t.to_string(), b.to_string()));
            Ok(())
        })
        .unwrap();
        sent
    }

    #[test]
    fn slots_send_once_until_done() {
        let (_tmp, conn) = db::tests::temp_db();
        let task = tasks::create(&conn, DAY, "Fizik <b> & ödev", 1).unwrap();
        assert_eq!(tick(&conn, &at("08:59"), false), None);
        let (title, body) = tick(&conn, &at("09:00"), false).unwrap();
        assert_eq!((title.as_str(), body.as_str()), ("Today's tasks", "• Fizik &lt;b&gt; &amp; ödev"));
        assert_eq!(tick(&conn, &at("09:00"), false), None);
        assert_eq!(tick(&conn, &at("13:59"), false), None);
        assert_eq!(tick(&conn, &at("14:00"), false).unwrap().0, "Tasks still waiting");
        assert_eq!(tick(&conn, &at("20:00"), false).unwrap().0, "Last call for today");
        assert_eq!(tick(&conn, &at("23:59"), false), None);
        // Gece yarısı sonrası: yeni günün ilk dilimi henüz gelmedi.
        assert_eq!(tick(&conn, "2026-03-11T00:30", false), None);
        // Tamamlanınca susar.
        tasks::toggle_complete(&conn, task.id, true).unwrap();
        db::set_setting(&conn, LAST_KEY, "").unwrap();
        assert_eq!(tick(&conn, &at("20:00"), false), None);
    }

    #[test]
    fn missed_slot_focus_and_disabled() {
        let (_tmp, conn) = db::tests::temp_db();
        assert_eq!(tick(&conn, &at("14:00"), false), None); // görev yok
        tasks::create(&conn, DAY, "a", 1).unwrap();
        // 09:00 kaçtı, bilgisayar 13:59'da açıldı: tek bildirim.
        assert_eq!(tick(&conn, &at("13:59"), false).unwrap().0, "Today's tasks");
        assert_eq!(tick(&conn, &at("13:59"), false), None);
        // Odakta bekler, bitince gider.
        assert_eq!(tick(&conn, &at("14:00"), true), None);
        assert_eq!(tick(&conn, &at("15:10"), false).unwrap().0, "Tasks still waiting");
        db::set_setting(&conn, ENABLED_KEY, "0").unwrap();
        assert_eq!(tick(&conn, &at("20:00"), false), None);
    }

    #[test]
    fn failed_send_is_retried_next_time() {
        let (_tmp, conn) = db::tests::temp_db();
        tasks::create(&conn, DAY, "a", 1).unwrap();
        assert!(deliver(&conn, &at("09:00"), false, |_, _| Err("yok".into())).is_err());
        assert!(tick(&conn, &at("09:01"), false).is_some());
    }

    #[test]
    fn body_lists_six_with_time_and_uses_native_texts() {
        let (_tmp, conn) = db::tests::temp_db();
        let event = crate::calendar::EventInput {
            title: "Sınav".into(),
            event_type: "exam".into(),
            subject: None,
            start_at: at("10:30"),
            end_at: None,
            color: None,
            notes: None,
        };
        crate::calendar::create(&conn, event).unwrap();
        for i in 0..7 {
            tasks::create(&conn, DAY, &format!("g{i}"), 2).unwrap();
        }
        db::set_setting(&conn, "native_texts", r#"{"lang":"tr","remind9":"Bugünün işleri"}"#).unwrap();
        let (title, body) = tick(&conn, &at("09:00"), false).unwrap();
        assert_eq!(title, "Bugünün işleri");
        let lines: Vec<&str> = body.lines().collect();
        assert_eq!(lines, ["• 10:30 Sınav", "• g0", "• g1", "• g2", "• g3", "• g4", "+2"]);
        assert_eq!(texts(&conn).remind14, "Tasks still waiting"); // eksik alan İngilizce
        db::set_setting(&conn, "native_texts", "bozuk").unwrap();
        assert_eq!(texts(&conn).lang, "en");
    }

    #[test]
    fn run_without_database_creates_nothing() {
        let tmp = tempfile::tempdir().unwrap();
        run(&AppPaths::new(tmp.path().join("photudy")));
        assert!(!tmp.path().join("photudy").exists());
    }

    #[test]
    fn units_install_update_and_remove() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("systemd/user");
        let log = RefCell::new(Vec::new());
        let enabled = RefCell::new(false);
        let ctl = |args: &[&str]| -> Result<String, String> {
            log.borrow_mut().push(args.join(" "));
            match args[0] {
                "enable" => *enabled.borrow_mut() = true,
                "disable" => *enabled.borrow_mut() = false,
                "is-enabled" | "is-active" if !*enabled.borrow() => return Err("hayır".into()),
                _ => {}
            }
            Ok(String::new())
        };
        let take = || log.borrow_mut().split_off(0).join("; ");
        apply(&ctl, &dir, "/opt/a b/photudy", true).unwrap();
        assert_eq!(take(), "show-environment; daemon-reload; enable --now photudy-remind.timer");
        let service = fs::read_to_string(dir.join(SERVICE)).unwrap();
        assert!(service.contains("ExecStart=\"/opt/a b/photudy\" --remind\n"));
        apply(&ctl, &dir, "/opt/a b/photudy", true).unwrap();
        assert_eq!(take(), "show-environment; is-enabled photudy-remind.timer"); // değişmedi
        assert_eq!(status_with(&ctl, true), ReminderStatus { supported: true, enabled: true, active: true });
        take();
        apply(&ctl, &dir, "/opt/a b/photudy", false).unwrap();
        assert_eq!(take(), "show-environment; disable --now photudy-remind.timer; daemon-reload");
        assert!(!dir.join(SERVICE).exists() && !dir.join(TIMER).exists());

        // systemd yok: hata değil, dosya yazılmaz.
        let none = |_: &[&str]| -> Result<String, String> { Err("yok".into()) };
        apply(&none, &dir, "/x", true).unwrap();
        assert!(!dir.join(SERVICE).exists());
        assert_eq!(status_with(&none, true), ReminderStatus { supported: false, enabled: true, active: false });
    }

    /// Üretilen birimler gerçek `systemd-analyze` ile doğrulanır (yoksa atlanır).
    #[test]
    fn systemd_accepts_units() {
        let tmp = tempfile::tempdir().unwrap();
        let exe = tmp.path().join("a %b $c/photudy");
        fs::create_dir_all(exe.parent().unwrap()).unwrap();
        fs::copy("/bin/true", &exe).unwrap();
        for (name, text) in units(exe.to_str().unwrap()) {
            fs::write(tmp.path().join(name), text).unwrap();
        }
        let verify = std::process::Command::new("systemd-analyze")
            .args(["--user", "verify"])
            .args([tmp.path().join(SERVICE), tmp.path().join(TIMER)])
            .output();
        let Ok(out) = verify else { return };
        let text = String::from_utf8_lossy(&out.stderr);
        assert!(out.status.success() && !text.contains("photudy-remind"), "{text}");
        for slot in SLOTS {
            let spec = format!("*-*-* {slot:02}:00:00");
            assert!(std::process::Command::new("systemd-analyze").args(["calendar", &spec]).output().unwrap().status.success());
        }
    }
}
