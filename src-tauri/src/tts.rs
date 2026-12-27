//! Tamamen lokal seslendirme: Piper (+ `.onnx` modeli) > espeak-ng/espeak > arayüzdeki WebView sesi.

use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use std::{env, thread};

use base64::{engine::general_purpose::STANDARD, Engine};
use flate2::read::GzDecoder;
use serde::Serialize;

const HINT: &str = "Seslendirme için espeak-ng paketini kurun (CachyOS/Arch: sudo pacman -S espeak-ng; Debian/Ubuntu: sudo apt install espeak-ng). Daha iyi ses için Ses & TTS Ayarları'ndan Piper .onnx modeli ve .onnx.json dosyasını içe aktarın.";
const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_CHARS: usize = 2000;

#[derive(Debug, Serialize)]
pub struct TtsModel {
    pub file: String,
    pub lang_code: String,
    /// Piper `.onnx.json` yapılandırması olmadan çalışmaz.
    pub has_config: bool,
}

#[derive(Debug, Serialize)]
pub struct TtsStatus {
    pub piper_path: Option<PathBuf>,
    pub espeak_path: Option<PathBuf>,
    pub models: Vec<TtsModel>,
    pub models_dir: PathBuf,
}

#[derive(Debug, Serialize)]
pub struct TtsResult {
    pub available: bool,
    pub engine: &'static str,
    pub wav_base64: Option<String>,
    pub hint: Option<String>,
}

fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    fs::metadata(path).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

fn in_path(names: &[&str]) -> Option<PathBuf> {
    let path = env::var_os("PATH")?;
    names.iter().find_map(|name| env::split_paths(&path).map(|dir| dir.join(name)).find(|p| is_executable(p)))
}

pub fn status(models_dir: &Path) -> TtsStatus {
    let home = env::var_os("HOME").map(PathBuf::from);
    let piper = [Some(models_dir.join("piper/piper")), home.map(|h| h.join(".local/bin/piper"))]
        .into_iter()
        .flatten()
        .find(|p| is_executable(p))
        // `piper-tts` önce: bazı dağıtımlarda `piper` fare ayar programıdır.
        .or_else(|| in_path(&["piper-tts", "piper"]));
    TtsStatus {
        piper_path: piper,
        espeak_path: in_path(&["espeak-ng", "espeak"]),
        models: models(models_dir),
        models_dir: models_dir.to_path_buf(),
    }
}

/// `de_DE-thorsten-medium.onnx` -> `de-DE`.
pub fn lang_of(filename: &str) -> String {
    let stem = filename.strip_suffix(".onnx").unwrap_or(filename);
    stem.split('-').next().unwrap_or_default().replace('_', "-")
}

fn models(dir: &Path) -> Vec<TtsModel> {
    let mut found: Vec<TtsModel> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok()?.file_name().into_string().ok())
        .filter(|f| f.ends_with(".onnx"))
        .map(|file| TtsModel { lang_code: lang_of(&file), has_config: dir.join(format!("{file}.json")).is_file(), file })
        .collect();
    found.sort_by(|a, b| a.file.cmp(&b.file));
    found
}

fn primary(code: &str) -> String {
    code.split(['-', '_']).next().unwrap_or_default().to_ascii_lowercase()
}

/// Önce tam dil kodu, yoksa aynı ana dil (`de-AT` -> `de-DE`).
fn pick_model<'a>(models: &'a [TtsModel], lang: &str) -> Option<&'a TtsModel> {
    let usable = || models.iter().filter(|m| m.has_config);
    usable()
        .find(|m| m.lang_code.eq_ignore_ascii_case(lang))
        .or_else(|| usable().find(|m| !lang.is_empty() && primary(&m.lang_code) == primary(lang)))
}

fn espeak_voice(lang: &str) -> String {
    match primary(lang).as_str() {
        "zh" => "cmn".into(),
        _ if lang.eq_ignore_ascii_case("en-US") => "en-us".into(),
        _ if lang.eq_ignore_ascii_case("pt-BR") => "pt-br".into(),
        other => other.into(),
    }
}

