import { translate, type Key, type Params, type UiLang } from "../../lib/i18n";
import { LANGS } from "../../lib/locales/langs";
import type { PhotonContext } from "../../lib/ipc";
import { anecdotes, moods, tactics } from "./content";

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

export const pick = <T>(pool: string, items: readonly T[]): T => items[pickIndex(pool, items.length)];

type T = (key: Key, params?: Params) => string;
const tr = (lang: UiLang): T => (key, params) => translate(lang, key, params);

const when = (t: T, days: number) => (days <= 0 ? t("engine.today") : days === 1 ? t("engine.tomorrow") : t("engine.inDays", { n: days }));

/** Kaydedilecek sohbet satırı: metin değil veri; dil değişince yeniden çizilir. */
export interface Draft {
  me: boolean;
  kind: string;
  payload: Record<string, unknown>;
}

const bot = (kind: string, payload: Draft["payload"] = {}): Draft => ({ me: false, kind, payload });
export const mine = (kind: string, payload: Draft["payload"] = {}): Draft => ({ me: true, kind, payload });

// Eski/bozuk kayıt: çizici hata atar, satır atlanır.
const found = <X,>(x: X | undefined): X => {
  if (x === undefined) throw new Error("photon payload");
  return x;
};
const str = (v: unknown) => found(typeof v === "string" ? v : undefined);
const num = (v: unknown) => found(typeof v === "number" ? v : undefined);
const oneOf = <X extends string>(v: unknown, list: readonly X[]) => found(list.find((x) => x === v));
const byId = <X extends { id: string }>(list: readonly X[], id: unknown) => found(list.find((x) => x.id === id));

const ASKS = ["photon.askReport", "photon.askTactic", "photon.askStory", "photon.askStuck", "photon.doneMsg"] as const;
const HELLOS = ["engine.helloNight", "engine.helloMorning", "engine.helloNoon", "engine.helloEvening"] as const;
const EVENTS = ["exam", "homework", "exam_registration", "study_plan"] as const;

type Body = Omit<Line, "me">;
const RENDER: Record<string, (p: Draft["payload"], t: T, lang: UiLang) => Body> = {
  ask: (p, t) => ({ text: t(oneOf(p.key, ASKS)) }),
  askMood: (p, _t, lang) => ({ text: byId(moods(lang), p.mood).label }),
  intro: (p, t) => {
    const name = str(p.name);
    return { action: t("engine.waveAction"), text: t(name ? "engine.introNamed" : "engine.intro", { hello: t(oneOf(p.hello, HELLOS)), name }) };
  },
  night: (p, t) => ({ action: t("engine.nightAction"), text: t("engine.night", { hour: String(num(p.hour)).padStart(2, "0") }) }),
  upcoming: (p, t) => {
    const days = num(p.days);
    const what = t(`engine.${oneOf(p.type, EVENTS)}`, { title: str(p.title), when: when(t, days) });
    return { action: t("engine.calendarAction"), text: days <= 1 ? t("engine.examSoon", { what }) : t("engine.examSplit", { what, n: days }) };
  },
  partial: (p, t) => {
    const quote = str(p.note).replace(/[\s.,;:…]+$/, ""); // “bitti.”; olmasın
    const note = quote ? t("engine.taskNote", { note: quote }) : t("engine.taskNoNote");
    return { action: t("engine.taskAction"), text: t("engine.taskPartial", { title: str(p.title), pct: num(p.pct) }) + note };
  },
  allDone: (p, t) => ({ action: t("engine.allDoneAction"), text: t("engine.allDone", { total: num(p.total) }) }),
  someDone: (p, t) => ({ text: t("engine.someDone", { done: num(p.done), total: num(p.total) }) }),
  focusToday: (p, t) => ({ action: t("engine.focusAction"), text: t("engine.focusToday", { n: num(p.minutes), sessions: num(p.sessions) }) }),
  focusWeek: (p, t) => ({ text: t("engine.focusWeek", { n: num(p.minutes) }) }),
  focusNone: (_p, t) => ({ text: t("engine.focusNone") }),
  cardsDue: (p, t) => ({ action: t("engine.cardAction"), text: t("engine.cardsDue", { n: num(p.n) }) }),
  cardsDone: (p, t) => ({ text: t("engine.cardsDone", { n: num(p.n) }) }),
  tactic: (p, t, lang) => {
    const { title, why, steps } = byId(tactics(lang), p.id);
    return { action: t("photon.tacticAction"), text: t("photon.tacticText", { title, why, step: steps[0] }) };
  },
  story: (p, t, lang) => {
    const a = byId(anecdotes(lang), p.id);
    return { action: t("photon.storyAction"), text: `${a.title} (${a.who}): ${a.fact}` };
  },
  lesson: (p, t, lang) => {
    const { penguin, lesson } = byId(anecdotes(lang), p.id);
    return { action: t("photon.storyAside"), text: t("photon.storyLesson", { penguin, lesson }) };
  },
  // Yanıt kimliği "<ruh hali>-<sıra>" (mood log ile aynı): yeni yanıt havuzun SONUNA eklenir.
  mood: (p, t, lang) => {
    const mood = byId(moods(lang), p.mood);
    const { action, text, micro } = found(mood.replies.find((_, i) => `${mood.id}-${i}` === p.reply));
    return { action, text: t("photon.moodText", { text, micro }) };
  },
  done: (p, t) => ({ action: t("photon.doneAction"), text: t("photon.doneText", { score: num(p.score) }) }),
  stuck: (_p, t, lang) => ({ action: t("photon.stuckAction"), text: t("photon.stuckText", { moods: moods(lang).map((m) => m.label).join(LANGS[lang].comma ?? ", ") }) }),
};

