import { translate, type Key, type Params, type UiLang } from "../../lib/i18n";
import type { PhotonContext } from "../../lib/ipc";

export interface Line {
  me?: boolean;
  /** İtalik sahne yönlendirmesi. */
  action?: string;
  text: string;
}

const used = new Map<string, number[]>();

/** Tekrar önleyici seçim: havuz tükenmeden aynı öğe gelmez, art arda da tekrarlanmaz. */
export function pickIndex(pool: string, size: number): number {
  let seen = used.get(pool) ?? [];
  if (seen.length >= size) seen = seen.slice(-1).filter(() => size > 1);
  const free = Array.from({ length: size }, (_, i) => i).filter((i) => !seen.includes(i));
  const i = free[Math.floor(Math.random() * free.length)];
  used.set(pool, [...seen, i]);
  return i;
}

export const pick = <T>(pool: string, items: T[]): T => items[pickIndex(pool, items.length)];

type T = (key: Key, params?: Params) => string;
const tr = (lang: UiLang): T => (key, params) => translate(lang, key, params);
/** Dil değişince sohbet yeniden çizilsin: satır metin değil, dile bağlı üretici saklanır. */
export type Turn = (lang: UiLang) => Line;

const when = (t: T, days: number) => (days <= 0 ? t("engine.today") : days === 1 ? t("engine.tomorrow") : t("engine.inDays", { n: days }));

function examLine(c: PhotonContext): Turn | null {
  const e = c.upcoming.find((u) => u.type === "exam") ?? c.upcoming[0];
  if (!e) return null;
  return (lang) => {
    const t = tr(lang);
    const what = t(`engine.${e.type}`, { title: e.title, when: when(t, e.days_left) });
    return {
      action: t("engine.calendarAction"),
      text: e.days_left <= 1 ? t("engine.examSoon", { what }) : t("engine.examSplit", { what, days: e.days_left }),
    };
  };
}

function taskLine(c: PhotonContext): Turn | null {
  const { completed: done, total, partial } = c.tasks;
  if (partial.length) {
    const p = pick("partial", partial);
    return (lang) => {
      const t = tr(lang);
      const quote = p.progress_note.replace(/[\s.,;:…]+$/, ""); // “bitti.”; olmasın
      const note = quote ? t("engine.taskNote", { note: quote }) : t("engine.taskNoNote");
      return { action: t("engine.taskAction"), text: t("engine.taskPartial", { title: p.title, pct: p.progress_pct }) + note };
    };
  }
  if (total && done === total) return (lang) => ({ action: translate(lang, "engine.allDoneAction"), text: translate(lang, "engine.allDone", { total }) });
  if (total) return (lang) => ({ text: translate(lang, "engine.someDone", { done, total }) });
  return null;
}

function focusLine(c: PhotonContext): Turn {
  const f = c.focus;
  if (f.today_minutes)
    return (lang) => ({ action: translate(lang, "engine.focusAction"), text: translate(lang, "engine.focusToday", { minutes: f.today_minutes, sessions: f.today_sessions }) });
  if (f.week_minutes) return (lang) => ({ text: translate(lang, "engine.focusWeek", { minutes: f.week_minutes }) });
  return (lang) => ({ text: translate(lang, "engine.focusNone") });
}

function cardLine(c: PhotonContext): Turn | null {
  const { due, reviewed_today } = c.cards;
  if (due) return (lang) => ({ action: translate(lang, "engine.cardAction"), text: translate(lang, "engine.cardsDue", { n: due }) });
  if (reviewed_today) return (lang) => ({ text: translate(lang, "engine.cardsDone", { n: reviewed_today }) });
  return null;
}

const isNight = (c: PhotonContext) => c.hour >= 23 || c.hour < 5;

function nightLine(c: PhotonContext): Turn | null {
  if (!isNight(c)) return null;
  return (lang) => ({ action: translate(lang, "engine.nightAction"), text: translate(lang, "engine.night", { hour: String(c.hour).padStart(2, "0") }) });
}

/** "Bugünkü durumumu yorumla": yalnızca gerçek veriden cümle kurar. */
export function report(c: PhotonContext): Turn[] {
  return [nightLine(c), examLine(c), taskLine(c), focusLine(c), cardLine(c)].filter((l): l is Turn => l !== null);
}

export function greeting(c: PhotonContext, name: string): Turn[] {
  const key = isNight(c) ? "engine.helloNight" : c.hour < 12 ? "engine.helloMorning" : c.hour < 18 ? "engine.helloNoon" : "engine.helloEvening";
  const intro: Turn = (lang) => ({
    action: translate(lang, "engine.waveAction"),
    text: translate(lang, "engine.intro", { hello: translate(lang, key), name: name ? `, ${name}` : "" }),
  });
  return [intro]; // Rapor "günümü yorumla" düğmesinde; burada tekrar etme.
}

/** Köşe balonu için tek satır. */
export function headline(c: PhotonContext, lang: UiLang): string {
  const t = tr(lang);
  if (isNight(c)) return t("engine.lateHeadline");
  const e = c.upcoming[0];
  if (e && e.days_left <= 3) return t("engine.headEvent", { title: e.title, when: when(t, e.days_left) });
  const task = c.tasks.partial[0];
  if (task) return t("engine.headTask", { title: task.title, pct: task.progress_pct });
  if (c.cards.due) return t("engine.headCards", { n: c.cards.due });
  if (c.focus.today_minutes) return t("engine.headFocus", { minutes: c.focus.today_minutes });
  return t("engine.headIdle");
}
