use std::collections::BTreeMap;
use std::sync::{Mutex, MutexGuard};

use percent_encoding::percent_decode_str;
use rusqlite::Connection;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::{DialogExt, FilePath};

use crate::backup::{self, BackupSummary, Exported};
use crate::books::{self, Book, BookAnnotation};
use crate::calendar::{self, CalendarEvent, EventInput};
use crate::db::{self, err, Health, StudyEvent};
use crate::flashcards::{self, Card, CardText, Deck, StudyCard};
use crate::focus::{AppPolicy, FocusManager, FocusOptions, FocusStatus, RunningApp};
use crate::notebooks::{self, Notebook, NotebookPage};
use crate::paths::AppPaths;
use crate::photon::{self, MoodLog, NewMessage, PhotonContext, PhotonMessage};
use crate::pomodoro::{self, FocusRule, PomodoroSession, PomodoroStats};
use crate::remind;
use crate::school::{self, SchoolLink, SchoolPhoto, SchoolProfile};
use crate::tasks::{self, DailyTask};
use crate::tts::{self, TtsResult, TtsStatus};

pub struct AppState {
    pub db: Mutex<Connection>,
    pub paths: AppPaths,
}

impl AppState {
    fn conn(&self) -> Result<MutexGuard<'_, Connection>, String> {
        self.db.lock().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn health_check(state: State<'_, AppState>) -> Result<Health, String> {
    db::health(&*state.conn()?).map_err(err)
}

#[tauri::command]
pub fn get_app_paths(state: State<'_, AppState>) -> AppPaths {
    state.paths.clone()
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<BTreeMap<String, String>, String> {
    db::get_settings(&*state.conn()?).map_err(err)
}

#[tauri::command]
pub fn set_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    db::set_setting(&*state.conn()?, &key, &value).map_err(err)
}

#[tauri::command]
pub fn log_study_event(
    state: State<'_, AppState>,
    event_type: String,
    payload: serde_json::Value,
) -> Result<i64, String> {
    db::log_study_event(&*state.conn()?, &event_type, &payload.to_string()).map_err(err)
}

#[tauri::command]
pub fn list_recent_study_events(
    state: State<'_, AppState>,
    limit: u32,
) -> Result<Vec<StudyEvent>, String> {
    db::list_recent_study_events(&*state.conn()?, limit.min(500)).map_err(err)
}

#[tauri::command]
pub fn list_calendar_events(
    state: State<'_, AppState>,
    from: Option<String>,
    to: Option<String>,
    event_type: Option<String>,
) -> Result<Vec<CalendarEvent>, String> {
    calendar::list(&*state.conn()?, from.as_deref(), to.as_deref(), event_type.as_deref())
}

#[tauri::command]
pub fn create_calendar_event(
    state: State<'_, AppState>,
    input: EventInput,
) -> Result<CalendarEvent, String> {
    calendar::create(&*state.conn()?, input)
}

#[tauri::command]
pub fn update_calendar_event(
    state: State<'_, AppState>,
    id: i64,
    input: EventInput,
) -> Result<CalendarEvent, String> {
    calendar::update(&*state.conn()?, id, input)
}

#[tauri::command]
pub fn delete_calendar_event(
    state: State<'_, AppState>,
    id: i64,
) -> Result<(), String> {
    calendar::delete(&*state.conn()?, id)
}

#[tauri::command]
pub fn list_daily_tasks(
    state: State<'_, AppState>,
    task_date: String,
) -> Result<Vec<DailyTask>, String> {
    tasks::list(&*state.conn()?, &task_date)
}

#[tauri::command]
pub fn create_daily_task(
    state: State<'_, AppState>,
    task_date: String,
    title: String,
    priority: i64,
) -> Result<DailyTask, String> {
    tasks::create(&*state.conn()?, &task_date, &title, priority)
}

#[tauri::command]
pub fn update_daily_task(
    state: State<'_, AppState>,
    id: i64,
    title: String,
    priority: i64,
    task_date: String,
) -> Result<DailyTask, String> {
    tasks::update(&*state.conn()?, id, &title, priority, &task_date)
}

#[tauri::command]
pub fn toggle_task_complete(
    state: State<'_, AppState>,
    id: i64,
    completed: bool,
) -> Result<DailyTask, String> {
    tasks::toggle_complete(&*state.conn()?, id, completed)
}

#[tauri::command]
pub fn update_task_progress(
    state: State<'_, AppState>,
    id: i64,
    progress_pct: i32,
    progress_note: String,
) -> Result<DailyTask, String> {
    tasks::update_progress(&*state.conn()?, id, progress_pct, &progress_note)
}

#[tauri::command]
pub fn reorder_tasks(
    state: State<'_, AppState>,
    task_date: String,
    ordered_ids: Vec<i64>,
) -> Result<(), String> {
    tasks::reorder(&*state.conn()?, &task_date, &ordered_ids)
}

#[tauri::command]
pub fn list_completed_history(
    state: State<'_, AppState>,
    query: Option<String>,
    limit: Option<i64>,
) -> Result<Vec<DailyTask>, String> {
    tasks::completed_history(&*state.conn()?, query.as_deref(), limit)
}

#[tauri::command]
pub fn delete_daily_task(
    state: State<'_, AppState>,
    id: i64,
) -> Result<(), String> {
    tasks::delete(&*state.conn()?, id)
}

#[tauri::command]
pub fn list_books(state: State<'_, AppState>, subject: Option<String>) -> Result<Vec<Book>, String> {
    books::list(&*state.conn()?, subject.as_deref())
}

/// PDF baytları ham gövde olarak gelir (JSON sayı dizisi büyük kitaplarda belleği patlatır);
/// diğer alanlar `x-book` başlığında yüzde-kodlu JSON.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportMeta {
    title: String,
    subject: String,
    filename: String,
    total_pages: i64,
}

