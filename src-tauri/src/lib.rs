mod backup;
mod books;
mod calendar;
mod commands;
mod db;
mod flashcards;
mod focus;
mod fsrs;
mod notebooks;
mod paths;
mod photon;
mod pomodoro;
mod remind;
mod school;
mod tasks;
mod tts;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{Manager, RunEvent};

/// Yalnız `tests/photudy_guard.rs` için.
#[doc(hidden)]
pub use focus::{AppPolicy, FocusManager, FocusOptions, RealSystem};
#[doc(hidden)]
pub use pomodoro::FocusRule;

/// SIGTERM/SIGINT/SIGHUP (oturum kapatma, `kill`) da odak modunu geri alarak çıksın.
static QUIT: AtomicBool = AtomicBool::new(false);

extern "C" fn on_signal(_: libc::c_int) {
    QUIT.store(true, Ordering::SeqCst);
}

/// Çıkışta WAL'ı ana dosyaya aktar: veri yalnız `-wal` dosyasında kalmasın.
fn checkpoint(conn: &rusqlite::Connection) {
    match conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |r| r.get::<_, i64>(0)) {
        Ok(0) => {}
        Ok(_) => eprintln!("WAL aktarılamadı: veritabanı meşgul"),
        Err(e) => eprintln!("WAL aktarılamadı: {e}"),
    }
}

fn recover_focus(focus: &FocusManager) {
    if let Err(e) = focus.recover() {
        eprintln!("odak kurtarma: {e}");
    }
}

