//! FSRS-5 (Anki varsayılan parametreleri) + Anki öğrenme adımları. `src/lib/fsrs.ts` bunun birebir kopyası.

use serde::{Deserialize, Serialize};

const W: [f64; 19] = [
    0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925,
    1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY: f64 = -0.5;
const FACTOR: f64 = 19.0 / 81.0;
const RETENTION: f64 = 0.90;
/// Dakika.
const LEARNING_STEPS: [i64; 2] = [1, 10];
const RELEARNING_STEPS: [i64; 1] = [10];
const DAY: i64 = 86_400;
const MAX_DAYS: i64 = 36_500;

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub enum Phase {
    #[default]
    New,
    Learning,
    Review,
    Relearning,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct FsrsState {
    pub state: Phase,
    pub stability: f64,
    pub difficulty: f64,
    pub step: u32,
    pub reps: u32,
    pub lapses: u32,
    pub scheduled_days: u32,
    /// Unix saniyesi.
    pub last_review: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RatingPreview {
    pub rating: u8,
    pub interval_secs: i64,
    pub label: String,
    pub state: FsrsState,
}

fn retrievability(elapsed_days: f64, s: f64) -> f64 {
    (1.0 + FACTOR * elapsed_days / s).powf(DECAY)
}

fn interval_days(s: f64) -> i64 {
    let days = s / FACTOR * (RETENTION.powf(1.0 / DECAY) - 1.0);
    (days.round() as i64).clamp(1, MAX_DAYS)
}

fn init_difficulty(g: f64) -> f64 {
    W[4] - (W[5] * (g - 1.0)).exp() + 1.0
}

/// Cevaptan sonraki (kararlılık, zorluk).
fn memory(prev: &FsrsState, rating: u8, now: i64) -> (f64, f64) {
    let g = f64::from(rating);
    if prev.state == Phase::New || prev.stability <= 0.0 {
        return (W[usize::from(rating) - 1].max(0.1), init_difficulty(g).clamp(1.0, 10.0));
    }
    let (s, d) = (prev.stability, prev.difficulty);
    let elapsed = prev.last_review.map_or(0, |t| (now - t).max(0) / DAY);
    let next_s = if elapsed == 0 {
        s * (W[17] * (g - 3.0 + W[18])).exp()
    } else {
        let r = retrievability(elapsed as f64, s);
        if rating == 1 {
            let forget = W[11] * d.powf(-W[12]) * ((s + 1.0).powf(W[13]) - 1.0) * (W[14] * (1.0 - r)).exp();
            forget.min(s / (W[17] * W[18]).exp())
        } else {
            let hard = if rating == 2 { W[15] } else { 1.0 };
            let easy = if rating == 4 { W[16] } else { 1.0 };
            s * (1.0 + W[8].exp() * (11.0 - d) * s.powf(-W[9]) * ((W[10] * (1.0 - r)).exp() - 1.0) * hard * easy)
        }
    };
    let damped = d - W[6] * (g - 3.0) * (10.0 - d) / 9.0;
    let next_d = W[7] * init_difficulty(4.0) + (1.0 - W[7]) * damped;
    (next_s.clamp(0.01, MAX_DAYS as f64), next_d.clamp(1.0, 10.0))
}

/// Dört derecenin (1..=4) sonucu: (yeni durum, aralık saniyesi).
fn outcomes(prev: &FsrsState, now: i64) -> [(FsrsState, i64); 4] {
    let base = |rating: u8| {
        let (stability, difficulty) = memory(prev, rating, now);
        FsrsState { stability, difficulty, reps: prev.reps + 1, last_review: Some(now), ..prev.clone() }
    };
    let step_to = |rating: u8, phase: Phase, step: usize, secs: i64| {
        (FsrsState { state: phase, step: step as u32, scheduled_days: 0, ..base(rating) }, secs)
    };
    let graduate = |rating: u8, days: i64| {
        (FsrsState { state: Phase::Review, step: 0, scheduled_days: days as u32, ..base(rating) }, days * DAY)
    };

    if prev.state == Phase::Review {
        let ivl = |rating: u8| interval_days(memory(prev, rating, now).0);
        let hard = ivl(2);
        let good = ivl(3).max(hard + 1);
        let easy = ivl(4).max(good + 1);
        let (mut again, secs) = step_to(1, Phase::Relearning, 0, RELEARNING_STEPS[0] * 60);
        again.lapses += 1;
        return [(again, secs), graduate(2, hard), graduate(3, good), graduate(4, easy)];
    }

    let (phase, steps): (Phase, &[i64]) = if prev.state == Phase::Relearning {
        (Phase::Relearning, &RELEARNING_STEPS)
    } else {
        (Phase::Learning, &LEARNING_STEPS)
    };
    let step = (prev.step as usize).min(steps.len() - 1);
    // Anki "Hard": ilk adımda ilk iki adımın ortalaması (tek adımsa 1,5 katı), sonrakilerde adım tekrarı.
    let hard_secs = match (step, steps.len()) {
        (0, 1) => steps[0] * 90,
        (0, _) => (steps[0] + steps[1]) * 30,
        _ => steps[step] * 60,
    };
    let good_days = interval_days(memory(prev, 3, now).0);
    let good = match steps.get(step + 1) {
        Some(minutes) => step_to(3, phase, step + 1, minutes * 60),
        None => graduate(3, good_days),
    };
    let mut easy_days = interval_days(memory(prev, 4, now).0);
    if good.0.state == Phase::Review {
        easy_days = easy_days.max(good_days + 1);
    }
    [
        step_to(1, phase, 0, steps[0] * 60),
        step_to(2, phase, step, hard_secs),
        good,
        graduate(4, easy_days),
    ]
}

/// `1 dk`, `10 dk`, `4 gün`, `2 ay`, `1,5 yıl`.
pub fn label(secs: i64) -> String {
    let round = |unit: i64| (secs + unit / 2) / unit;
    let tenth = |unit: f64| {
        let v = (secs as f64 / unit * 10.0).round() / 10.0;
        v.to_string().replace('.', ",")
    };
    if secs < 3600 {
        format!("{} dk", round(60).max(1))
    } else if secs < DAY {
        format!("{} sa", round(3600))
    } else if secs < 30 * DAY {
        format!("{} gün", round(DAY))
    } else if secs < 365 * DAY {
        format!("{} ay", tenth(30.0 * DAY as f64))
    } else {
        format!("{} yıl", tenth(365.0 * DAY as f64))
    }
}

pub fn preview_ratings(state: &FsrsState, now: i64) -> Vec<RatingPreview> {
    (1u8..)
        .zip(outcomes(state, now))
        .map(|(rating, (state, interval_secs))| RatingPreview { rating, interval_secs, label: label(interval_secs), state })
        .collect()
}

/// Yeni durum + `due_at` (ISO-8601 UTC, SQLite damgalarıyla aynı biçim).
pub fn review_card(state: &FsrsState, rating: u8, now: i64) -> Result<(FsrsState, String), String> {
    if !(1..=4).contains(&rating) {
        return Err("Puan 1-4 olmalı".into());
    }
    let [a, b, c, d] = outcomes(state, now);
    let (next, secs) = [a, b, c, d].into_iter().nth(usize::from(rating) - 1).unwrap();
    Ok((next, iso(now + secs)))
}

/// Unix saniyesi -> `YYYY-MM-DDTHH:MM:SS.000Z` (Howard Hinnant `civil_from_days`).
pub fn iso(secs: i64) -> String {
    let (days, rem) = (secs.div_euclid(DAY), secs.rem_euclid(DAY));
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{year:04}-{month:02}-{day:02}T{:02}:{:02}:{:02}.000Z", rem / 3600, rem / 60 % 60, rem % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_800_000_000;

    fn secs(state: &FsrsState, now: i64) -> Vec<i64> {
        preview_ratings(state, now).iter().map(|p| p.interval_secs).collect()
    }

    fn step(state: &FsrsState, rating: u8, now: i64) -> FsrsState {
        review_card(state, rating, now).unwrap().0
    }

    #[test]
    fn new_card_intervals_increase() {
        let new = FsrsState::default();
        let s = secs(&new, NOW);
        assert_eq!(&s[..3], &[60, 330, 600]);
        assert_eq!(s[3], 16 * DAY);
        let labels: Vec<String> = preview_ratings(&new, NOW).into_iter().map(|p| p.label).collect();
        assert_eq!(labels, ["1 dk", "6 dk", "10 dk", "16 gün"]);
    }

    #[test]
    fn learning_graduates_to_review() {
        let learning = step(&FsrsState::default(), 3, NOW);
        assert_eq!((learning.state, learning.step), (Phase::Learning, 1));
        let review = step(&learning, 3, NOW + 600);
        assert_eq!(review.state, Phase::Review);
        assert!(review.scheduled_days >= 1);
        assert!(secs(&learning, NOW + 600)[2] < secs(&learning, NOW + 600)[3]);
    }

    #[test]
    fn lapse_goes_to_relearning_and_loses_stability() {
        let review = step(&FsrsState::default(), 4, NOW);
        let later = NOW + i64::from(review.scheduled_days) * DAY;
        let s = secs(&review, later);
        assert!(s.windows(2).all(|w| w[0] < w[1]), "{s:?}");
        let lapsed = step(&review, 1, later);
        assert_eq!((lapsed.state, lapsed.lapses), (Phase::Relearning, 1));
        assert!(lapsed.stability < review.stability);
        assert!(lapsed.difficulty > review.difficulty);
        assert_eq!(step(&lapsed, 3, later + 600).state, Phase::Review);
    }

    #[test]
    fn repeated_good_and_easy_grow_intervals() {
        for rating in [3, 4] {
            let (mut state, mut now, mut last) = (step(&FsrsState::default(), 4, NOW), NOW, 0);
            for _ in 0..6 {
                assert!(state.scheduled_days > last, "{rating}: {} <= {last}", state.scheduled_days);
                last = state.scheduled_days;
                now += i64::from(last) * DAY;
                state = step(&state, rating, now);
            }
        }
    }

    #[test]
    fn json_round_trip_empty_and_bad_rating() {
        let state = step(&FsrsState::default(), 3, NOW);
        let json = serde_json::to_string(&state).unwrap();
        assert_eq!(serde_json::from_str::<FsrsState>(&json).unwrap(), state);
        assert_eq!(serde_json::from_str::<FsrsState>("{}").unwrap(), FsrsState::default());
        assert!(review_card(&state, 5, NOW).is_err());
    }

    #[test]
    fn iso_and_labels() {
        assert_eq!(iso(0), "1970-01-01T00:00:00.000Z");
        assert_eq!(iso(951_827_696), "2000-02-29T12:34:56.000Z");
        assert_eq!(label(60 * DAY), "2 ay");
        assert_eq!(label(548 * DAY), "1,5 yıl");
    }
}
