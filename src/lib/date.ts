import { getLocale } from "./i18n";
// Gün anahtarları yerel saatte "YYYY-MM-DD"; hesaplar öğlen üzerinden (yaz saati kaymasın).
const pad = (n: number) => String(n).padStart(2, "0");

export const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (key: string) => new Date(`${key}T12:00:00`);
export const today = () => toKey(new Date());

export function addDays(key: string, n: number) {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** Ayın 1'ine sabitler; 31 Ocak + 1 ay Mart'a taşmaz. */
export function addMonths(key: string, n: number) {
  const d = fromKey(key);
  return toKey(new Date(d.getFullYear(), d.getMonth() + n, 1, 12));
}

/** Pazartesi başlangıçlı hafta. */
export const weekStart = (key: string) => addDays(key, -((fromKey(key).getDay() + 6) % 7));

export const daysBetween = (from: string, to: string) =>
  Math.round((fromKey(to).getTime() - fromKey(from).getTime()) / 86_400_000);

export const formatDay = (key: string, options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", weekday: "long" }) =>
  fromKey(key).toLocaleDateString(getLocale(), options);

export const formatStamp = (iso: string) =>
  new Date(iso).toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "medium" });
