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

/// espeak-ng kanji okuyamaz ("Chinese letter" der): sözcükleri IPADIC okunuşuyla kanaya çevirir, en uzun eşleşme.
/// Sözlük (1,5 MB gömülü) yalnız ilk Japonca metinde açılır. Kaynak ve lisans: `src-tauri/data/`.
fn kana(text: &str) -> String {
    static WORDS: OnceLock<String> = OnceLock::new();
    static MAP: OnceLock<HashMap<&str, &str>> = OnceLock::new();
    let is_kanji = |c: char| matches!(c, '\u{3005}' | '\u{3400}'..='\u{9fff}' | '\u{f900}'..='\u{faff}');
    if !text.contains(is_kanji) {
        return text.into();
    }
    let map = MAP.get_or_init(|| {
        let words = WORDS.get_or_init(|| {
            let mut out = String::new();
            // Gömülü veri; bozuksa sözlük boş kalır, metin olduğu gibi okunur.
            let _ = GzDecoder::new(&include_bytes!("../data/ja_readings.tsv.gz")[..]).read_to_string(&mut out);
            out
        });
        words.lines().filter_map(|l| l.split_once('\t')).collect()
    });
    // Sözlükteki en uzun sözcükten uzun dilim aranmaz.
    const LONGEST: usize = 17;
    let (mut out, mut rest) = (String::new(), text);
    while let Some(first) = rest.chars().next() {
        let ends: Vec<usize> = rest.char_indices().take(LONGEST).map(|(i, c)| i + c.len_utf8()).collect();
        match ends.iter().rev().find_map(|&end| Some((end, map.get(&rest[..end])?))) {
            Some((end, reading)) => {
                out.push_str(reading);
                rest = &rest[end..];
            }
            None => {
                out.push(first);
                rest = &rest[first.len_utf8()..];
            }
        }
    }
    out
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
        command.arg("--stdin").arg("--stdout");
        let out = File::create(&wav).map_err(|e| e.to_string())?;
        let spoken = if voice == "ja" { kana(text) } else { text.into() };
        if let Some(bytes) = take(run(command, &spoken, out.into())) {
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