#[tauri::command]
pub fn import_book_pdf(state: State<'_, AppState>, request: Request<'_>) -> Result<Book, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("PDF verisi alınamadı".into());
    };
    let header = request
        .headers()
        .get("x-book")
        .and_then(|v| v.to_str().ok())
        .ok_or("Kitap bilgisi eksik")?;
    let json = percent_decode_str(header).decode_utf8().map_err(|e| e.to_string())?;
    let m: ImportMeta = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    books::import(&*state.conn()?, &state.paths.pdfs, &m.title, &m.subject, &m.filename, bytes, m.total_pages)
}

#[tauri::command]
pub fn book_pdf_size(state: State<'_, AppState>, id: i64) -> Result<u64, String> {
    let path = books::pdf_path(&*state.conn()?, &state.paths.pdfs, id)?;
    books::pdf_size(&path)
}

/// Frontend'e `ArrayBuffer` olarak döner. `async`: okuma arayüz iş parçacığında olmasın.
#[tauri::command(async)]
pub fn read_book_pdf_range(state: State<'_, AppState>, id: i64, begin: u64, end: u64) -> Result<Response, String> {
    // Kilit bu satırın sonunda bırakılır.
    let path = books::pdf_path(&*state.conn()?, &state.paths.pdfs, id)?;
    books::read_range(&path, begin, end).map(Response::new)
}

#[tauri::command]
pub fn update_book_meta(state: State<'_, AppState>, id: i64, title: String, subject: String) -> Result<Book, String> {
    books::update_meta(&*state.conn()?, id, &title, &subject)
}

#[tauri::command]
pub fn update_book_progress(state: State<'_, AppState>, id: i64, last_page: i64, total_pages: Option<i64>) -> Result<Book, String> {
    books::update_progress(&*state.conn()?, id, last_page, total_pages)
}

#[tauri::command]
pub fn update_book_bookmarks(state: State<'_, AppState>, id: i64, bookmarks_json: String) -> Result<Book, String> {
    books::update_bookmarks(&*state.conn()?, id, &bookmarks_json)
}

