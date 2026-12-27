// Rust ve tarayıcı önizlemesi hata/uyarı metinlerini Türkçe üretir; burada arayüz diline çevrilir.
// Kalıplar tek yerde: locales/tr/messages.ts. Yeni Rust metni oraya, çevirileri diğer dillerin messages.ts dosyasına eklenir.
// Listede olmayan metin (işletim sistemi hatası vb.) olduğu gibi gösterilir.
import { content, getLang } from "./i18n";
import type { Messages } from "./locales/en/messages";
import { messages as turkish } from "./locales/tr/messages";

const escape = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERNS = (Object.keys(turkish) as (keyof Messages)[]).map((key) => ({
  key,
  re: new RegExp(`^(?:Error: )?${turkish[key].split(/\{\d\}/).map(escape).join("([\\s\\S]*)")}$`),
}));

export function translateMessage(message: string): string {
  if (!message) return message;
  const own = content(getLang()).messages;
  // pdf.js hataları İngilizce gelir.
  if (/^(Error: )?InvalidPDFException/.test(message)) return own.notPdf;
  if (/^(Error: )?PasswordException/.test(message)) return own.pdfLocked;
  // Tarayıcı önizlemesindeki "simülasyon" etiketi (motor adı / proxy adresi).
  if (message.includes(turkish.simulation)) return message.replace(turkish.simulation, own.simulation);
  for (const { key, re } of PATTERNS) {
    const match = re.exec(message);
    if (match) return own[key].replace(/\{(\d)\}/g, (_, i) => match[Number(i)]);
  }
  return message;
}
