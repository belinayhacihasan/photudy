// Rust ve tarayıcı önizlemesi hata/uyarı metinlerini Türkçe üretir; arayüz dili farklıysa burada çevrilir.
// Listede olmayan metin (işletim sistemi hatası vb.) olduğu gibi gösterilir.
import { getLang } from "./i18n";

type Row = [turkish: string, en: string, de: string];

/** `*` yakalanan parça; çeviride `$1`, `$2`. */
const ROWS: Row[] = [
  ["Kayıt bulunamadı", "Record not found", "Eintrag nicht gefunden"],
  ["Başlık boş olamaz", "Title cannot be empty", "Der Titel darf nicht leer sein"],
  ["Bitiş, başlangıçtan önce olamaz", "End cannot be before start", "Das Ende darf nicht vor dem Beginn liegen"],
  ["Geçersiz etkinlik tipi: *", "Invalid event type: $1", "Ungültige Terminart: $1"],
  ["Geçersiz tarih", "Invalid date", "Ungültiges Datum"],
  ["Öncelik 1-3 olmalı", "Priority must be 1-3", "Priorität muss 1–3 sein"],
  ["Görev * bu güne ait değil", "Task $1 does not belong to this day", "Aufgabe $1 gehört nicht zu diesem Tag"],
  ["Dosya geçerli bir PDF değil", "The file is not a valid PDF", "Die Datei ist kein gültiges PDF"],
  ["PDF bulunamadı", "PDF not found", "PDF nicht gefunden"],
  ["PDF okunamadı: *", "Could not read PDF: $1", "PDF konnte nicht gelesen werden: $1"],
  ["PDF verisi alınamadı", "No PDF data received", "Keine PDF-Daten erhalten"],
  ["Yer imleri geçerli bir JSON dizisi olmalı", "Bookmarks must be a valid JSON array", "Lesezeichen müssen ein gültiges JSON-Array sein"],
  ["Kitap bulunamadı", "Book not found", "Buch nicht gefunden"],
  ["Defter bulunamadı", "Notebook not found", "Notizbuch nicht gefunden"],
  ["Sayfa bulunamadı", "Page not found", "Seite nicht gefunden"],
  ["Sayfa içeriği geçerli JSON nesnesi olmalı", "Page content must be a valid JSON object", "Der Seiteninhalt muss ein gültiges JSON-Objekt sein"],
  ["Not bulunamadı", "Note not found", "Notiz nicht gefunden"],
  ["Geçersiz renk", "Invalid color", "Ungültige Farbe"],
  ["Geçersiz vurgu alanı", "Invalid highlight area", "Ungültiger Markierungsbereich"],
  ["Not metni çok uzun", "The note is too long", "Die Notiz ist zu lang"],
  ["Geçersiz sayfa numarası", "Invalid page number", "Ungültige Seitenzahl"],
  ["Geçersiz not türü", "Invalid note type", "Ungültiger Notiztyp"],
  ["Dosya yazılamadı: *", "Could not write file: $1", "Datei konnte nicht geschrieben werden: $1"],
  ["Dosya bulunamadı: *", "File not found: $1", "Datei nicht gefunden: $1"],
  ["Geçersiz dosya yolu", "Invalid file path", "Ungültiger Dateipfad"],
  ["Benzersiz dosya adı üretilemedi", "Could not create a unique file name", "Kein eindeutiger Dateiname möglich"],
  ["Deck adı boş olamaz", "Deck name cannot be empty", "Der Stapelname darf nicht leer sein"],
  ["Ön yüz boş olamaz", "Front cannot be empty", "Die Vorderseite darf nicht leer sein"],
  ["Arka yüz boş olamaz", "Back cannot be empty", "Die Rückseite darf nicht leer sein"],
  ["Deck bulunamadı", "Deck not found", "Stapel nicht gefunden"],
  ["Kart bulunamadı", "Card not found", "Karte nicht gefunden"],
  ["Geçersiz dil kodu", "Invalid language code", "Ungültiger Sprachcode"],
  ["Geçersiz kart teması", "Invalid card theme", "Ungültiges Kartendesign"],
  ["Puan 1-4 olmalı", "Rating must be 1-4", "Bewertung muss 1–4 sein"],
  ["Tarayıcı deposu dolu", "Browser storage is full", "Der Browserspeicher ist voll"],
  ["Geçersiz dosya adı", "Invalid file name", "Ungültiger Dateiname"],
  ["Yalnızca .onnx veya .onnx.json dosyası", "Only .onnx or .onnx.json files", "Nur .onnx- oder .onnx.json-Dateien"],
  ["Dosya boş", "The file is empty", "Die Datei ist leer"],
  ["Geçerli bir JSON dosyası değil", "Not a valid JSON file", "Keine gültige JSON-Datei"],
  ["Seslendirilecek metin boş", "No text to read aloud", "Kein Text zum Vorlesen"],
  ["Metin seslendirme için çok uzun", "Text is too long to read aloud", "Der Text ist zum Vorlesen zu lang"],
  ["Model içe aktarma yalnızca masaüstü uygulamasında çalışır", "Model import only works in the desktop app", "Modellimport funktioniert nur in der Desktop-App"],
  ["Model verisi alınamadı", "No model data received", "Keine Modelldaten erhalten"],
  ["Dosya adı eksik", "File name missing", "Dateiname fehlt"],
  [
    "Daha iyi ses için Ses & TTS Ayarları'ndan lokal Piper .onnx modeli ve .onnx.json dosyasını içe aktarın; Piper veya espeak-ng kurulu olmalı.",
    "For a better voice, import a local Piper .onnx model and its .onnx.json file under Voice & TTS settings; Piper or espeak-ng must be installed.",
    "Für eine bessere Stimme importiere unter Stimme & TTS ein lokales Piper-.onnx-Modell samt .onnx.json; Piper oder espeak-ng muss installiert sein.",
  ],
  ["Tarayıcı önizlemesinde yalnızca lokal tarayıcı sesi kullanılır.", "The browser preview only uses local browser voices.", "Die Browser-Vorschau nutzt nur lokale Browser-Stimmen."],
  ["Geçersiz süre", "Invalid duration", "Ungültige Dauer"],
  ["Geçersiz zaman aralığı", "Invalid time range", "Ungültiger Zeitraum"],
  ["İstatistik okunamadı", "Could not read statistics", "Statistik konnte nicht gelesen werden"],
  ["Geçersiz kural türü", "Invalid rule type", "Ungültiger Regeltyp"],
  ["Geçersiz kural modu", "Invalid rule mode", "Ungültiger Regelmodus"],
  ["Geçerli bir alan adı girin*", "Enter a valid domain (e.g. wikipedia.org; use punycode for non-ASCII names)", "Gib eine gültige Domain ein (z. B. wikipedia.org; Umlaut-Domains als Punycode)"],
  ["Uygulama adı boş olamaz", "App name cannot be empty", "Der App-Name darf nicht leer sein"],
  ["Çökme bekçisi başlatılamadı: *", "Could not start crash guard: $1", "Absturzwächter konnte nicht gestartet werden: $1"],
  ["Fail-safe dosyası yazılamadı: *", "Could not write fail-safe file: $1", "Fail-safe-Datei konnte nicht geschrieben werden: $1"],
  ["Fail-safe dosyası okunamadı, sistem proxy ayarlarını kontrol edin: *", "Could not read fail-safe file, check your system proxy settings: $1", "Fail-safe-Datei nicht lesbar, prüfe die Systemproxy-Einstellungen: $1"],
  ["Fail-safe dosyası yok", "Fail-safe file missing", "Fail-safe-Datei fehlt"],
  ["Bazı ayarlar geri alınamadı: *", "Some settings could not be restored: $1", "Einige Einstellungen konnten nicht zurückgesetzt werden: $1"],
  ["Başka bir Photudy penceresi odak modunda", "Another Photudy window is in focus mode", "Ein anderes Photudy-Fenster ist im Fokusmodus"],
  ["Bildirim engellenemedi: *", "Could not silence notifications: $1", "Benachrichtigungen konnten nicht stummgeschaltet werden: $1"],
  ["Sistem proxy ayarlanamadı: *", "Could not set system proxy: $1", "Systemproxy konnte nicht gesetzt werden: $1"],
  ["Site filtresi başlatılamadı: *", "Could not start site filter: $1", "Website-Filter konnte nicht gestartet werden: $1"],
  ["Ruh hali kaydı bulunamadı", "Mood entry not found", "Stimmungseintrag nicht gefunden"],
  ["Geçersiz ruh hali", "Invalid mood", "Ungültige Stimmung"],
  ["Geçersiz adres: yalnızca http:// veya https:// kabul edilir", "Invalid address: only http:// or https:// is allowed", "Ungültige Adresse: nur http:// oder https:// erlaubt"],
  ["Tarayıcı açılamadı: *", "Could not open the browser: $1", "Browser konnte nicht geöffnet werden: $1"],
  ["Link adı boş olamaz", "Link name cannot be empty", "Der Linkname darf nicht leer sein"],
  ["Link bulunamadı", "Link not found", "Link nicht gefunden"],
  ["Geçersiz kategori", "Invalid category", "Ungültige Kategorie"],
  ["Bilinmeyen şablon", "Unknown template", "Unbekannte Vorlage"],
  ["Fotoğraf bulunamadı", "Photo not found", "Foto nicht gefunden"],
  ["Yalnızca geçerli PNG, JPG veya WEBP eklenebilir", "Only valid PNG, JPG or WEBP files can be added", "Nur gültige PNG-, JPG- oder WEBP-Dateien"],
  ["Fotoğraf 20 MB sınırını aşıyor", "The photo exceeds the 20 MB limit", "Das Foto überschreitet 20 MB"],
  ["Fotoğraf okunamadı: *", "Could not read photo: $1", "Foto konnte nicht gelesen werden: $1"],
  ["Fotoğraf silinemedi: *", "Could not delete photo: $1", "Foto konnte nicht gelöscht werden: $1"],
  ["Fotoğraf verisi alınamadı", "No photo data received", "Keine Fotodaten erhalten"],
  ["Fotoğraf bilgisi eksik", "Photo information missing", "Fotoangaben fehlen"],
  ["Yedek, uygulamanın veri klasörüne kaydedilemez", "The backup cannot be saved inside the app's data folder", "Die Sicherung kann nicht im Datenordner der App gespeichert werden"],
  ["Mesaj türü boş olamaz", "Message type cannot be empty", "Der Nachrichtentyp darf nicht leer sein"],
  ["Mesaj içeriği geçerli JSON nesnesi olmalı", "Message content must be a valid JSON object", "Der Nachrichteninhalt muss ein gültiges JSON-Objekt sein"],
  ["Geçerli bir Photudy tarayıcı yedeği (.json) değil", "Not a valid Photudy browser backup (.json)", "Keine gültige Photudy-Browsersicherung (.json)"],
  ["Geçersiz yedek dosyası: zip okunamadı", "Invalid backup file: cannot read zip", "Ungültige Sicherungsdatei: ZIP nicht lesbar"],
  ["Geçersiz yedek dosyası: Photudy yedeği değil", "Invalid backup file: not a Photudy backup", "Ungültige Sicherungsdatei: keine Photudy-Sicherung"],
  ["Geçersiz yedek dosyası: çok büyük", "Invalid backup file: too large", "Ungültige Sicherungsdatei: zu groß"],
  ["Geçersiz yedek dosyası: veritabanı yok", "Invalid backup file: no database", "Ungültige Sicherungsdatei: keine Datenbank"],
  ["Geçersiz yedek dosyası: veritabanı bozuk", "Invalid backup file: database is corrupt", "Ungültige Sicherungsdatei: Datenbank beschädigt"],
  ["Geçersiz yedek dosyası: *", "Invalid backup file: $1", "Ungültige Sicherungsdatei: $1"],
  ["Bu yedek daha yeni bir Photudy sürümünden; önce uygulamayı güncelleyin", "This backup is from a newer Photudy version; update the app first", "Diese Sicherung stammt aus einer neueren Photudy-Version; aktualisiere zuerst die App"],
  ["Yedekleme hatası: *", "Backup error: $1", "Sicherungsfehler: $1"],
  ["Geçersiz veri yolu", "Invalid data path", "Ungültiger Datenpfad"],
];

const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERNS = ROWS.map(([from, en, de]) => ({
  re: new RegExp(`^(?:Error: )?${from.split("*").map(escape).join("([\\s\\S]*)")}$`),
  en,
  de,
}));

export function translateMessage(message: string): string {
  const lang = getLang();
  if (!message || lang === "tr") return message;
  // Tarayıcı önizlemesindeki "simülasyon" etiketi (motor adı / proxy adresi).
  if (message.includes("simülasyon")) return message.replace("simülasyon", lang === "de" ? "Simulation" : "simulation");
  for (const p of PATTERNS) {
    const match = p.re.exec(message);
    if (match) return p[lang].replace(/\$(\d)/g, (_, i) => match[Number(i)]);
  }
  return message;
}