#[tauri::command]
pub fn delete_book(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    books::delete(&*state.conn()?, &state.paths.pdfs, id)
}

#[tauri::command]
pub fn set_book_notebook_page(state: State<'_, AppState>, book_id: i64, page_id: Option<i64>) -> Result<(), String> {
    books::set_notebook_page(&*state.conn()?, book_id, page_id)
}

#[tauri::command]
pub fn list_book_annotations(state: State<'_, AppState>, book_id: i64) -> Result<Vec<BookAnnotation>, String> {
    books::list_annotations(&*state.conn()?, book_id)
}

#[tauri::command]
pub fn create_book_annotation(state: State<'_, AppState>, book_id: i64, page: i64, kind: String, color: String, rects_json: String, text: String) -> Result<BookAnnotation, String> {
    books::create_annotation(&*state.conn()?, book_id, page, &kind, &color, &rects_json, &text)
}

#[tauri::command]
pub fn update_book_annotation(state: State<'_, AppState>, id: i64, color: String, rects_json: String, text: String) -> Result<BookAnnotation, String> {
    books::update_annotation(&*state.conn()?, id, &color, &rects_json, &text)
}

#[tauri::command]
pub fn delete_book_annotation(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    books::delete_annotation(&*state.conn()?, id)
}

#[tauri::command]
pub fn list_notebooks(state: State<'_, AppState>) -> Result<Vec<Notebook>, String> {
    notebooks::list(&*state.conn()?)
}

#[tauri::command]
pub fn create_notebook(state: State<'_, AppState>, title: String, subject: String, color: String) -> Result<Notebook, String> {
    notebooks::create(&*state.conn()?, &title, &subject, &color)
}

#[tauri::command]
pub fn update_notebook(state: State<'_, AppState>, id: i64, title: String, subject: String, color: String) -> Result<Notebook, String> {
    notebooks::update(&*state.conn()?, id, &title, &subject, &color)
}

#[tauri::command]
pub fn delete_notebook(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    notebooks::delete(&*state.conn()?, id)
}

#[tauri::command]
pub fn list_notebook_pages(state: State<'_, AppState>, notebook_id: i64) -> Result<Vec<NotebookPage>, String> {
    notebooks::list_pages(&*state.conn()?, notebook_id)
}

#[tauri::command]
pub fn create_notebook_page(state: State<'_, AppState>, notebook_id: i64, title: String) -> Result<NotebookPage, String> {
    notebooks::create_page(&*state.conn()?, notebook_id, &title)
}

#[tauri::command]
pub fn update_notebook_page(state: State<'_, AppState>, id: i64, title: String, content_json: String) -> Result<NotebookPage, String> {
    notebooks::update_page(&*state.conn()?, id, &title, &content_json)
}

#[tauri::command]
pub fn delete_notebook_page(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    notebooks::delete_page(&*state.conn()?, id)
}

#[tauri::command]
pub fn list_decks(state: State<'_, AppState>) -> Result<Vec<Deck>, String> {
    flashcards::list_decks(&*state.conn()?)
}

#[tauri::command]
pub fn create_deck(state: State<'_, AppState>, name: String, description: String, language_code: Option<String>, card_theme: String) -> Result<Deck, String> {
    flashcards::create_deck(&*state.conn()?, &name, &description, language_code.as_deref(), &card_theme)
}

#[tauri::command]
pub fn update_deck(state: State<'_, AppState>, id: i64, name: String, description: String, language_code: Option<String>, card_theme: String) -> Result<Deck, String> {
    flashcards::update_deck(&*state.conn()?, id, &name, &description, language_code.as_deref(), &card_theme)
}

#[tauri::command]
pub fn delete_deck(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    flashcards::delete_deck(&*state.conn()?, id)
}

#[tauri::command]
pub fn list_cards(state: State<'_, AppState>, deck_id: i64) -> Result<Vec<Card>, String> {
    flashcards::list_cards(&*state.conn()?, deck_id)
}