/// Gömülü okunuş sözlüğü (sözcük -> kana ya da espeak-ng fonemleri); ilk kullanımda açılır.
/// Kaynak, üretici ve lisans: `src-tauri/data/`.
struct Readings {
    gz: &'static [u8],
    map: OnceLock<HashMap<&'static str, &'static str>>,
}

static JA: Readings = Readings::new(include_bytes!("../data/ja_readings.tsv.gz"));
static HE: Readings = Readings::new(include_bytes!("../data/he_readings.tsv.gz"));
static TH: Readings = Readings::new(include_bytes!("../data/th_readings.tsv.gz"));

impl Readings {
    const fn new(gz: &'static [u8]) -> Self {
        Self { gz, map: OnceLock::new() }
    }

    fn get(&self, word: &str) -> Option<&'static str> {
        let map = self.map.get_or_init(|| {
            let mut words = String::new();
            // Gömülü veri; bozuksa sözlük boş kalır.
            let _ = GzDecoder::new(self.gz).read_to_string(&mut words);
            words.leak().lines().filter_map(|l| l.split_once('\t')).collect()
        });
        map.get(word).copied()
    }
}

/// Metni `read` ile okunan en uzun parçalara böler; okunuşsuz kalan `letter` sayısı en az olsun diye geri izler.
/// Okunamayan her karakter tek başına, okunuşsuz (`None`) döner.
fn split<'a>(text: &'a str, letter: fn(char) -> bool, read: impl Fn(usize, usize) -> Option<String>) -> Vec<(&'a str, Option<String>)> {
    // Sözlüklerdeki en uzun sözcükten uzun dilim aranmaz.
    const LONGEST: usize = 41;
    let at: Vec<usize> = text.char_indices().map(|(i, _)| i).chain([text.len()]).collect();
    let end = at.len() - 1;
    // Her konumdan sona kadar: (okunamayan harf, ilk parçanın sonu, okunuşu).
    let mut best = vec![(0, end, None); at.len()];
    for i in (0..end).rev() {
        let unread = (best[i + 1].0 + usize::from(text[at[i]..].starts_with(letter)), i + 1, None);
        let pieces = (i + 1..=end.min(i + LONGEST)).rev().filter_map(|j| Some((best[j].0, j, Some(read(at[i], at[j])?))));
        // Eşitlikte ilk (en uzun) kalır.
        best[i] = pieces.chain([unread]).min_by_key(|piece| piece.0).unwrap_or_default();
    }
    let (mut out, mut i) = (Vec::new(), 0);
    while i < end {
        let (_, next, reading) = std::mem::take(&mut best[i]);
        out.push((&text[at[i]..at[next]], reading));
        i = next;
    }
    out
}

/// `text[i..j]` dilimi bir `kind` dizisini ortasından mı kesiyor?
fn cuts(text: &str, i: usize, j: usize, kind: fn(char) -> bool) -> bool {
    [i, j].iter().any(|&k| text[..k].ends_with(kind) && text[k..].starts_with(kind))
}

fn is_digit(c: char) -> bool {
    c.is_ascii_digit()
}

/// espeak-ng kanji okuyamaz ("Chinese letter" der): sözcükleri IPADIC okunuşuyla kanaya çevirir.
fn kana(text: &str) -> String {
    let is_kanji = |c: char| matches!(c, '\u{3005}' | '\u{3400}'..='\u{9fff}' | '\u{f900}'..='\u{faff}');
    if !text.contains(is_kanji) {
        return text.into();
    }
    let pieces = split(text, is_kanji, |i, j| JA.get(&text[i..j]).map(Into::into));
    pieces.into_iter().map(|(piece, reading)| reading.unwrap_or_else(|| piece.into())).collect()
}