/** Kayıtlı satırı seçili dilde çizer; bilinmeyen tür / bozuk veri `null`. */
export function render(message: { me: boolean; kind: string; payload_json: string }, lang: UiLang): Line | null {
  try {
    const payload = JSON.parse(message.payload_json);
    if (!Object.hasOwn(RENDER, message.kind)) return null;
    return { me: message.me, ...RENDER[message.kind](payload, tr(lang), lang) };
  } catch {
    return null;
  }
}

function examLine(c: PhotonContext): Draft | null {
  const e = c.upcoming.find((u) => u.type === "exam") ?? c.upcoming[0];
  return e ? bot("upcoming", { type: e.type, title: e.title, days: e.days_left }) : null;
}

function taskLine(c: PhotonContext): Draft | null {
  const { completed: done, total, partial } = c.tasks;
  if (partial.length) {
    const p = pick("partial", partial);
    return bot("partial", { title: p.title, pct: p.progress_pct, note: p.progress_note });
  }
  if (total && done === total) return bot("allDone", { total });
  if (total) return bot("someDone", { done, total });
  return null;
}

function focusLine(c: PhotonContext): Draft {
  const f = c.focus;
  if (f.today_minutes) return bot("focusToday", { minutes: f.today_minutes, sessions: f.today_sessions });
  if (f.week_minutes) return bot("focusWeek", { minutes: f.week_minutes });
  return bot("focusNone");
}

function cardLine(c: PhotonContext): Draft | null {
  const { due, reviewed_today } = c.cards;
  if (due) return bot("cardsDue", { n: due });
  if (reviewed_today) return bot("cardsDone", { n: reviewed_today });
  return null;
}

const isNight = (c: PhotonContext) => c.hour >= 23 || c.hour < 5;

/** "Bugünkü durumumu yorumla": yalnızca gerçek veriden cümle kurar. */
export function report(c: PhotonContext): Draft[] {
  const night = isNight(c) ? bot("night", { hour: c.hour }) : null;
  return [night, examLine(c), taskLine(c), focusLine(c), cardLine(c)].filter((l): l is Draft => l !== null);
}

export function greeting(c: PhotonContext, name: string): Draft[] {
  const hello = isNight(c) ? "engine.helloNight" : c.hour < 12 ? "engine.helloMorning" : c.hour < 18 ? "engine.helloNoon" : "engine.helloEvening";
  return [bot("intro", { hello, name })]; // Rapor "günümü yorumla" düğmesinde; burada tekrar etme.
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
  if (c.focus.today_minutes) return t("engine.headFocus", { n: c.focus.today_minutes });
  return t("engine.headIdle");
}