#[tauri::command]
pub fn create_card(state: State<'_, AppState>, deck_id: i64, front: String, back: String, front_lang: Option<String>, back_lang: Option<String>) -> Result<Card, String> {
    flashcards::create_card(&*state.conn()?, deck_id, &front, &back, front_lang.as_deref(), back_lang.as_deref())
}

#[tauri::command]
pub fn bulk_create_cards(state: State<'_, AppState>, deck_id: i64, items: Vec<CardText>) -> Result<usize, String> {
    flashcards::bulk_create_cards(&*state.conn()?, deck_id, &items)
}

#[tauri::command]
pub fn update_card(state: State<'_, AppState>, id: i64, front: String, back: String, front_lang: Option<String>, back_lang: Option<String>) -> Result<Card, String> {
    flashcards::update_card(&*state.conn()?, id, &front, &back, front_lang.as_deref(), back_lang.as_deref())
}

#[tauri::command]
pub fn delete_card(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    flashcards::delete_card(&*state.conn()?, id)
}

#[tauri::command]
pub fn get_study_queue(state: State<'_, AppState>, deck_id: i64, include_all: Option<bool>) -> Result<Vec<StudyCard>, String> {
    flashcards::study_queue(&*state.conn()?, deck_id, include_all.unwrap_or(false))
}

#[tauri::command]
pub fn submit_card_review(state: State<'_, AppState>, card_id: i64, rating: u8, elapsed_ms: i64, practice_only: Option<bool>) -> Result<StudyCard, String> {
    flashcards::submit_review(&*state.conn()?, card_id, rating, elapsed_ms, practice_only.unwrap_or(false))
}

#[tauri::command]
pub fn complete_flashcard_session(state: State<'_, AppState>, deck_id: i64, reviewed_count: u32, again_count: u32, good_easy_count: u32) -> Result<(), String> {
    flashcards::complete_session(&*state.conn()?, deck_id, reviewed_count, again_count, good_easy_count)
}

#[tauri::command]
pub fn get_tts_status(state: State<'_, AppState>) -> TtsStatus {
    tts::status(&state.paths.tts_models)
}

/// Model dosyaları büyük: ham gövde; ad `x-filename` başlığında yüzde-kodlu.
#[tauri::command]
pub fn import_tts_model(state: State<'_, AppState>, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Model verisi alınamadı".into());
    };
    let header = request
        .headers()
        .get("x-filename")
        .and_then(|v| v.to_str().ok())
        .ok_or("Dosya adı eksik")?;
    let filename = percent_decode_str(header).decode_utf8().map_err(|e| e.to_string())?;
    tts::import_model(&state.paths.tts_models, &filename, bytes)
}

