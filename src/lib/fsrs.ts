/** `src-tauri/src/fsrs.rs` kopyası (FSRS-5 + Anki öğrenme adımları): tarayıcı önizlemesi için. */

export type Phase = "New" | "Learning" | "Review" | "Relearning";
export type Rating = 1 | 2 | 3 | 4;

export interface FsrsState {
  state: Phase;
  stability: number;
  difficulty: number;
  step: number;
  reps: number;
  lapses: number;
  scheduled_days: number;
  /** Unix saniyesi. */
  last_review: number | null;
}

export interface RatingPreview {
  rating: Rating;
  interval_secs: number;
  label: string;
  state: FsrsState;
}

export const newState = (): FsrsState => ({
  state: "New",
  stability: 0,
  difficulty: 0,
  step: 0,
  reps: 0,
  lapses: 0,
  scheduled_days: 0,
  last_review: null,
});

const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698,
  0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const RETENTION = 0.9;
const LEARNING_STEPS = [1, 10];
const RELEARNING_STEPS = [10];
const DAY = 86_400;
const MAX_DAYS = 36_500;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const retrievability = (days: number, s: number) => (1 + (FACTOR * days) / s) ** DECAY;
const intervalDays = (s: number) => clamp(Math.round((s / FACTOR) * (RETENTION ** (1 / DECAY) - 1)), 1, MAX_DAYS);
const initDifficulty = (g: number) => W[4] - Math.exp(W[5] * (g - 1)) + 1;

function memory(prev: FsrsState, g: Rating, now: number): [number, number] {
  if (prev.state === "New" || prev.stability <= 0) return [Math.max(0.1, W[g - 1]), clamp(initDifficulty(g), 1, 10)];
  const { stability: s, difficulty: d } = prev;
  const elapsed = prev.last_review === null ? 0 : Math.floor(Math.max(0, now - prev.last_review) / DAY);
  let next: number;
  if (elapsed === 0) next = s * Math.exp(W[17] * (g - 3 + W[18]));
  else {
    const r = retrievability(elapsed, s);
    if (g === 1) {
      const forget = W[11] * d ** -W[12] * ((s + 1) ** W[13] - 1) * Math.exp(W[14] * (1 - r));
      next = Math.min(forget, s / Math.exp(W[17] * W[18]));
    } else {
      const hard = g === 2 ? W[15] : 1;
      const easy = g === 4 ? W[16] : 1;
      next = s * (1 + Math.exp(W[8]) * (11 - d) * s ** -W[9] * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy);
    }
  }
  const damped = d - (W[6] * (g - 3) * (10 - d)) / 9;
  return [clamp(next, 0.01, MAX_DAYS), clamp(W[7] * initDifficulty(4) + (1 - W[7]) * damped, 1, 10)];
}

type Outcome = [FsrsState, number];

function outcomes(prev: FsrsState, now: number): Outcome[] {
  const base = (g: Rating): FsrsState => {
    const [stability, difficulty] = memory(prev, g, now);
    return { ...prev, stability, difficulty, reps: prev.reps + 1, last_review: now };
  };
  const stepTo = (g: Rating, state: Phase, step: number, secs: number): Outcome => [{ ...base(g), state, step, scheduled_days: 0 }, secs];
  const graduate = (g: Rating, days: number): Outcome => [{ ...base(g), state: "Review", step: 0, scheduled_days: days }, days * DAY];

  if (prev.state === "Review") {
    const ivl = (g: Rating) => intervalDays(memory(prev, g, now)[0]);
    const hard = ivl(2);
    const good = Math.max(ivl(3), hard + 1);
    const easy = Math.max(ivl(4), good + 1);
    const again = stepTo(1, "Relearning", 0, RELEARNING_STEPS[0] * 60);
    again[0].lapses += 1;
    return [again, graduate(2, hard), graduate(3, good), graduate(4, easy)];
  }

  const phase: Phase = prev.state === "Relearning" ? "Relearning" : "Learning";
  const steps = phase === "Relearning" ? RELEARNING_STEPS : LEARNING_STEPS;
  const step = Math.min(prev.step, steps.length - 1);
  const hardSecs = step > 0 ? steps[step] * 60 : steps.length === 1 ? steps[0] * 90 : (steps[0] + steps[1]) * 30;
  const goodDays = intervalDays(memory(prev, 3, now)[0]);
  const good = step + 1 < steps.length ? stepTo(3, phase, step + 1, steps[step + 1] * 60) : graduate(3, goodDays);
  let easyDays = intervalDays(memory(prev, 4, now)[0]);
  if (good[0].state === "Review") easyDays = Math.max(easyDays, goodDays + 1);
  return [stepTo(1, phase, 0, steps[0] * 60), stepTo(2, phase, step, hardSecs), good, graduate(4, easyDays)];
}

export function label(secs: number): string {
  const round = (unit: number) => Math.floor((secs + unit / 2) / unit);
  const tenth = (unit: number) => String(Math.round((secs / unit) * 10) / 10).replace(".", ",");
  if (secs < 3600) return `${Math.max(1, round(60))} dk`;
  if (secs < DAY) return `${round(3600)} sa`;
  if (secs < 30 * DAY) return `${round(DAY)} gün`;
  if (secs < 365 * DAY) return `${tenth(30 * DAY)} ay`;
  return `${tenth(365 * DAY)} yıl`;
}

export const previewRatings = (state: FsrsState, now: number): RatingPreview[] =>
  outcomes(state, now).map(([next, secs], i) => ({ rating: (i + 1) as Rating, interval_secs: secs, label: label(secs), state: next }));

export function reviewCard(state: FsrsState, rating: Rating, now: number): { state: FsrsState; due_at: string } {
  const outcome = outcomes(state, now)[rating - 1];
  if (!outcome) throw new Error("Puan 1-4 olmalı");
  return { state: outcome[0], due_at: new Date((now + outcome[1]) * 1000).toISOString() };
}
