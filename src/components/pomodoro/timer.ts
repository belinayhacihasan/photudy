// Sayaç modül düzeyinde yaşar: sekme değişince durmaz, görünüm kapalıyken de oturum kaydedilir.
import { useSyncExternalStore } from "react";
import type { Key } from "../../lib/i18n";
import { ipc, type AppPolicy, type FocusStatus } from "../../lib/ipc";

export type Mode = "work" | "short" | "long";

export interface Settings {
  work: number;
  short: number;
  long: number;
  /** Odak her çalışma oturumuyla kendiliğinden açılsın mı (false: kullanıcı oturumda elle açar). */
  focus: boolean;
  /** Ayar biçimi sürümü. */
  v: number;
  dnd: boolean;
  proxy: boolean;
  systemProxy: boolean;
  guard: boolean;
  policy: AppPolicy;
}

export const MODES: Mode[] = ["work", "short", "long"];

const KEY = "pomodoro_settings";
const DEFAULTS: Settings = { work: 25, short: 5, long: 15, focus: true, v: 2, dnd: true, proxy: true, systemProxy: true, guard: true, policy: "pause" };

interface State {
  settings: Settings;
  mode: Mode;
  label: string;
  /** Kalan saniye. */
  remaining: number;
  /** Çalışıyorsa bitiş anı (ms). Uyuyan sekmede de doğru kalır. */
  endAt: number | null;
  /** Oturum başladıysa (duraklatılmış dahil) ISO damgası. */
  startedAt: string | null;
  total: number;
  focusUsed: boolean;
  focus: FocusStatus | null;
  /** Biten odakta engellenen siteler (özet için). */
  blocked: FocusStatus["blocked_sites"];
  done: number;
  /** Sözlük anahtarı; dil değişince mesaj da çevrilir. */
  message: Key | "";
  error: string;
  /** Kayıt sayısı değişince istatistikler yenilenir. */
  revision: number;
}

let state: State = {
  settings: DEFAULTS,
  mode: "work",
  label: "",
  remaining: DEFAULTS.work * 60,
  endAt: null,
  startedAt: null,
  total: DEFAULTS.work * 60,
  focusUsed: false,
  focus: null,
  blocked: [],
  done: 0,
  message: "",
  error: "",
  revision: 0,
};

const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const useTimer = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );

const idle = (mode: Mode, settings = state.settings) => ({
  mode,
  remaining: settings[mode] * 60,
  total: settings[mode] * 60,
  endAt: null,
  startedAt: null,
  focusUsed: false,
});

const fail = (e: unknown) => set({ error: String(e) });

let loaded = false;
export function load() {
  // Oturum yokken odak açık kalmışsa (ör. sayfa yenilendi) kapat.
  void refreshFocus().then(async () => {
    if (state.focus?.active && !state.startedAt) await stopFocus();
  });
  if (loaded) return;
  loaded = true;
  ipc.getSettings().then((all) => {
    try {
      const saved = JSON.parse(all[KEY] ?? "{}");
      // v0.1.0 kaydındaki `focus`/`policy` eski varsayılanlardır; yeni varsayılanlar geçerli olsun.
      if (!saved.v) delete saved.focus, delete saved.policy;
      const settings: Settings = { ...DEFAULTS, ...saved };
      set({ settings, ...(state.startedAt ? {} : idle(state.mode, settings)) });
    } catch {
      /* bozuk ayar: varsayılan kalır */
    }
  }, fail);
}

export function saveSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  for (const m of ["work", "short", "long"] as const) settings[m] = Math.min(180, Math.max(1, Math.round(settings[m]) || DEFAULTS[m]));
  const resize = !state.startedAt && state.mode in patch;
  set({ settings, ...(resize ? idle(state.mode, settings) : {}) });
  ipc.setSetting(KEY, JSON.stringify(settings)).catch(fail);
}