/// Okunuşları espeak-ng'nin `[[fonem]]` girdisine çevirir, kalanı olduğu gibi bırakır. `Err`: sözlükte olmayan sözcük.
fn phonemes(text: &str, letter: fn(char) -> bool, read: impl Fn(usize, usize) -> Option<String>) -> Result<String, String> {
    let pieces = split(text, letter, read);
    let (mut out, mut last, mut at) = (String::new(), String::new(), 0);
    for (piece, reading) in pieces {
        let (before, after) = text.split_at(at);
        at += piece.len();
        match (reading, piece) {
            (Some(reading), _) => last = reading,
            (None, _) if piece.starts_with(letter) => {
                // Harfi değil, içinde geçtiği sözcüğü (Taycada iki boşluk arasını) bildir.
                let other = |c| !letter(c);
                return Err([before.rsplit(other).next(), after.split(other).next()].into_iter().flatten().collect());
            }
            // Önceki sözcüğü yineletir.
            (None, "ๆ") => {}
            // Birleşik sözcükte durak olmasın.
            (None, "-" | "ฯ") => {
                out.push(' ');
                continue;
            }
            _ => {
                out.push_str(piece);
                continue;
            }
        }
        // Boşluksuz `([[..]])` yazılırsa espeak-ng hiçbir şey okumaz.
        out += &format!(" [[{last}]] ");
    }
    Ok(out)
}

/// espeak-ng Taycayı harf harf okur: boşluksuz metni sözcüklere ayırıp tonlu fonemlerini verir.
fn thai(text: &str) -> Result<String, String> {
    let is_thai = |c: char| matches!(c, 'ก'..='ฮ' | 'ะ'..='ๅ' | '\u{e47}'..='\u{e4e}');
    let mut text: String = text.chars().map(|c| if ('๐'..='๙').contains(&c) { char::from(b'0' + (c as u32 - '๐' as u32) as u8) } else { c }).collect();
    // İki karakterle yazılmış แ ve ำ.
    text = text.replace("เเ", "แ");
    for tone in ["", "\u{e48}", "\u{e49}", "\u{e4a}", "\u{e4b}"] {
        text = text.replace(&format!("\u{e4d}{tone}า"), &format!("{tone}ำ"));
    }
    phonemes(&text, is_thai, |i, j| {
        // Sözcük içindeki tek harf okunmuş sayılmaz (harf adı girer); 9999'dan büyük sayı rakam rakam okunur.
        let one = text[i..j].chars().nth(1).is_none();
        if cuts(&text, i, j, if one { is_thai } else { is_digit }) { None } else { TH.get(&text[i..j]).map(Into::into) }
    })
}

fn is_nikud(c: char) -> bool {
    matches!(c, '\u{5b0}'..='\u{5bc}' | '\u{5bf}' | '\u{5c1}' | '\u{5c2}' | '\u{5c7}')
}

/// Harf, nikud ve sözcük içindeki kesme (צה״ל, צ׳יפס).
fn is_hebrew(c: char) -> bool {
    is_nikud(c) || matches!(c, 'א'..='ת' | '׳' | '״')
}

/// espeak-ng yazılmayan İbranice ünlüleri bilmez: sözcüklerin fonemlerini verir.
fn hebrew(text: &str) -> Result<String, String> {
    let mut chars: Vec<char> = text
        .chars()
        // Ezgi ve vurgu işaretleri okunuşu değiştirmez.
        .filter(|c| !matches!(c, '\u{591}'..='\u{5af}' | '\u{5bd}' | '\u{5c4}' | '\u{5c5}'))
        .map(|c| match c {
            '־' => '-',
            '׳' | '’' => '\'',
            '״' | '“' | '”' => '"',
            _ => c,
        })
        .collect();
    // Sözlükte bir harfin işaretleri sıralıdır.
    chars.chunk_by_mut(|a, b| is_nikud(*a) && is_nikud(*b)).for_each(<[char]>::sort_unstable);
    for i in 1..chars.len().saturating_sub(1) {
        if is_hebrew(chars[i - 1]) && is_hebrew(chars[i + 1]) {
            chars[i] = match chars[i] {
                '\'' => '׳',
                '"' => '״',
                c => c,
            };
        }
    }
    let text: String = chars.into_iter().collect();
    phonemes(&text, is_hebrew, |i, j| {
        if cuts(&text, i, j, is_hebrew) || cuts(&text, i, j, is_digit) { None } else { hebrew_word(&text[i..j]) }
    })
}