/// `async` + ayrı iş parçacığı: sentez arayüzü dondurmasın.
#[tauri::command]
pub async fn synthesize_tts(state: State<'_, AppState>, text: String, lang_code: String) -> Result<TtsResult, String> {
    let dir = state.paths.tts_models.clone();
    tauri::async_runtime::spawn_blocking(move || tts::synthesize(&tts::status(&dir), &text, &lang_code))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn list_pomodoro_sessions(state: State<'_, AppState>, limit: Option<i64>) -> Result<Vec<PomodoroSession>, String> {
    pomodoro::list_sessions(&*state.conn()?, limit.unwrap_or(50))
}

#[tauri::command]
pub fn get_pomodoro_stats(state: State<'_, AppState>) -> Result<PomodoroStats, String> {
    pomodoro::stats(&*state.conn()?)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn record_pomodoro_session(
    state: State<'_, AppState>,
    started_at: String,
    ended_at: String,
    duration_min: i64,
    break_min: i64,
    completed: bool,
    focus_mode_used: bool,
    label: Option<String>,
) -> Result<PomodoroSession, String> {
    pomodoro::record_session(&*state.conn()?, &started_at, &ended_at, duration_min, break_min, completed, focus_mode_used, label.as_deref())
}

#[tauri::command]
pub fn delete_pomodoro_session(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    pomodoro::delete_session(&*state.conn()?, id)
}

#[tauri::command]
pub fn list_focus_rules(state: State<'_, AppState>) -> Result<Vec<FocusRule>, String> {
    pomodoro::list_rules(&*state.conn()?)
}

/// Kural değişikliği aktif odak oturumuna da hemen yansır.
fn sync_rules(state: &AppState, focus: &FocusManager) -> Result<(), String> {
    focus.set_rules(&pomodoro::list_rules(&*state.conn()?)?);
    Ok(())
}

#[tauri::command]
pub fn create_focus_rule(
    state: State<'_, AppState>,
    focus: State<'_, FocusManager>,
    rule_type: String,
    value: String,
    mode: String,
) -> Result<FocusRule, String> {
    let rule = pomodoro::create_rule(&*state.conn()?, &rule_type, &value, &mode)?;
    sync_rules(&state, &focus)?;
    Ok(rule)
}

#[tauri::command]
pub fn toggle_focus_rule(state: State<'_, AppState>, focus: State<'_, FocusManager>, id: i64, enabled: bool) -> Result<FocusRule, String> {
    let rule = pomodoro::toggle_rule(&*state.conn()?, id, enabled)?;
    sync_rules(&state, &focus)?;
    Ok(rule)
}

#[tauri::command]
pub fn delete_focus_rule(state: State<'_, AppState>, focus: State<'_, FocusManager>, id: i64) -> Result<(), String> {
    pomodoro::delete_rule(&*state.conn()?, id)?;
    sync_rules(&state, &focus)
}

#[tauri::command]
pub fn get_focus_status(focus: State<'_, FocusManager>) -> FocusStatus {
    focus.status()
}

#[tauri::command]
pub fn start_focus_mode(
    state: State<'_, AppState>,
    focus: State<'_, FocusManager>,
    enable_dnd: bool,
    enable_site_proxy: bool,
    apply_system_proxy: bool,
    enable_app_guard: bool,
    app_policy: String,
) -> Result<FocusStatus, String> {
    sync_rules(&state, &focus)?;
    focus.set_texts(remind::texts(&*state.conn()?));
    // Bilinmeyen değer güvenli tarafa: yalnızca uyarı.
    let app_policy = if app_policy == "pause" { AppPolicy::Pause } else { AppPolicy::Warn };
    focus.start(FocusOptions { enable_dnd, enable_site_proxy, apply_system_proxy, enable_app_guard, app_policy })
}

#[tauri::command]
pub fn stop_focus_mode(state: State<'_, AppState>, focus: State<'_, FocusManager>) -> Result<FocusStatus, String> {
    let status = focus.stop()?;
    // Odak sırasında bekletilen hatırlatma şimdi gitsin; D-Bus beklemesi arayüzü tutmasın.
    let paths = state.paths.clone();
    std::thread::spawn(move || remind::run(&paths));
    Ok(status)
}

#[tauri::command]
pub async fn get_reminder_status(app: AppHandle) -> Result<remind::ReminderStatus, String> {
    blocking(move || Ok(remind::status(remind::enabled(&*app.state::<AppState>().conn()?)))).await
}

#[tauri::command]
pub async fn set_reminders_enabled(app: AppHandle, enabled: bool) -> Result<remind::ReminderStatus, String> {
    blocking(move || {
        db::set_setting(&*app.state::<AppState>().conn()?, remind::ENABLED_KEY, if enabled { "1" } else { "0" }).map_err(err)?;
        remind::sync(enabled);
        Ok(remind::status(enabled))
    })
    .await
}

#[tauri::command]
pub fn list_running_user_apps(focus: State<'_, FocusManager>) -> Vec<RunningApp> {
    focus.running_apps()
}

#[tauri::command]
pub fn recover_focus_failsafe(focus: State<'_, FocusManager>) -> Result<(), String> {
    focus.recover()
}

#[tauri::command]
pub fn get_photon_context(state: State<'_, AppState>) -> Result<PhotonContext, String> {
    photon::context(&*state.conn()?)
}

#[tauri::command]
pub fn log_photon_mood(state: State<'_, AppState>, mood: String, response_id: String) -> Result<MoodLog, String> {
    photon::log_mood(&*state.conn()?, &mood, &response_id)
}

#[tauri::command]
pub fn mark_photon_micro_action_done(state: State<'_, AppState>, log_id: i64) -> Result<MoodLog, String> {
    photon::mark_micro_action_done(&*state.conn()?, log_id)
}

#[tauri::command]
pub fn add_photon_messages(state: State<'_, AppState>, messages: Vec<NewMessage>) -> Result<Vec<PhotonMessage>, String> {
    photon::add_messages(&*state.conn()?, &messages)
}

#[tauri::command]
pub fn list_photon_messages(state: State<'_, AppState>, before_id: Option<i64>, limit: i64) -> Result<Vec<PhotonMessage>, String> {
    photon::list_messages(&*state.conn()?, before_id, limit)
}

#[tauri::command]
pub fn get_school_profile(state: State<'_, AppState>) -> Result<SchoolProfile, String> {
    school::get_profile(&*state.conn()?)
}

#[tauri::command]
pub fn save_school_profile(state: State<'_, AppState>, university_name: String, department: String, student_name: String) -> Result<SchoolProfile, String> {
    school::save_profile(&*state.conn()?, &university_name, &department, &student_name)
}

#[tauri::command]
pub fn list_school_links(state: State<'_, AppState>) -> Result<Vec<SchoolLink>, String> {
    school::list_links(&*state.conn()?)
}

#[tauri::command]
pub fn create_school_link(state: State<'_, AppState>, label: String, url: String, category: String, icon: String) -> Result<SchoolLink, String> {
    school::create_link(&*state.conn()?, &label, &url, &category, &icon)
}

#[tauri::command]
pub fn update_school_link(state: State<'_, AppState>, id: i64, label: String, url: String, category: String, icon: String) -> Result<SchoolLink, String> {
    school::update_link(&*state.conn()?, id, &label, &url, &category, &icon)
}

#[tauri::command]
pub fn reorder_school_links(state: State<'_, AppState>, ordered_ids: Vec<i64>) -> Result<(), String> {
    school::reorder_links(&*state.conn()?, &ordered_ids)
}

#[tauri::command]
pub fn delete_school_link(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    school::delete_link(&*state.conn()?, id)
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    school::open_external(&url)
}

#[tauri::command]
pub fn apply_school_template(state: State<'_, AppState>, template_id: String) -> Result<Vec<SchoolLink>, String> {
    school::apply_template(&*state.conn()?, &template_id)
}

#[tauri::command]
pub fn list_school_photos(state: State<'_, AppState>) -> Result<Vec<SchoolPhoto>, String> {
    school::list_photos(&*state.conn()?)
}

#[derive(serde::Deserialize)]
struct PhotoMeta {
    filename: String,
    caption: String,
}

/// Fotoğraf baytları ham gövdede; ad ve başlık `x-photo` başlığında yüzde-kodlu JSON.
#[tauri::command]
pub fn import_school_photo(state: State<'_, AppState>, request: Request<'_>) -> Result<SchoolPhoto, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Fotoğraf verisi alınamadı".into());
    };
    let header = request
        .headers()
        .get("x-photo")
        .and_then(|v| v.to_str().ok())
        .ok_or("Fotoğraf bilgisi eksik")?;
    let json = percent_decode_str(header).decode_utf8().map_err(|e| e.to_string())?;
    let m: PhotoMeta = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    school::import_photo(&*state.conn()?, &state.paths.school_photos, &m.filename, &m.caption, bytes)
}