pub fn run() {
    // Çökme bekçisi kipi: pencere/Tauri/veritabanı açılmaz.
    let mut args = std::env::args_os().skip(1);
    let mode = args.next();
    if mode.as_deref().is_some_and(|a| a == focus::GUARD_ARG) {
        if let Some(failsafe) = args.next() {
            focus::guard(failsafe.into());
        }
        return;
    }
    // Zamanlayıcının penceresiz hatırlatma kipi.
    if mode.is_some_and(|a| a == remind::REMIND_ARG) {
        match paths::default_base() {
            Ok(base) => {
                let paths = paths::AppPaths::new(base);
                // Odak sürerken güç kesildiyse sistem proxy'si ölü porta bakar: oturum açılışında geri al.
                // Canlı bir Photudy'nin oturumuna dokunmaz.
                recover_focus(&focus::FocusManager::new(Arc::new(focus::RealSystem), paths.failsafe()));
                remind::run(&paths)
            }
            Err(e) => eprintln!("hatırlatma: {e}"),
        }
        return;
    }
    tauri::Builder::default()
        // Yalnız Rust tarafından kullanılır; JS izni verilmez (`capabilities`).
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let paths = paths::AppPaths::new(paths::default_base()?);
            paths.ensure()?;
            let focus = focus::FocusManager::new(Arc::new(focus::RealSystem), paths.failsafe());
            // Önceki çalışma çöktüyse DND/proxy/duraklatılan süreçleri geri al.
            recover_focus(&focus);
            if let Err(e) = backup::recover(&paths) {
                eprintln!("yarım geri yükleme: {e}");
            }
            app.manage(focus);
            let handle = app.handle().clone();
            for signal in [libc::SIGTERM, libc::SIGINT, libc::SIGHUP] {
                unsafe { libc::signal(signal, on_signal as *const () as libc::sighandler_t) };
            }
            std::thread::spawn(move || {
                while !QUIT.load(Ordering::SeqCst) {
                    std::thread::sleep(Duration::from_millis(300));
                }
                handle.exit(0);
            });
            let conn = db::open(&paths.db)?;
            if let Err(e) = pomodoro::seed_presets(&conn) {
                eprintln!("hazır engel listesi eklenemedi: {e}");
            }
            let reminders = remind::enabled(&conn);
            std::thread::spawn(move || remind::sync(reminders));
            app.manage(commands::AppState {
                db: Mutex::new(conn),
                paths,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::health_check,
            commands::get_app_paths,
            commands::get_settings,
            commands::set_setting,
            commands::log_study_event,
            commands::list_recent_study_events,
            commands::list_calendar_events,
            commands::create_calendar_event,
            commands::update_calendar_event,
            commands::delete_calendar_event,
            commands::list_daily_tasks,
            commands::create_daily_task,
            commands::update_daily_task,
            commands::toggle_task_complete,
            commands::update_task_progress,
            commands::reorder_tasks,
            commands::list_completed_history,
            commands::delete_daily_task,
            commands::list_books,
            commands::import_book_pdf,
            commands::book_pdf_size,
            commands::read_book_pdf_range,
            commands::update_book_meta,
            commands::update_book_progress,
            commands::update_book_bookmarks,
            commands::delete_book,
            commands::set_book_notebook_page,
            commands::list_book_annotations,
            commands::create_book_annotation,
            commands::update_book_annotation,
            commands::delete_book_annotation,
            commands::list_notebooks,
            commands::create_notebook,
            commands::update_notebook,
            commands::delete_notebook,
            commands::list_notebook_pages,
            commands::create_notebook_page,
            commands::update_notebook_page,
            commands::delete_notebook_page,
            commands::list_decks,
            commands::create_deck,
            commands::update_deck,
            commands::delete_deck,
            commands::list_cards,
            commands::create_card,
            commands::bulk_create_cards,
            commands::update_card,
            commands::delete_card,
            commands::get_study_queue,
            commands::submit_card_review,
            commands::complete_flashcard_session,
            commands::get_tts_status,
            commands::import_tts_model,
            commands::synthesize_tts,
            commands::list_pomodoro_sessions,
            commands::get_pomodoro_stats,
            commands::record_pomodoro_session,
            commands::delete_pomodoro_session,
            commands::list_focus_rules,
            commands::create_focus_rule,
            commands::toggle_focus_rule,
            commands::delete_focus_rule,
            commands::get_focus_status,
            commands::start_focus_mode,
            commands::stop_focus_mode,
            commands::list_running_user_apps,
            commands::get_reminder_status,
            commands::set_reminders_enabled,
            commands::recover_focus_failsafe,
            commands::get_photon_context,
            commands::log_photon_mood,
            commands::mark_photon_micro_action_done,
            commands::get_school_profile,
            commands::save_school_profile,
            commands::list_school_links,
            commands::create_school_link,
            commands::update_school_link,
            commands::reorder_school_links,
            commands::delete_school_link,
            commands::open_external_url,
            commands::apply_school_template,
            commands::list_school_photos,
            commands::import_school_photo,
            commands::read_school_photo,
            commands::update_school_photo_caption,
            commands::delete_school_photo,
            commands::add_photon_messages,
            commands::list_photon_messages,
            commands::pick_backup_target,
            commands::export_backup,
            commands::pick_backup_file,
            commands::import_backup,
        ])
        .build(tauri::generate_context!())
        .expect("Photudy başlatılamadı")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                if let Err(e) = app.state::<focus::FocusManager>().stop() {
                    eprintln!("odak modu geri alınamadı: {e}");
                }
                if let Some(state) = app.try_state::<commands::AppState>() {
                    checkpoint(&state.db.lock().unwrap_or_else(|e| e.into_inner()));
                }
            }
        });
}

#[cfg(test)]
mod tests {
    #[test]
    fn checkpoint_empties_wal() {
        let dir = std::env::temp_dir().join(format!("photudy-wal-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("t.db");
        let conn = crate::db::open(&path).unwrap();
        let wal = dir.join("t.db-wal");
        assert!(std::fs::metadata(&wal).unwrap().len() > 0);
        super::checkpoint(&conn);
        assert_eq!(std::fs::metadata(&wal).unwrap().len(), 0);
        drop(conn);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