/// Sözlükteki okunuş; yoksa ön ekler (ve-, she-, ha- ...) + sözlükteki sözcük.
fn hebrew_word(word: &str) -> Option<String> {
    const PREFIXES: [(&str, &str); 8] =
        [("ו", "ve"), ("כש", "kSe"), ("ש", "Se"), ("מ", "mi"), ("כ", "ke"), ("ב", "be"), ("ל", "le"), ("ה", "ha")];
    let get = |w: &str| HE.get(&w.replace('׳', "'").replace('״', "\"").replace('-', " "));
    let bare = word.replace(is_nikud, "");
    if let Some(reading) = get(word).or_else(|| get(&bare)) {
        return Some(reading.into());
    }
    // "של-5": tireden önce sözcük var, ek değil.
    if bare.strip_suffix('-').is_some_and(|w| w.chars().nth(1).is_some() && get(w).is_some()) {
        return None;
    }
    let (mut stem, mut out) = (bare.as_str(), String::new());
    for (prefix, reading) in PREFIXES {
        let Some(rest) = stem.strip_prefix(prefix) else { continue };
        let guttural = prefix == "מ" && rest.starts_with(['א', 'ה', 'ח', 'ע', 'ר']);
        out += if guttural { "me" } else { reading };
        // "ב-5"
        if rest == "-" {
            return Some(out);
        }
        // Tek harf sözcük değildir.
        rest.chars().nth(1)?;
        if let Some(reading) = get(rest) {
            let glottal = if reading.starts_with(['\'', 'a', 'e', 'i', 'o', 'u']) { "?" } else { "" };
            return Some(out + glottal + reading);
        }
        // Bu dördü üst üste gelmez: "להת..." bilinmeyen bir mastardır, le + ha değil.
        if matches!(prefix, "כ" | "ב" | "ל" | "ה") {
            return None;
        }
        stem = rest;
    }
    None
}

/// espeak-ng heceler arası ses benzeşmesini yapmaz: 국물 -> 궁물, 신라 -> 실라, 좋다 -> 조타.
fn korean(text: &str) -> String {
    // Hece = (ilk ünsüz * 21 + ünlü) * 28 + son ünsüz.
    let hangul = |c: char| ('가'..='힣').contains(&c).then(|| c as u32 - 0xac00);
    let mut out: Vec<char> = text.chars().collect();
    for i in 1..out.len() {
        let (Some(a), Some(b)) = (hangul(out[i - 1]), hangul(out[i])) else { continue };
        let (last, first) = (a % 28, b / 588);
        // Burunsulaşmış son ünsüz: ㄱ -> ㅇ, ㄷ/ㅅ/ㅈ/ㅎ -> ㄴ, ㅂ -> ㅁ.
        let nasal = match last {
            1..=3 | 9 | 24 => 21,
            5..=7 | 19 | 20 | 22 | 23 | 25 | 27 => 4,
            10 | 14 | 17 | 18 | 26 => 16,
            _ => last,
        };
        let (last, first) = match (last, first) {
            // ㄴㄹ, ㄹㄴ -> ㄹㄹ
            (4, 5) | (8 | 13 | 15, 2) => (8, 5),
            // ㅁ/ㅇ + ㄹ -> ㄴ
            (16 | 21, 5) => (last, 2),
            (_, 5) if nasal != last => (nasal, 2),
            (_, 2 | 6) => (nasal, first),
            // ㅎ, ㄶ, ㅀ + ㄱ/ㄷ/ㅈ -> ㅋ/ㅌ/ㅊ
            (6 | 15 | 27, 0 | 3 | 12) => {
                let rest = match last {
                    6 => 4,
                    15 => 8,
                    _ => 0,
                };
                (rest, if first == 0 { 15 } else if first == 3 { 16 } else { 14 })
            }
            // ㅅ, ㅈ, ㄺ, ㄵ + ㅎ -> ㅌ, ㅊ, ㅋ, ㅊ
            (19, 18) => (0, 16),
            (22, 18) => (0, 14),
            (9, 18) => (8, 15),
            (5, 18) => (4, 14),
            _ => continue,
        };
        let hangul = |code: u32| char::from_u32(0xac00 + code).unwrap_or_default();
        (out[i - 1], out[i]) = (hangul(a - a % 28 + last), hangul(b % 588 + first * 588));
    }
    out.into_iter().collect()
}

