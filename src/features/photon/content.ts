// Dr. Photon içeriğinin dilden bağımsız kısmı: kimlik, sıra, simge. Metinler: lib/locales/<dil>/photon.ts.
// Kayıtlı sohbet bu kimliklere bağlı: silinmez, adı değişmez. Penguenli sahneler ve biyografi kurgudur;
// arka plandaki fizik ve bilinen olaylar gerçektir (arayüzde de belirtilir).
import { content, type UiLang } from "../../lib/i18n";
import type { Photon } from "../../lib/locales/en/photon";

export const NAME = "Dr. Pengino Po Photon";

export type TacticId = keyof Photon["tactics"];
export type AnecdoteId = keyof Photon["anecdotes"];
export type MoodId = keyof Photon["moods"];

const TACTICS: Record<TacticId, string> = { feynman: "🧑‍🏫", recall: "🧠", fsrs: "🗓️", math: "∫", exam: "🌡️", friction: "🧊" };
const ANECDOTES: Record<AnecdoteId, keyof Photon["people"]> = {
  plate: "Feynman",
  notebook: "Feynman",
  oring: "Feynman",
  seminar: "Feynman",
  compass: "Einstein",
  patent: "Einstein",
  violin: "Einstein",
  thought: "Einstein",
};
const MOODS: Record<MoodId, string> = { tired: "😴", overwhelmed: "🌀", procrastinating: "🐢", exam_stress: "📝", unfocused: "🔭" };

export const TACTIC_IDS = Object.keys(TACTICS) as TacticId[];
export const ANECDOTE_IDS = Object.keys(ANECDOTES) as AnecdoteId[];
const MOOD_IDS = Object.keys(MOODS) as MoodId[];

export const tactics = (lang: UiLang) => TACTIC_IDS.map((id) => ({ id, icon: TACTICS[id], ...content(lang).photon.tactics[id] }));
export const anecdotes = (lang: UiLang) => {
  const { anecdotes: texts, people } = content(lang).photon;
  return ANECDOTE_IDS.map((id) => ({ id, who: people[ANECDOTES[id]], ...texts[id] }));
};
export const moods = (lang: UiLang) => MOOD_IDS.map((id) => ({ id, icon: MOODS[id], ...content(lang).photon.moods[id] }));
export const biography = (lang: UiLang) => content(lang).photon.biography;