#[tauri::command]
pub fn read_school_photo(state: State<'_, AppState>, id: i64) -> Result<Response, String> {
    school::read_photo(&*state.conn()?, &state.paths.school_photos, id).map(Response::new)
}

#[tauri::command]
pub fn update_school_photo_caption(state: State<'_, AppState>, id: i64, caption: String) -> Result<SchoolPhoto, String> {
    school::update_photo_caption(&*state.conn()?, id, &caption)
}

#[tauri::command]
pub fn delete_school_photo(state: State<'_, AppState>, id: i64) -> Result<(), String> {
    school::delete_photo(&*state.conn()?, &state.paths.school_photos, id)
}

/// Yedeği İndirilenler klasörüne yazar, yolu döner (WebView blob indirmesi güvenilir değil).
/// Dosya pencereleri ve yedek işlemleri arayüz iş parçacığını dondurmasın.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

/// Dışa ve içe aktarma aynı geçici dizini kullanır: aynı anda yalnız biri.
static BACKUP_BUSY: Mutex<()> = Mutex::new(());

fn picked(file: Option<FilePath>) -> Result<Option<String>, String> {
    file.map(|f| {
        let path = f.into_path().map_err(|e| e.to_string())?;
        path.into_os_string().into_string().map_err(|_| "Geçersiz dosya yolu".to_string())
    })
    .transpose()
}