/// Metni espeak-ng'nin doğru okuyacağı biçime çevirir. `Err`: okunuşu bilinmeyen sözcük.
fn spoken(voice: &str, text: &str) -> Result<String, String> {
    Ok(match voice {
        "ja" => kana(text),
        "ko" => korean(text),
        "th" => thai(text)?,
        "he" => hebrew(text)?,
        // Ayrık yazılmış ড়, ঢ়, য় sonraki ünlüyü yutar; tek karakter olsun.
        "bn" => text.replace("\u{9a1}\u{9bc}", "\u{9dc}").replace("\u{9a2}\u{9bc}", "\u{9dd}").replace("\u{9af}\u{9bc}", "\u{9df}"),
        _ => text.into(),
    })
}

/// Model dosyasını `dir` içine kaydeder. Ad yalın olmalı (yol parçası yok).
pub fn import_model(dir: &Path, filename: &str, bytes: &[u8]) -> Result<(), String> {
    if filename.starts_with('.') || filename.contains(['/', '\\', '\0']) {
        return Err("Geçersiz dosya adı".into());
    }
    if !(filename.ends_with(".onnx") || filename.ends_with(".onnx.json")) {
        return Err("Yalnızca .onnx veya .onnx.json dosyası".into());
    }
    if bytes.is_empty() {
        return Err("Dosya boş".into());
    }
    if filename.ends_with(".json") && serde_json::from_slice::<serde_json::Value>(bytes).is_err() {
        return Err("Geçerli bir JSON dosyası değil".into());
    }
    // Geçici dosya + rename: yarım kopya model sanılmasın, mevcut symlink izlenmesin.
    let tmp = dir.join(format!(".{filename}.part"));
    let saved = fs::write(&tmp, bytes).and_then(|()| fs::rename(&tmp, dir.join(filename)));
    saved.map_err(|e| {
        let _ = fs::remove_file(&tmp);
        e.to_string()
    })
}

fn run(mut command: Command, text: &str, stdout: Stdio) -> bool {
    let Ok(mut child) = command.stdin(Stdio::piped()).stdout(stdout).stderr(Stdio::null()).spawn() else {
        return false;
    };
    // Sınırlı metin (MAX_CHARS) boru tamponuna sığar; yazma bloklanmaz.
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(text.as_bytes());
    }
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return status.success(),
            Ok(None) if start.elapsed() < TIMEOUT => thread::sleep(Duration::from_millis(20)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return false;
            }
        }
    }
}

