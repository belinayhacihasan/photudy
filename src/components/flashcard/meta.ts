import type { CardTheme, FsrsState } from "../../lib/ipc";
import { getLang, getLocale, translate } from "../../lib/i18n";

export const THEMES: CardTheme[] = ["classic-cream", "physics-chalkboard", "pastel-card", "night-neon"];

/** Deck seslendirme dilleri (arayüz dilinden bağımsız). */
export const LANGUAGES: [code: string, flag: string][] = [
  ["de-DE", "🇩🇪"],
  ["en-US", "🇺🇸"],
  ["tr-TR", "🇹🇷"],
  ["fr-FR", "🇫🇷"],
  ["es-ES", "🇪🇸"],
  ["ja-JP", "🇯🇵"],
  ["zh-CN", "🇨🇳"],
  ["hi-IN", "🇮🇳"],
  ["ar", "🇸🇦"],
  ["pt-BR", "🇧🇷"],
  ["ru-RU", "🇷🇺"],
  ["sv-SE", "🇸🇪"],
  ["bn-BD", "🇧🇩"],
  ["ur-PK", "🇵🇰"],
  ["id-ID", "🇮🇩"],
  ["vi-VN", "🇻🇳"],
  ["ko-KR", "🇰🇷"],
  ["fa-IR", "🇮🇷"],
  ["it-IT", "🇮🇹"],
  ["th-TH", "🇹🇭"],
  ["pl-PL", "🇵🇱"],
  ["ms-MY", "🇲🇾"],
  ["af-ZA", "🇿🇦"],
  ["ro-RO", "🇷🇴"],
  ["sr-RS", "🇷🇸"],
  ["he-IL", "🇮🇱"],
  ["hu-HU", "🇭🇺"],
  ["hy-AM", "🇦🇲"],
  ["el-GR", "🇬🇷"],
];

export const languageName = (code: string) => new Intl.DisplayNames(getLocale(), { type: "language" }).of(code.split("-")[0]) ?? code;

export const langBadge = (code: string | null) => {
  if (!code) return translate(getLang(), "deck.customBadge");
  const known = LANGUAGES.find(([c]) => c === code);
  return known ? `${known[1]} ${code}` : code;
};

/** Rust `fsrs::label` metni Türkçe; arayüz dilinde `interval_secs` üzerinden yeniden biçimlenir (aynı yuvarlama). */
export function formatInterval(secs: number): string {
  const day = 86_400;
  const round = (unit: number) => Math.floor((secs + unit / 2) / unit);
  const tenth = (unit: number) => (Math.round((secs / unit) * 10) / 10).toLocaleString(getLocale());
  const t = (unit: "min" | "hour" | "day" | "month" | "year", v: number | string) => translate(getLang(), `fsrs.${unit}`, { v });
  if (secs < 3600) return t("min", Math.max(1, round(60)));
  if (secs < day) return t("hour", round(3600));
  if (secs < 30 * day) return t("day", round(day));
  if (secs < 365 * day) return t("month", tenth(30 * day));
  return t("year", tenth(365 * day));
}

export function statusText(fsrs: FsrsState, dueAt: string | null): string {
  const phase = translate(getLang(), `phase.${fsrs.state}`);
  if (fsrs.state === "New" || !dueAt) return phase;
  const due = new Date(dueAt);
  const when = due.getTime() <= Date.now() ? translate(getLang(), "phase.now") : due.toLocaleString(getLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `${phase} · ${when}`;
}

/** `ön ; arka` ya da sekme ayrılmış satırlar. Sekme varsa o ayırıcıdır (metinde `;` kalabilir). */
export function parseBulk(text: string) {
  const items: { front: string; back: string }[] = [];
  const bad: number[] = [];
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const at = line.includes("\t") ? line.indexOf("\t") : line.search(/[;；؛]/);
    const front = line.slice(0, at).trim();
    const back = line.slice(at + 1).trim();
    if (at < 0 || !front || !back) bad.push(i + 1);
    else items.push({ front, back });
  });
  return { items, bad };
}
