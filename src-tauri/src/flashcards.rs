//! Deck/kart CRUD ve çalışma oturumu. Günlük yeni/tekrar üst sınırı yoktur.

use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::db::{self, err};
use crate::fsrs::{self, FsrsState, RatingPreview};

#[derive(Debug, Serialize)]
pub struct Deck {
    pub id: i64,
    pub name: String,
    pub description: String,
    pub language_code: Option<String>,
    pub card_theme: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub total_cards: i64,
    pub due_cards: i64,
    pub new_cards: i64,
}

#[derive(Debug, Serialize)]
pub struct Card {
    pub id: i64,
    pub deck_id: i64,
    pub front: String,
    pub back: String,
    pub front_lang: Option<String>,
    pub back_lang: Option<String>,
    pub fsrs: FsrsState,
    pub due_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
pub struct StudyCard {
    pub card: Card,
    pub previews: Vec<RatingPreview>,
}

#[derive(Debug, Deserialize)]
pub struct CardText {
    pub front: String,
    pub back: String,
}

const THEMES: [&str; 4] = ["classic-cream", "physics-chalkboard", "pastel-card", "night-neon"];
const NOW: &str = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
pub(crate) const IS_NEW: &str = "COALESCE(json_extract(c.fsrs_state_json, '$.state'), 'New') = 'New'";
const CARD_COLUMNS: &str = "c.id, c.deck_id, c.front, c.back, c.front_lang, c.back_lang, \
                            c.fsrs_state_json, c.due_at, c.created_at, c.updated_at";

fn unix_now() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs() as i64)
}

fn required<'a>(value: &'a str, what: &str) -> Result<&'a str, String> {
    Some(value.trim()).filter(|v| !v.is_empty()).ok_or_else(|| format!("{what} boş olamaz"))
}

/// Dil kodu TTS komut satırına gider: yalnızca harf/rakam/`-`.
fn lang(code: Option<&str>) -> Result<Option<&str>, String> {
    match code.map(str::trim).filter(|c| !c.is_empty()) {
        Some(c) if c.len() > 20 || c.starts_with('-') || !c.chars().all(|x| x.is_alphanumeric() || x == '-') => {
            Err("Geçersiz dil kodu".into())
        }
        other => Ok(other),
    }
}

fn theme(theme: &str) -> Result<&str, String> {
    THEMES.contains(&theme).then_some(theme).ok_or_else(|| "Geçersiz kart teması".into())
}

fn card_from_row(r: &Row) -> rusqlite::Result<Card> {
    let json: String = r.get(6)?;
    Ok(Card {
        id: r.get(0)?,
        deck_id: r.get(1)?,
        front: r.get(2)?,
        back: r.get(3)?,
        front_lang: r.get(4)?,
        back_lang: r.get(5)?,
        // Bozuk JSON kartı kilitlemesin: yeni kart sayılır.
        fsrs: serde_json::from_str(&json).unwrap_or_default(),
        due_at: r.get(7)?,
        created_at: r.get(8)?,
        updated_at: r.get(9)?,
    })
}