pub fn synthesize(status: &TtsStatus, text: &str, lang_code: &str) -> Result<TtsResult, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("Seslendirilecek metin boş".into());
    }
    if text.chars().count() > MAX_CHARS {
        return Err("Metin seslendirme için çok uzun".into());
    }
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let wav = status.models_dir.join(format!(".tts-{}-{nanos}.wav", std::process::id()));
    let take = |ok: bool| {
        let bytes = if ok { fs::read(&wav).ok().filter(|b| b.starts_with(b"RIFF")) } else { None };
        let _ = fs::remove_file(&wav);
        bytes
    };
    let done = |engine, bytes: Vec<u8>| TtsResult { available: true, engine, wav_base64: Some(STANDARD.encode(bytes)), hint: None };

    if let (Some(piper), Some(model)) = (&status.piper_path, pick_model(&status.models, lang_code)) {
        let mut command = Command::new(piper);
        command.arg("--model").arg(status.models_dir.join(&model.file)).arg("--output_file").arg(&wav);
        // Piper her satırı ayrı ses sayar; tek satıra indir.
        let line = text.replace(['\r', '\n'], " ");
        if let Some(bytes) = take(run(command, &line, Stdio::null())) {
            return Ok(done("piper", bytes));
        }
    }
    if let Some(espeak) = &status.espeak_path {
        let voice = espeak_voice(lang_code);
        let mut command = Command::new(espeak);
        if !voice.is_empty() && voice.chars().all(|c| c.is_ascii_alphabetic() || c == '-') {
            command.arg("-v").arg(&voice);
        }
        if voice == "th" {
            // Varsayılan perde aralığında beş ton birbirine çok yakın.
            command.arg("-P").arg("99");
        }
        command.arg("--stdin").arg("--stdout");
        let spoken = match spoken(&voice, text) {
            Ok(spoken) => spoken,
            Err(word) => {
                let hint = format!("“{word}” sözcüğünün okunuşu bilinmiyor. Ses & TTS Ayarları'ndan bu dil için Piper .onnx modeli ve .onnx.json dosyasını içe aktarırsanız okunabilir.");
                return Ok(TtsResult { available: false, engine: "espeak", wav_base64: None, hint: Some(hint) });
            }
        };
        let out = File::create(&wav).map_err(|e| e.to_string())?;
        // Satır sonu olmazsa espeak-ng son harfi yutar.
        if let Some(bytes) = take(run(command, &(spoken + "\n"), out.into())) {
            return Ok(done("espeak", bytes));
        }
    }
    Ok(TtsResult { available: false, engine: "browser_fallback", wav_base64: None, hint: Some(HINT.into()) })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bare(dir: &Path) -> TtsStatus {
        TtsStatus { piper_path: None, espeak_path: None, models: models(dir), models_dir: dir.to_path_buf() }
    }

    #[test]
    fn model_language_matching() {
        assert_eq!(lang_of("de_DE-thorsten-medium.onnx"), "de-DE");
        assert_eq!(lang_of("en_US-amy-low.onnx"), "en-US");
        assert_eq!(lang_of("tr_TR-dfki-medium.onnx"), "tr-TR");
        let tmp = tempfile::tempdir().unwrap();
        for name in ["de_DE-thorsten-medium.onnx", "en_US-amy-low.onnx", "tr_TR-x.onnx"] {
            import_model(tmp.path(), name, b"m").unwrap();
        }
        assert!(pick_model(&models(tmp.path()), "de-DE").is_none(), "config olmadan kullanılmaz");
        import_model(tmp.path(), "de_DE-thorsten-medium.onnx.json", b"{}").unwrap();
        let found = models(tmp.path());
        assert_eq!(found.len(), 3);
        assert_eq!(pick_model(&found, "de-AT").unwrap().lang_code, "de-DE");
        assert!(pick_model(&found, "fr-FR").is_none());
        assert!(pick_model(&found, "").is_none());
    }

    #[test]
    fn import_rejects_bad_names_and_saves_good_ones() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("models");
        fs::create_dir(&dir).unwrap();
        for bad in ["../x.onnx", "a/x.onnx", "a\\x.onnx", ".onnx", "x.sh", "x.onnx.exe", "/etc/x.onnx"] {
            assert!(import_model(&dir, bad, b"m").is_err(), "{bad}");
        }
        assert!(import_model(&dir, "x.onnx", b"").is_err());
        assert!(import_model(&dir, "x.onnx.json", b"yok").is_err());
        assert!(!tmp.path().join("x.onnx").exists());
        import_model(&dir, "x.onnx", b"model").unwrap();
        assert_eq!(fs::read(dir.join("x.onnx")).unwrap(), b"model");
    }

    #[test]
    fn empty_text_and_fallback() {
        let tmp = tempfile::tempdir().unwrap();
        assert!(synthesize(&bare(tmp.path()), "  ", "de-DE").is_err());
        let result = synthesize(&bare(tmp.path()), "das Wasser", "de-DE").unwrap();
        assert!(!result.available);
        assert_eq!(result.engine, "browser_fallback");
        assert!(result.wav_base64.is_none() && result.hint.is_some());
    }

    #[test]
    fn new_languages_pick_voice_and_model() {
        for (lang, voice) in [("zh-CN", "cmn"), ("pt-BR", "pt-br"), ("en-US", "en-us"), ("ar", "ar"), ("hi-IN", "hi"), ("sv-SE", "sv"), ("", "")] {
            assert_eq!(espeak_voice(lang), voice, "{lang}");
        }
        let model = |file: &str| TtsModel { lang_code: lang_of(file), has_config: true, file: file.into() };
        let found = [model("ar_JO-kareem-medium.onnx"), model("pt_BR-faber-medium.onnx"), model("zh_CN-huayan-medium.onnx")];
        for (lang, code) in [("ar", "ar-JO"), ("pt-BR", "pt-BR"), ("zh-CN", "zh-CN")] {
            assert_eq!(pick_model(&found, lang).unwrap().lang_code, code);
        }
    }

    #[test]
    fn japanese_kanji_becomes_kana() {
        assert_eq!(kana("みず、abc"), "みず、abc");
        assert_eq!(kana("水"), "みず");
        assert_eq!(kana("日本語を勉強します"), "にほんごをべんきょうします");
        assert_eq!(kana("お金と図書館"), "おかねととしょかん");
        assert_eq!(kana("一 食べます。"), "いち たべます。");
    }

    #[test]
    fn hebrew_words_prefixes_and_marks() {
        let ok = |text: &str, want: &str| assert_eq!(hebrew(text).as_deref(), Ok(want), "{text}");
        ok("לחם", " [[l'eXem]] ");
        ok("לֶ֣חֶם", " [[l'eXem]] ");
        ok("בית ספר", " [[b'et s'efeR]] ");
        ok("בית־ספר", " [[b'et s'efeR]] ");
        // Sözlükte olmayan ek birleşimleri.
        ok("ושבבית", " [[veSebeb'ajit]] ");
        ok("מהבית", " [[mehab'ajit]] ");
        ok("ב-5", " [[be]]  [[Xam'eS]] ");
        ok("של-", " [[S'el]]  ");
        ok("כל־כך", " [[k'ol k'aX]] ");
        ok("\"שלום\", אמר.", "\" [[Sal'om]] \",  [[am'aR]] .");
        ok("צה״ל", " [[ts'ahal]] ");
        ok("12 hello, don't 12345", " [[St'ejm?esRe]]  hello, don't 12345");
        assert_eq!(hebrew("שלום קקגזצ"), Err("קקגזצ".into()));
        assert_eq!(hebrew("בקקגזצ"), Err("בקקגזצ".into()));
    }

    #[test]
    fn thai_is_split_into_words() {
        let ok = |text: &str, want: &str| assert_eq!(thai(text).as_deref(), Ok(want), "{text}");
        ok("น้ำ", " [[na:4m]] ");
        ok("นํ้า", " [[na:4m]] ");
        ok("ฉันกินข้าว", " [[tS;a1n]]  [[ki3nk_ha:u5]] ");
        ok("เด็กๆ", " [[de2k]]  [[de2k]] ");
        ok("๑๐ Wi-Fi", " [[si2p]]  Wi Fi");
        ok("12345", " [[nW2N]]  [[sO:1N]]  [[sa:1m]]  [[si:2]]  [[ha:5]] ");
        // En uzun ilk eşleşme (ทำเล) sonda okunmayan harf bırakır; geri izlenir.
        ok("ทำเลย", " [[t_ha3m]]  [[l@i3]] ");
        assert_eq!(thai("น้ำ น้ำฮฮฮ น้ำ"), Err("น้ำฮฮฮ".into()));
    }

    #[test]
    fn korean_and_bengali_are_adapted() {
        for (text, want) in [
            ("국물", "궁물"), ("신라", "실라"), ("한국말", "한궁말"), ("좋다", "조타"), ("입니다", "임니다"), ("독립", "동닙"),
            ("설날", "설랄"), ("앉히다", "안치다"), ("심리", "심니"), ("한국어 abc", "한국어 abc"), ("안녕하세요", "안녕하세요"),
        ] {
            assert_eq!(korean(text), want);
        }
        assert_eq!(spoken("bn", "প\u{9a1}\u{9bc}া গা\u{9a2}\u{9bc} হ\u{9af}\u{9bc}").unwrap(), "প\u{9dc}া গা\u{9dd} হ\u{9df}");
    }

    #[test]
    fn unknown_word_is_named_instead_of_misread() {
        let tmp = tempfile::tempdir().unwrap();
        let status = TtsStatus { espeak_path: Some("/yok".into()), ..bare(tmp.path()) };
        let result = synthesize(&status, "קקגזצ", "he-IL").unwrap();
        assert!(!result.available && result.engine == "espeak" && result.wav_base64.is_none());
        assert!(result.hint.unwrap().starts_with("“קקגזצ” sözcüğünün okunuşu bilinmiyor."));
        assert_eq!(fs::read_dir(tmp.path()).unwrap().count(), 0);
    }

    /// Gerçek motorla elle: `PATH=<espeak-ng dizini>:$PATH cargo test real_engine -- --ignored --nocapture`.
    #[test]
    #[ignore = "espeak-ng gerekir"]
    fn real_engine_speaks_every_language() {
        let tmp = tempfile::tempdir().unwrap();
        let status = status(tmp.path());
        assert!(status.espeak_path.is_some(), "espeak-ng PATH'te yok");
        for (lang, text) in [
            ("de-DE", "das Wasser"), ("en-US", "the water"), ("zh-CN", "你好，水"), ("hi-IN", "पानी"),
            ("es-ES", "el agua"), ("ar", "مرحبا"), ("fr-FR", "l'eau"), ("pt-BR", "a água"),
            ("ru-RU", "вода"), ("tr-TR", "su"), ("ja-JP", "日本語を勉強します"), ("sv-SE", "vattnet"),
            ("bn-BD", "পড়া"), ("ur-PK", "پانی"), ("id-ID", "air"), ("vi-VN", "nước"),
            ("ko-KR", "국물"), ("fa-IR", "آب"), ("it-IT", "l'acqua"), ("th-TH", "ฉันกินข้าว"),
            ("pl-PL", "woda"), ("ms-MY", "air"), ("af-ZA", "die water"), ("ro-RO", "apa"),
            ("sr-RS", "вода"), ("he-IL", "הלחם בבית"), ("hu-HU", "a víz"), ("hy-AM", "ջուր"),
            ("el-GR", "το νερό"),
        ] {
            let result = synthesize(&status, text, lang).unwrap();
            assert_eq!(result.engine, "espeak", "{lang}");
            let wav = STANDARD.decode(result.wav_base64.unwrap()).unwrap();
            let rate = u32::from_le_bytes(wav[24..28].try_into().unwrap());
            let samples: Vec<f64> = wav[44..].chunks_exact(2).map(|b| f64::from(i16::from_le_bytes([b[0], b[1]]))).collect();
            let seconds = samples.len() as f64 / f64::from(rate);
            let rms = (samples.iter().map(|s| s * s).sum::<f64>() / samples.len() as f64).sqrt();
            println!("{lang:6} {text}: {seconds:.2} sn, RMS {rms:.0}");
            assert!(seconds > 0.2 && rms > 300.0, "{lang}");
        }
    }

    /// Gerçek piper/espeak yerine aynı argümanları alan kabuk betikleri.
    #[test]
    fn piper_then_espeak_output_is_returned() {
        use std::os::unix::fs::PermissionsExt;
        let tmp = tempfile::tempdir().unwrap();
        let script = |name: &str, body: &str| {
            let path = tmp.path().join(name);
            fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
            fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
            path
        };
        import_model(tmp.path(), "de_DE-t.onnx", b"m").unwrap();
        import_model(tmp.path(), "de_DE-t.onnx.json", b"{}").unwrap();
        let mut status = bare(tmp.path());
        status.piper_path = Some(script("piper", "cat >/dev/null; printf RIFFpiper > \"$4\""));
        status.espeak_path = Some(script("espeak", "cat >/dev/null; printf RIFFespeak"));
        assert_eq!(synthesize(&status, "Wasser", "de-DE").unwrap().engine, "piper");
        assert_eq!(synthesize(&status, "water", "en-US").unwrap().engine, "espeak");
        status.piper_path = Some(script("broken", "exit 1"));
        assert_eq!(synthesize(&status, "Wasser", "de-DE").unwrap().engine, "espeak");
        assert!(!fs::read_dir(tmp.path()).unwrap().any(|e| e.unwrap().file_name().to_string_lossy().ends_with(".wav")));
    }
}