export const setLabel = (label: string) => set({ label });
export const setMode = (mode: Mode) => !state.startedAt && set({ ...idle(mode), message: "" });

export async function refreshFocus() {
  try {
    set({ focus: await ipc.getFocusStatus() });
  } catch (e) {
    fail(e);
  }
}

let starting = false;
/** Yalnız başlamış bir çalışma oturumunda açar. */
export async function startFocus() {
  const { startedAt, mode, settings: s } = state;
  if (startedAt === null || mode !== "work" || starting) return;
  starting = true;
  try {
    const focus = await ipc.startFocusMode({
      enableDnd: s.dnd,
      enableSiteProxy: s.proxy,
      applySystemProxy: s.systemProxy,
      enableAppGuard: s.guard,
      appPolicy: s.policy,
    });
    // Açılırken oturum bitti/sıfırlandıysa odak açık kalmasın.
    if (state.startedAt !== startedAt) await stopFocus();
    else set({ focus, error: "", focusUsed: true, blocked: [] });
  } catch (e) {
    fail(e);
  } finally {
    starting = false;
  }
}

export async function stopFocus() {
  try {
    const focus = await ipc.stopFocusMode();
    // Zaten kapalıyken dönen boş liste önceki özeti silmesin.
    set({ focus, error: "", ...(focus.blocked_sites.length ? { blocked: focus.blocked_sites } : {}) });
  } catch (e) {
    fail(e);
    await ipc.getFocusStatus().then((focus) => set({ focus }), fail);
  }
}

let ticker: ReturnType<typeof setInterval> | undefined;
let busy = false;

export async function start() {
  if (state.endAt || busy) return;
  busy = true;
  // Duraklatılıp sürdürülen oturum odak modunu yeniden açmaz (kullanıcı acil kaldırmış olabilir).
  const fresh = !state.startedAt;
  if (fresh) {
    set({ startedAt: new Date().toISOString(), message: "", blocked: [] });
    if (state.settings.focus) await startFocus();
  }
  busy = false;
  if (!state.startedAt) return; // odak açılırken "Sıfırla" basıldı
  set({ endAt: Date.now() + state.remaining * 1000 });
  clearInterval(ticker);
  ticker = setInterval(tick, 250);
}

export function pause() {
  clearInterval(ticker);
  if (state.endAt) set({ endAt: null, remaining: Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000)) });
}

function tick() {
  if (!state.endAt) return;
  const remaining = Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
  if (remaining !== state.remaining) set({ remaining });
  if (remaining === 0) void finish(true);
}

export function reset() {
  clearInterval(ticker);
  const close = state.focus?.active || (state.startedAt !== null && state.mode === "work");
  set({ ...idle(state.mode), message: "" });
  if (close) void stopFocus();
}

/** Süre doldu (`completed`) veya "Erken Bitir". Mola oturumları kaydedilmez. */
export async function finish(completed: boolean) {
  const { mode, startedAt, total, settings, label, focusUsed, done } = state;
  if (!startedAt) return;
  pause();
  const minutes = Math.floor((total - (completed ? 0 : state.remaining)) / 60);
  const count = mode === "work" && completed ? done + 1 : done;
  const next: Mode = mode !== "work" ? "work" : completed && count % 4 === 0 ? "long" : "short";
  set({ ...idle(next), done: count, message: mode !== "work" ? "pomo.breakOver" : "pomo.goodJob" });
  if (mode !== "work") return;
  await stopFocus(); // elle açılmış olsa da kesin kapanır
  if (minutes < 1) return set({ message: "pomo.tooShort" });
  try {
    await ipc.recordPomodoroSession({
      startedAt,
      endedAt: new Date().toISOString(),
      durationMin: minutes,
      breakMin: settings[next],
      completed,
      focusModeUsed: focusUsed,
      label: label.trim() || null,
    });
    set({ revision: state.revision + 1 });
  } catch (e) {
    fail(e);
  }
}