fn decks(conn: &Connection, id: Option<i64>) -> Result<Vec<Deck>, String> {
    let sql = format!(
        "SELECT d.id, d.name, d.description, d.language_code, d.card_theme, d.created_at, d.updated_at,
                COUNT(c.id),
                COUNT(c.id) FILTER (WHERE NOT ({IS_NEW}) AND c.due_at <= {NOW}),
                COUNT(c.id) FILTER (WHERE {IS_NEW})
         FROM flashcard_decks d LEFT JOIN flashcards c ON c.deck_id = d.id
         WHERE ?1 IS NULL OR d.id = ?1
         GROUP BY d.id ORDER BY d.id DESC"
    );
    let mut stmt = conn.prepare(&sql).map_err(err)?;
    let rows = stmt
        .query_map([id], |r| {
            Ok(Deck {
                id: r.get(0)?,
                name: r.get(1)?,
                description: r.get(2)?,
                language_code: r.get(3)?,
                card_theme: r.get(4)?,
                created_at: r.get(5)?,
                updated_at: r.get(6)?,
                total_cards: r.get(7)?,
                due_cards: r.get(8)?,
                new_cards: r.get(9)?,
            })
        })
        .map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

fn deck(conn: &Connection, id: i64) -> Result<Deck, String> {
    decks(conn, Some(id))?.pop().ok_or_else(|| "Deck bulunamadı".into())
}

pub fn list_decks(conn: &Connection) -> Result<Vec<Deck>, String> {
    decks(conn, None)
}

pub fn create_deck(conn: &Connection, name: &str, description: &str, language_code: Option<&str>, card_theme: &str) -> Result<Deck, String> {
    conn.execute(
        "INSERT INTO flashcard_decks (name, description, language_code, card_theme) VALUES (?1, ?2, ?3, ?4)",
        params![required(name, "Deck adı")?, description.trim(), lang(language_code)?, theme(card_theme)?],
    )
    .map_err(err)?;
    deck(conn, conn.last_insert_rowid())
}

pub fn update_deck(conn: &Connection, id: i64, name: &str, description: &str, language_code: Option<&str>, card_theme: &str) -> Result<Deck, String> {
    conn.execute(
        &format!("UPDATE flashcard_decks SET name = ?2, description = ?3, language_code = ?4, card_theme = ?5, updated_at = {NOW} WHERE id = ?1"),
        params![id, required(name, "Deck adı")?, description.trim(), lang(language_code)?, theme(card_theme)?],
    )
    .map_err(err)?;
    deck(conn, id)
}

pub fn delete_deck(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM flashcard_decks WHERE id = ?1", [id]).map_err(err)?;
    Ok(())
}

fn select_cards(conn: &Connection, tail: &str, id: i64) -> Result<Vec<Card>, String> {
    let mut stmt = conn.prepare(&format!("SELECT {CARD_COLUMNS} FROM flashcards c {tail}")).map_err(err)?;
    let rows = stmt.query_map([id], card_from_row).map_err(err)?;
    rows.collect::<rusqlite::Result<_>>().map_err(err)
}

fn card(conn: &Connection, id: i64) -> Result<Card, String> {
    select_cards(conn, "WHERE c.id = ?1", id)?.pop().ok_or_else(|| "Kart bulunamadı".into())
}

pub fn list_cards(conn: &Connection, deck_id: i64) -> Result<Vec<Card>, String> {
    select_cards(conn, "WHERE c.deck_id = ?1 ORDER BY c.id", deck_id)
}

fn insert_card(conn: &Connection, deck_id: i64, front: &str, back: &str, front_lang: Option<&str>, back_lang: Option<&str>) -> Result<i64, String> {
    let state = serde_json::to_string(&FsrsState::default()).map_err(|e| e.to_string())?;
    conn.execute(
        &format!("INSERT INTO flashcards (deck_id, front, back, front_lang, back_lang, fsrs_state_json, due_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, {NOW})"),
        params![deck_id, required(front, "Ön yüz")?, required(back, "Arka yüz")?, lang(front_lang)?, lang(back_lang)?, state],
    )
    .map_err(err)?;
    Ok(conn.last_insert_rowid())
}

pub fn create_card(conn: &Connection, deck_id: i64, front: &str, back: &str, front_lang: Option<&str>, back_lang: Option<&str>) -> Result<Card, String> {
    let id = insert_card(conn, deck_id, front, back, front_lang, back_lang)?;
    card(conn, id)
}

/// Hepsi ya da hiçbiri; eklenen kart sayısını döner.
pub fn bulk_create_cards(conn: &Connection, deck_id: i64, items: &[CardText]) -> Result<usize, String> {
    let tx = conn.unchecked_transaction().map_err(err)?;
    for item in items {
        insert_card(&tx, deck_id, &item.front, &item.back, None, None)?;
    }
    tx.commit().map_err(err)?;
    Ok(items.len())
}

/// Metin/dil düzenlemesi FSRS zamanlamasına dokunmaz.
pub fn update_card(conn: &Connection, id: i64, front: &str, back: &str, front_lang: Option<&str>, back_lang: Option<&str>) -> Result<Card, String> {
    conn.execute(
        &format!("UPDATE flashcards SET front = ?2, back = ?3, front_lang = ?4, back_lang = ?5, updated_at = {NOW} WHERE id = ?1"),
        params![id, required(front, "Ön yüz")?, required(back, "Arka yüz")?, lang(front_lang)?, lang(back_lang)?],
    )
    .map_err(err)?;
    card(conn, id)
}

pub fn delete_card(conn: &Connection, id: i64) -> Result<(), String> {
    conn.execute("DELETE FROM flashcards WHERE id = ?1", [id]).map_err(err)?;
    Ok(())
}

fn study_card(card: Card, now: i64) -> StudyCard {
    let previews = fsrs::preview_ratings(&card.fsrs, now);
    StudyCard { card, previews }
}

/// `include_all`: serbest tekrar için tüm kartlar; değilse vadesi gelenler (önce tekrarlar, sonra yeniler).
pub fn study_queue(conn: &Connection, deck_id: i64, include_all: bool) -> Result<Vec<StudyCard>, String> {
    let due = if include_all { String::new() } else { format!("AND (c.due_at IS NULL OR c.due_at <= {NOW} OR {IS_NEW})") };
    let tail = format!("WHERE c.deck_id = ?1 {due} ORDER BY ({IS_NEW}), c.due_at, c.id");
    let now = unix_now();
    Ok(select_cards(conn, &tail, deck_id)?.into_iter().map(|c| study_card(c, now)).collect())
}

/// `practice_only`: hiçbir şey yazılmaz; FSRS zamanlaması bozulmaz.
pub fn submit_review(conn: &Connection, card_id: i64, rating: u8, elapsed_ms: i64, practice_only: bool) -> Result<StudyCard, String> {
    let now = unix_now();
    let current = card(conn, card_id)?;
    let (next, due_at) = fsrs::review_card(&current.fsrs, rating, now)?;
    if practice_only {
        return Ok(study_card(current, now));
    }
    let state = serde_json::to_string(&next).map_err(|e| e.to_string())?;
    let tx = conn.unchecked_transaction().map_err(err)?;
    tx.execute(
        &format!("UPDATE flashcards SET fsrs_state_json = ?2, due_at = ?3, updated_at = {NOW} WHERE id = ?1"),
        params![card_id, state, due_at],
    )
    .map_err(err)?;
    tx.execute(
        "INSERT INTO flashcard_reviews (card_id, rating, elapsed_ms) VALUES (?1, ?2, ?3)",
        params![card_id, rating, elapsed_ms.max(0)],
    )
    .map_err(err)?;
    let payload = json!({ "card_id": card_id, "deck_id": current.deck_id, "rating": rating, "state": next.state, "due_at": due_at });
    db::log_study_event(&tx, "flashcard_reviewed", &payload.to_string()).map_err(err)?;
    tx.commit().map_err(err)?;
    Ok(study_card(card(conn, card_id)?, now))
}

pub fn complete_session(conn: &Connection, deck_id: i64, reviewed_count: u32, again_count: u32, good_easy_count: u32) -> Result<(), String> {
    let name: String = conn
        .query_row("SELECT name FROM flashcard_decks WHERE id = ?1", [deck_id], |r| r.get(0))
        .optional()
        .map_err(err)?
        .ok_or("Deck bulunamadı")?;
    let payload = json!({
        "deck_id": deck_id, "deck": name, "reviewed_count": reviewed_count,
        "again_count": again_count, "good_easy_count": good_easy_count,
    });
    db::log_study_event(conn, "flashcard_session_completed", &payload.to_string()).map_err(err)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::tests::temp_db;
    use crate::fsrs::Phase;

    fn count(conn: &Connection, table: &str) -> i64 {
        conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0)).unwrap()
    }

    #[test]
    fn crud_bulk_is_atomic_and_validated() {
        let (_tmp, conn) = temp_db();
        assert!(create_deck(&conn, " ", "", None, "pastel-card").is_err());
        assert!(create_deck(&conn, "d", "", Some("-w x"), "pastel-card").is_err());
        assert!(create_deck(&conn, "d", "", None, "yok").is_err());
        let d = create_deck(&conn, "Almanca", "", Some("de-DE"), "classic-cream").unwrap();
        let c = create_card(&conn, d.id, " das Wasser ", "su", None, None).unwrap();
        assert_eq!((c.front.as_str(), c.fsrs.state), ("das Wasser", Phase::New));
        assert!(c.due_at.is_some());
        let bad = [CardText { front: "a".into(), back: "b".into() }, CardText { front: "c".into(), back: " ".into() }];
        assert!(bulk_create_cards(&conn, d.id, &bad).is_err());
        assert_eq!(list_cards(&conn, d.id).unwrap().len(), 1);
        assert_eq!(update_card(&conn, c.id, "x", "y", Some("de-DE"), None).unwrap().front, "x");
        assert_eq!(update_deck(&conn, d.id, "Yeni", "a", None, "night-neon").unwrap().total_cards, 1);
        delete_card(&conn, c.id).unwrap();
        delete_deck(&conn, d.id).unwrap();
        assert!(list_decks(&conn).unwrap().is_empty());
    }

    #[test]
    fn no_daily_limit_review_and_practice() {
        let (_tmp, conn) = temp_db();
        let d = create_deck(&conn, "d", "", None, "classic-cream").unwrap();
        let items: Vec<CardText> = (0..500).map(|i| CardText { front: i.to_string(), back: "b".into() }).collect();
        bulk_create_cards(&conn, d.id, &items).unwrap();
        assert_eq!(list_decks(&conn).unwrap()[0].new_cards, 500);
        let queue = study_queue(&conn, d.id, false).unwrap();
        assert_eq!(queue.len(), 500);
        assert_eq!(queue[0].previews.len(), 4);

        let id = queue[0].card.id;
        submit_review(&conn, id, 4, 900, true).unwrap();
        assert_eq!((count(&conn, "flashcard_reviews"), count(&conn, "study_events")), (0, 0));

        for item in &queue {
            submit_review(&conn, item.card.id, 4, 900, false).unwrap();
        }
        assert_eq!(count(&conn, "flashcard_reviews"), 500);
        assert!(study_queue(&conn, d.id, false).unwrap().is_empty());
        assert_eq!(study_queue(&conn, d.id, true).unwrap().len(), 500);
        let deck = &list_decks(&conn).unwrap()[0];
        assert_eq!((deck.due_cards, deck.new_cards, deck.total_cards), (0, 0, 500));

        complete_session(&conn, d.id, 500, 0, 500).unwrap();
        assert_eq!(db::list_recent_study_events(&conn, 1).unwrap()[0].event_type, "flashcard_session_completed");
        assert!(submit_review(&conn, id, 9, 0, false).is_err());
    }
}