/// "Farklı kaydet" penceresi; vazgeçilirse `None`.
#[tauri::command]
pub async fn pick_backup_target(app: AppHandle, window: WebviewWindow) -> Result<Option<String>, String> {
    blocking(move || {
        let date: String = app
            .state::<AppState>()
            .conn()?
            .query_row("SELECT date('now','localtime')", [], |r| r.get(0))
            .map_err(err)?;
        let mut dialog = app
            .dialog()
            .file()
            .set_parent(&window)
            .add_filter("Photudy", &["zip"])
            .set_file_name(format!("photudy-backup-{date}.zip"));
        if let Ok(dir) = app.path().download_dir().or_else(|_| app.path().home_dir()) {
            dialog = dialog.set_directory(dir);
        }
        let Some(mut path) = picked(dialog.blocking_save_file())? else {
            return Ok(None);
        };
        // Uzantısız ad yazıldıysa ekle; o ad için üstüne yazma sorulmadı, var olanı ezme.
        if !path.ends_with(".zip") {
            let stem = path.clone();
            path = format!("{stem}.zip");
            for n in 2.. {
                if !std::path::Path::new(&path).exists() {
                    break;
                }
                path = format!("{stem}-{n}.zip");
            }
        }
        Ok(Some(path))
    })
    .await
}

/// Veritabanı kilidi yalnız anlık görüntü alınırken tutulur.
#[tauri::command]
pub async fn export_backup(app: AppHandle, path: String) -> Result<Exported, String> {
    blocking(move || {
        let _busy = BACKUP_BUSY.lock().unwrap_or_else(|e| e.into_inner());
        let state = app.state::<AppState>();
        let snapshot = backup::prepare_export(&*state.conn()?, &state.paths)?;
        backup::write_backup(snapshot, std::path::Path::new(&path))
    })
    .await
}

#[tauri::command]
pub async fn pick_backup_file(app: AppHandle, window: WebviewWindow) -> Result<Option<String>, String> {
    blocking(move || {
        let mut dialog = app.dialog().file().set_parent(&window).add_filter("Photudy", &["zip"]);
        if let Ok(dir) = app.path().download_dir().or_else(|_| app.path().home_dir()) {
            dialog = dialog.set_directory(dir);
        }
        picked(dialog.blocking_pick_file())
    })
    .await
}

#[tauri::command]
pub async fn import_backup(app: AppHandle, path: String) -> Result<BackupSummary, String> {
    blocking(move || {
        let _busy = BACKUP_BUSY.lock().unwrap_or_else(|e| e.into_inner());
        let state = app.state::<AppState>();
        let unpacked = backup::read_backup(&state.paths, std::path::Path::new(&path))?;
        let summary = backup::apply_backup(&mut *state.conn()?, &state.paths, unpacked)?;
        sync_rules(&state, &app.state::<FocusManager>())?;
        Ok(summary)
    })
    .await
}
