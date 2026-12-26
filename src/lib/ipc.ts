import { invoke, isTauri } from "@tauri-apps/api/core";
import { addDays, daysBetween, toKey, today } from "./date";
import { newState, previewRatings, reviewCard, type FsrsState, type Rating, type RatingPreview } from "./fsrs";

export type { FsrsState, Rating, RatingPreview };

export interface Health {
  ok: boolean;
  table_count: number;
  schema_version: number;
  sqlite_version: string;
}

export interface AppPaths {
  base: string;
  db: string;
  pdfs: string;
  tts_models: string;
  school_photos: string;
  mascot: string;
}

export interface StudyEvent {
  id: number;
  event_type: string;
  payload_json: string;
  created_at: string;
}

export type EventType = "exam" | "homework" | "exam_registration" | "study_plan";

export interface EventInput {
  title: string;
  type: EventType;
  subject: string | null;
  start_at: string;
  end_at: string | null;
  color: string | null;
  notes: string | null;
}

export interface CalendarEvent extends EventInput {
  id: number;
  created_at: string;
  updated_at: string;
}

export interface EventFilter {
  from?: string;
  to?: string;
  eventType?: EventType;
}

export type Priority = 1 | 2 | 3;

export interface DailyTask {
  id: number;
  task_date: string;
  title: string;
  priority: Priority;
  sort_order: number;
  progress_pct: number;
  progress_note: string;
  completed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  /** Takvim etkinliğinden gelen görev; elle eklenende dördü de null. */
  event_id: number | null;
  event_type: EventType | null;
  event_time: string | null;
  event_subject: string | null;
}

export interface ReminderStatus {
  supported: boolean;
  enabled: boolean;
  active: boolean;
}

export interface Book {
  id: number;
  title: string;
  subject: string | null;
  file_path: string;
  total_pages: number | null;
  last_page: number;
  bookmarks_json: string;
  created_at: string;
  /** Kitabın yanında son açılan defter sayfası. */
  notebook_page_id: number | null;
}

/** PDF üstündeki vurgu/not; asıl dosya değişmez. `rects_json` biçimi: annotations.ts `Rect`. */
export interface BookAnnotation {
  id: number;
  book_id: number;
  page: number;
  kind: "highlight" | "note";
  color: string;
  rects_json: string;
  text: string;
  created_at: string;
  updated_at: string;
}

export interface Notebook {
  id: number;
  title: string;
  subject: string | null;
  color: string | null;
  created_at: string;
  updated_at: string;
  page_count: number;
}

export interface NotebookPage {
  id: number;
  notebook_id: number;
  title: string;
  content_json: string;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export type CardTheme = "classic-cream" | "physics-chalkboard" | "pastel-card" | "night-neon";

export interface DeckInput {
  name: string;
  description: string;
  languageCode: string | null;
  cardTheme: CardTheme;
}

export interface Deck {
  id: number;
  name: string;
  description: string;
  language_code: string | null;
  card_theme: CardTheme | null;
  created_at: string;
  updated_at: string;
  total_cards: number;
  due_cards: number;
  new_cards: number;
}

export interface CardText {
  front: string;
  back: string;
}

export interface CardInput extends CardText {
  frontLang: string | null;
  backLang: string | null;
}

export interface Flashcard extends CardText {
  id: number;
  deck_id: number;
  front_lang: string | null;
  back_lang: string | null;
  fsrs: FsrsState;
  due_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudyCard {
  card: Flashcard;
  previews: RatingPreview[];
}

export interface TtsStatus {
  piper_path: string | null;
  espeak_path: string | null;
  models: { file: string; lang_code: string; has_config: boolean }[];
  models_dir: string;
}

export interface TtsResult {
  available: boolean;
  engine: "piper" | "espeak" | "browser_fallback";
  wav_base64: string | null;
  hint: string | null;
}

export interface PomodoroInput {
  startedAt: string;
  endedAt: string;
  durationMin: number;
  breakMin: number;
  completed: boolean;
  focusModeUsed: boolean;
  label: string | null;
}

export interface PomodoroSession {
  id: number;
  started_at: string;
  ended_at: string | null;
  duration_min: number;
  break_min: number;
  completed: boolean;
  focus_mode_used: boolean;
  label: string | null;
}

export interface PomodoroStats {
  today_minutes: number;
  today_sessions: number;
  week: { date: string; minutes: number; sessions: number }[];
  focus_total: number;
  streak: number;
}

export type RuleType = "site" | "app";
export type RuleMode = "allow" | "block";
export type AppPolicy = "warn" | "pause";

export interface FocusRule {
  id: number;
  rule_type: RuleType;
  value: string;
  mode: RuleMode;
  enabled: boolean;
}

export interface FocusOptions {
  enableDnd: boolean;
  enableSiteProxy: boolean;
  applySystemProxy: boolean;
  enableAppGuard: boolean;
  appPolicy: AppPolicy;
}

export interface FocusStatus {
  active: boolean;
  dnd_active: boolean;
  dnd_engine: string | null;
  proxy_address: string | null;
  system_proxy_applied: boolean;
  blocked_count: number;
  blocked_sites: { host: string; count: number }[];
  app_guard: boolean;
  app_policy: AppPolicy;
  violations: { pid: number; name: string; paused: boolean }[];
  protection_mode: "allowlist" | "blocklist" | "none";
  warnings: string[];
}

export interface RunningApp {
  name: string;
  processes: number;
}

export interface UpcomingEvent {
  id: number;
  title: string;
  type: EventType;
  subject: string | null;
  start_at: string;
  days_left: number;
}

export interface MoodLog {
  id: number;
  mood: string;
  response_id: string | null;
  micro_action_done: boolean;
  created_at: string;
}

export type EnergyBand = "Kızılötesi" | "Görünür Işık" | "Morötesi" | "X-Işını" | "Gama Fotonu";

export interface PhotonContext {
  today: string;
  hour: number;
  upcoming: UpcomingEvent[];
  tasks: {
    total: number;
    completed: number;
    partial: { id: number; title: string; progress_pct: number; progress_note: string }[];
  };
  focus: { today_minutes: number; today_sessions: number; week_minutes: number; week_sessions: number };
  cards: { due: number; reviewed_today: number };
  events: StudyEvent[];
  moods: MoodLog[];
  momentum: { score: number; band: EnergyBand };
}

export interface PhotonMessage {
  id: number;
  me: boolean;
  kind: string;
  payload_json: string;
  created_at: string;
}

export interface SchoolProfile {
  university_name: string;
  department: string;
  student_name: string;
}

export type LinkCategory = "obs" | "mail" | "lms" | "other";
export type SchoolTemplate = "generic";

export interface LinkInput {
  label: string;
  url: string;
  category: LinkCategory;
  icon: string;
}

export interface SchoolLink {
  id: number;
  label: string;
  url: string;
  category: LinkCategory;
  icon: string | null;
  sort_order: number;
}

export interface SchoolPhoto {
  id: number;
  file_path: string;
  caption: string;
  sort_order: number;
  created_at: string;
}

/** false = düz tarayıcı: Rust yok, veriler localStorage'da (önizleme). */
export const isDesktop = isTauri();

function call<T>(cmd: string, args: Record<string, unknown>, mock: () => T): Promise<T> {
  return isDesktop ? invoke<T>(cmd, args) : Promise.resolve(mock());
}

// --- Tarayıcı önizlemesi: Rust davranışının localStorage kopyası ---

type TaskRow = Omit<DailyTask, "event_type" | "event_time" | "event_subject">;

interface Store {
  settings: Record<string, string>;
  events: StudyEvent[];
  calendar: CalendarEvent[];
  tasks: TaskRow[];
  books: Book[];
  annotations: BookAnnotation[];
  notebooks: Omit<Notebook, "page_count">[];
  pages: NotebookPage[];
  decks: Omit<Deck, "total_cards" | "due_cards" | "new_cards">[];
  cards: Flashcard[];
  reviews: { card_id: number; rating: Rating; reviewed_at: string; elapsed_ms: number }[];
  pomodoro: PomodoroSession[];
  rules: FocusRule[];
  moods: MoodLog[];
  photonMessages: PhotonMessage[];
  profile: SchoolProfile;
  links: SchoolLink[];
  photos: SchoolPhoto[];
  nextId: number;
  /** Hazır engel listesi bir kez eklendi mi (silinen geri gelmesin). */
  seeded: boolean;
}

const STORE_KEY = "photudy_mock";
const emptyStore = (): Store => ({ settings: {}, events: [], calendar: [], tasks: [], books: [], annotations: [], notebooks: [], pages: [], decks: [], cards: [], reviews: [], pomodoro: [], rules: [], moods: [], photonMessages: [], profile: { university_name: "", department: "", student_name: "" }, links: [], photos: [], nextId: 1, seeded: false });
let memory = emptyStore();

function read(): Store {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) memory = { ...emptyStore(), ...JSON.parse(raw) };
  } catch {
    /* localStorage kapalıysa bellekte kal */
  }
  if (!memory.seeded) seedRules(memory);
  return memory;
}

/** Rust hazır engel listesi kopyası. */
function seedRules(s: Store) {
  s.seeded = true;
  const add = (rule_type: RuleType, value: string) => {
    if (!s.rules.some((r) => r.rule_type === rule_type && r.value === value)) s.rules.push({ id: s.nextId++, rule_type, value, mode: "block", enabled: true });
  };
  for (const v of ["youtube.com", "instagram.com", "tiktok.com", "x.com", "twitter.com", "facebook.com", "reddit.com", "netflix.com", "twitch.tv", "discord.com", "web.whatsapp.com"]) add("site", v);
  for (const v of ["discord", "steam"]) add("app", v);
}

function write<T>(change: (s: Store) => T): T {
  const store = structuredClone(read());
  const result = change(store); // hata atarsa hiçbir şey kaydedilmez
  memory = store;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* yok say */
  }
  return result;
}

const now = () => new Date().toISOString();

function addEvent(s: Store, event_type: string, payload: unknown): number {
  const id = s.nextId++;
  s.events.unshift({ id, event_type, payload_json: JSON.stringify(payload), created_at: now() });
  s.events.length = Math.min(s.events.length, 500);
  return id;
}

function find<T extends { id: number }>(rows: T[], id: number): T {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Error("Kayıt bulunamadı");
  return row;
}

function cleanEvent(input: EventInput): EventInput {
  const blank = (v: string | null) => v?.trim() || null;
  const e = {
    ...input,
    title: input.title.trim(),
    subject: blank(input.subject),
    end_at: blank(input.end_at),
    color: blank(input.color),
    notes: blank(input.notes),
  };
  if (!e.title) throw new Error("Başlık boş olamaz");
  if (e.end_at && e.end_at < e.start_at) throw new Error("Bitiş, başlangıçtan önce olamaz");
  return e;
}

function cleanTitle(title: string): string {
  if (!title.trim()) throw new Error("Başlık boş olamaz");
  return title.trim();
}

const nextOrder = (s: Store, date: string) =>
  Math.max(-1, ...s.tasks.filter((t) => t.task_date === date).map((t) => t.sort_order)) + 1;

/** Görev satırına bağlı etkinliğin tip/saat/ders bilgisini ekler (Rust JOIN kopyası). */
function taskView(s: Store, task: TaskRow): DailyTask {
  const e = s.calendar.find((c) => c.id === task.event_id);
  return { ...task, event_id: e?.id ?? null, event_type: e?.type ?? null, event_time: e?.start_at.slice(11, 16) || null, event_subject: e?.subject ?? null };
}

function newTask(s: Store, task_date: string, title: string, priority: Priority, event_id: number | null = null): TaskRow {
  const row: TaskRow = {
    id: s.nextId++,
    task_date,
    title,
    priority,
    sort_order: nextOrder(s, task_date),
    progress_pct: 0,
    progress_note: "",
    completed: false,
    completed_at: null,
    created_at: now(),
    updated_at: now(),
    event_id,
  };
  s.tasks.push(row);
  return row;
}

/** Etkinliğin kapsadığı günler (en çok 60). */
function eventDays(e: EventInput): string[] {
  const first = e.start_at.slice(0, 10);
  const count = Math.min(daysBetween(first, (e.end_at ?? e.start_at).slice(0, 10)) + 1, 60);
  return Array.from({ length: count }, (_, i) => addDays(first, i));
}

/**
 * `old` yoksa her güne görev. Düzenlemede tamamlanmamışların adı/önceliği güncellenir; aralık dışında kalanlar yeni
 * günlere taşınır (artan silinir). Silinmiş görev yalnız etkinliğe yeni eklenen günde yeniden oluşur.
 */
function syncEventTasks(s: Store, e: CalendarEvent, old?: CalendarEvent) {
  const days = eventDays(e);
  const before = new Set(old && eventDays(old));
  const priority: Priority = e.type === "study_plan" ? 2 : 1;
  const mine = s.tasks.filter((t) => t.event_id === e.id);
  const missing = days.filter((d) => !before.has(d) && !mine.some((t) => t.task_date === d));
  const drop = new Set<number>();
  for (const task of mine.filter((t) => !t.completed)) {
    if (!days.includes(task.task_date)) {
      const day = missing.shift();
      if (!day) {
        drop.add(task.id);
        continue;
      }
      task.sort_order = nextOrder(s, day);
      task.task_date = day;
    }
    if (old && (old.title !== e.title || old.type !== e.type)) Object.assign(task, { title: e.title, priority, updated_at: now() });
  }
  s.tasks = s.tasks.filter((t) => !drop.has(t.id));
  for (const day of missing) newTask(s, day, e.title, priority, e.id);
}

const reminderStatus = (s: Store): ReminderStatus => {
  const enabled = s.settings.reminders_enabled !== "0";
  return { supported: true, enabled, active: enabled };
};

const fold = (v: string) => v.replace(/[İIı]/g, "i").toLowerCase();

function setDone(s: Store, task: TaskRow, done: boolean) {
  const was = task.completed;
  task.completed = done;
  task.completed_at = done ? (task.completed_at ?? now()) : null;
  task.updated_at = now();
  if (done && !was) addEvent(s, "task_completed", { id: task.id, title: task.title, completed_at: task.completed_at });
}

/** Rust `log_coalesced_event` kopyası: 10 dk içindeki aynı kayda ait olay güncellenir. */
function addCoalesced(s: Store, type: string, id: number, payload: unknown) {
  const since = new Date(Date.now() - 600_000).toISOString();
  const last = s.events.find((e) => e.event_type === type && e.created_at >= since && JSON.parse(e.payload_json)?.id === id);
  if (last) Object.assign(last, { payload_json: JSON.stringify(payload), created_at: now() });
  else addEvent(s, type, payload);
}

const blankToNull = (v: string) => v.trim() || null;

/** Rust `check_annotation` kopyası. */
function checkAnnotation(color: string, rectsJson: string, text: string) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Geçersiz renk");
  const rects: unknown = JSON.parse(rectsJson);
  const valid = (r: unknown) => Array.isArray(r) && r.length === 4 && r.every((v) => v >= 0 && v <= 1) && r[2] > 0 && r[3] > 0;
  if (!Array.isArray(rects) || rects.length < 1 || rects.length > 500 || !rects.every(valid)) throw new Error("Geçersiz vurgu alanı");
  if ([...text].length > 20_000) throw new Error("Not metni çok uzun");
}

/** Silinen defter sayfasına bağlı kitapların bağı boşalır (ON DELETE SET NULL kopyası). */
function unlinkPages(s: Store) {
  for (const b of s.books) if (!s.pages.some((p) => p.id === b.notebook_page_id)) b.notebook_page_id = null;
}

const withCount = (s: Store, n: Omit<Notebook, "page_count">): Notebook => ({
  ...n,
  page_count: s.pages.filter((p) => p.notebook_id === n.id).length,
});

/** Tarayıcı önizlemesinde PDF baytları localStorage'a sığmaz: IndexedDB. */
function pdfStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("photudy_mock_pdfs", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("pdfs");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("pdfs", mode);
      const request = action(tx.objectStore("pdfs"));
      tx.oncomplete = () => {
        db.close();
        resolve(request.result);
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

async function mockPdfBytes(id: number) {
  const bytes = await pdfStore<Uint8Array | undefined>("readonly", (st) => st.get(id));
  if (!bytes) throw new Error("PDF bulunamadı");
  return bytes;
}

async function mockImportPdf(title: string, subject: string, filename: string, bytes: Uint8Array, totalPages: number) {
  const clean = cleanTitle(title);
  if (!new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-")) throw new Error("Dosya geçerli bir PDF değil");
  const book = write((s) => {
    const row: Book = {
      id: s.nextId++,
      title: clean,
      subject: blankToNull(subject),
      file_path: filename,
      total_pages: totalPages > 0 ? totalPages : null,
      last_page: 1,
      bookmarks_json: "[]",
      created_at: now(),
      notebook_page_id: null,
    };
    s.books.push(row);
    return row;
  });
  try {
    await pdfStore("readwrite", (st) => st.put(bytes, book.id));
  } catch (e) {
    write((s) => {
      s.books = s.books.filter((b) => b.id !== book.id);
    });
    throw e;
  }
  return book;
}

const unixNow = () => Math.floor(Date.now() / 1000);
const studyCard = (card: Flashcard): StudyCard => ({ card, previews: previewRatings(card.fsrs, unixNow()) });
const isDue = (c: Flashcard) => c.fsrs.state === "New" || !c.due_at || c.due_at <= now();

function withCounts(s: Store, d: Store["decks"][number]): Deck {
  const cards = s.cards.filter((c) => c.deck_id === d.id);
  const fresh = cards.filter((c) => c.fsrs.state === "New").length;
  return { ...d, total_cards: cards.length, new_cards: fresh, due_cards: cards.filter(isDue).length - fresh };
}

function required(value: string, what: string): string {
  if (!value.trim()) throw new Error(`${what} boş olamaz`);
  return value.trim();
}

const deckRow = (i: DeckInput) => ({
  name: required(i.name, "Deck adı"),
  description: i.description.trim(),
  language_code: blankToNull(i.languageCode ?? ""),
  card_theme: i.cardTheme,
});

const cardRow = (i: CardInput) => ({
  front: required(i.front, "Ön yüz"),
  back: required(i.back, "Arka yüz"),
  front_lang: blankToNull(i.frontLang ?? ""),
  back_lang: blankToNull(i.backLang ?? ""),
});

function addCard(s: Store, deckId: number, input: CardInput): Flashcard {
  find(s.decks, deckId);
  const card: Flashcard = { id: s.nextId++, deck_id: deckId, ...cardRow(input), fsrs: newState(), due_at: now(), created_at: now(), updated_at: now() };
  s.cards.push(card);
  return card;
}

/** write() kota hatasını yutar; toplu eklemede sessiz kayıp olmasın. */
function assertSaved(id: number) {
  if (localStorage.getItem(STORE_KEY)?.includes(`"id":${id},`) !== true) throw new Error("Tarayıcı deposu dolu");
}

/** Rust `normalize_domain` / `normalize_app` kopyası. */
function normalizeRule(type: RuleType, input: string): string {
  const lower = input.trim().toLowerCase();
  if (type === "app") {
    const name = (lower.split("/").pop() ?? "").replace(/\.desktop$/, "");
    if (!name) throw new Error("Uygulama adı boş olamaz");
    return name;
  }
  const authority = lower.replace(/^[^/]*:\/\//, "").split(/[/?#]/)[0];
  const host = (authority.split("@").pop() ?? "")
    .split(":")[0]
    .replace(/^\*\./, "")
    .replace(/^\.+|\.+$/g, "")
    .replace(/^www\./, "");
  if (!/^[a-z0-9_-]+(\.[a-z0-9_-]+)+$/.test(host)) throw new Error("Geçerli bir alan adı girin (örn. wikipedia.org)");
  return host;
}

function mockStats(sessions: PomodoroSession[]): PomodoroStats {
  const day = (p: PomodoroSession) => toKey(new Date(p.started_at));
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today(), i - 6);
    const rows = sessions.filter((p) => day(p) === date);
    return { date, minutes: rows.reduce((sum, p) => sum + p.duration_min, 0), sessions: rows.filter((p) => p.completed).length };
  });
  const done = new Set(sessions.filter((p) => p.completed).map(day));
  let cursor = done.has(today()) ? today() : addDays(today(), -1);
  let streak = 0;
  for (; done.has(cursor); cursor = addDays(cursor, -1)) streak++;
  return {
    today_minutes: week[6].minutes,
    today_sessions: week[6].sessions,
    week,
    focus_total: sessions.filter((p) => p.completed && p.focus_mode_used).length,
    streak,
  };
}

/** Tarayıcıda gerçek OS kilidi yok: yalnızca durum simüle edilir. */
const idleFocus: FocusStatus = {
  active: false,
  dnd_active: false,
  dnd_engine: null,
  proxy_address: null,
  system_proxy_applied: false,
  blocked_count: 0,
  blocked_sites: [],
  app_guard: false,
  app_policy: "warn",
  violations: [],
  protection_mode: "none",
  warnings: [],
};
let mockFocus = idleFocus;

/** Rust `photon::context` kopyası. */
function mockContext(s: Store): PhotonContext {
  const day = today();
  const localDay = (iso: string) => toKey(new Date(iso));
  const tasks = s.tasks.filter((t) => t.task_date === day);
  const stats = mockStats(s.pomodoro);
  const focus = {
    today_minutes: stats.today_minutes,
    today_sessions: stats.today_sessions,
    week_minutes: stats.week.reduce((n, d) => n + d.minutes, 0),
    week_sessions: stats.week.reduce((n, d) => n + d.sessions, 0),
  };
  const reviewed = s.reviews.filter((r) => localDay(r.reviewed_at) === day).length;
  const micro = s.moods.filter((m) => m.micro_action_done && localDay(m.created_at) === day).length;
  const avg = tasks.length ? tasks.reduce((n, t) => n + t.progress_pct, 0) / tasks.length : 0;
  const score = Math.min(
    100,
    Math.round(
      20 +
        Math.min(focus.today_minutes / 100, 1) * 30 +
        (avg / 100) * 25 +
        Math.min(reviewed / 30, 1) * 15 +
        Math.min(micro, 3) * 5 +
        Math.min(focus.week_minutes / 600, 1) * 10,
    ),
  );
  const band: EnergyBand =
    score < 25 ? "Kızılötesi" : score < 45 ? "Görünür Işık" : score < 65 ? "Morötesi" : score < 85 ? "X-Işını" : "Gama Fotonu";
  return {
    today: day,
    hour: new Date().getHours(),
    upcoming: s.calendar
      .filter((e) => e.start_at.slice(0, 10) >= day && e.start_at.slice(0, 10) <= addDays(day, 7))
      .sort((a, b) => a.start_at.localeCompare(b.start_at) || a.id - b.id)
      .map(({ id, title, type, subject, start_at }) => ({ id, title, type, subject, start_at, days_left: daysBetween(day, start_at.slice(0, 10)) })),
    tasks: {
      total: tasks.length,
      completed: tasks.filter((t) => t.completed).length,
      partial: tasks
        .filter((t) => !t.completed && t.progress_pct > 0 && t.progress_pct < 100)
        .sort((a, b) => a.priority - b.priority || a.sort_order - b.sort_order || a.id - b.id)
        .slice(0, 3)
        .map(({ id, title, progress_pct, progress_note }) => ({ id, title, progress_pct, progress_note })),
    },
    focus,
    cards: { due: s.cards.filter((c) => c.fsrs.state !== "New" && c.due_at && c.due_at <= now()).length, reviewed_today: reviewed },
    events: s.events.slice(0, 15),
    moods: [...s.moods].reverse().slice(0, 10),
    momentum: { score, band },
  };
}

/** Rust `school::clean_url` kopyası. */
function cleanUrl(input: string): string {
  const url = input.trim();
  const bad = new Error("Geçersiz adres: yalnızca http:// veya https:// kabul edilir");
  if (!/^https?:\/\//i.test(url) || /[\s\p{Cc}]/u.test(url)) throw bad;
  const parsed = new URL(url);
  if (!parsed.hostname) throw bad;
  return parsed.href;
}

function linkRow(i: LinkInput) {
  return { label: required(i.label, "Link adı"), url: cleanUrl(i.url), category: i.category, icon: blankToNull(i.icon) };
}

function addLink(s: Store, input: LinkInput): SchoolLink {
  const row = { id: s.nextId++, ...linkRow(input), sort_order: Math.max(-1, ...s.links.map((l) => l.sort_order)) + 1 };
  s.links.push(row);
  return row;
}

const sortedLinks = (s: Store) => [...s.links].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);

/** Rust `school::GENERIC` kopyası. */
const TEMPLATES: Record<SchoolTemplate, [string, string, LinkCategory, string][]> = {
  generic: [
    ["OBS (adresi düzenle)", "https://obs.example.com/", "obs", "🎓"],
    ["Kurumsal Mail (adresi düzenle)", "https://mail.example.com/", "mail", "✉️"],
    ["LMS / Ders Sistemi (adresi düzenle)", "https://lms.example.com/", "lms", "📚"],
    ["Kütüphane (adresi düzenle)", "https://kutuphane.example.com/", "other", "🏛️"],
  ],
};

const photoKey = (id: number) => `photo-${id}` as unknown as number;

export interface BackupSummary {
  exported_at: string;
  schema_version: number;
  counts: Record<string, number>;
  /** Kayıtlı olup dosyası bulunmayan kitap/fotoğraf sayısı. */
  missing: number;
}

export interface Exported {
  path: string;
  missing: number;
}

/** Flashcard otomatik seslendirme tercihi (`app_settings`). */
export const AUTO_TTS_KEY = "flashcard_auto_tts";

// --- Tarayıcı yedeği: localStorage + IndexedDB tek JSON dosyasında ---

const BACKUP_KEYS = [STORE_KEY, "theme", "photudy_lang"];

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

const mockBackupName = () => `photudy-backup-${today()}.json`;

async function mockExportBackup(name: string): Promise<Exported> {
  const keys = await pdfStore("readonly", (st) => st.getAllKeys());
  const files: [IDBValidKey, string][] = [];
  for (const key of keys) files.push([key, toBase64(await pdfStore<Uint8Array>("readonly", (st) => st.get(key)))]);
  const storage = Object.fromEntries(BACKUP_KEYS.map((k) => [k, localStorage.getItem(k)]));
  const url = URL.createObjectURL(new Blob([JSON.stringify({ app: "photudy", exported_at: now(), storage, files })], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { path: name, missing: 0 };
}

async function mockImportBackup(bytes: Uint8Array): Promise<BackupSummary> {
  const bad = new Error("Geçerli bir Photudy tarayıcı yedeği (.json) değil");
  let data: { app?: string; exported_at?: string; storage?: Record<string, string | null>; files?: [IDBValidKey, string][] };
  let store: Store;
  let files: [IDBValidKey, Uint8Array][];
  try {
    data = JSON.parse(new TextDecoder().decode(bytes));
    store = { ...emptyStore(), ...JSON.parse(data.storage![STORE_KEY] ?? "{}") };
    files = data.files!.map(([key, text]) => [key, fromBase64(text)]);
  } catch {
    throw bad;
  }
  if (data.app !== "photudy") throw bad;
  const old = BACKUP_KEYS.map((k) => [k, localStorage.getItem(k)] as const);
  const put = (k: string, v: string | null | undefined) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v));
  try {
    BACKUP_KEYS.forEach((k) => put(k, data.storage![k]));
    // Tek işlem: clear + put'lar ya hep ya hiç.
    await pdfStore("readwrite", (st) => {
      const request = st.clear();
      files.forEach(([key, value]) => st.put(value, key));
      return request;
    });
  } catch (e) {
    old.forEach(([k, v]) => put(k, v));
    throw e;
  }
  memory = store;
  return {
    exported_at: data.exported_at ?? "",
    schema_version: 0,
    missing: 0,
    counts: { books: store.books.length, flashcards: store.cards.length, daily_tasks: store.tasks.length, notebook_pages: store.pages.length },
  };
}

export const ipc = {
  /** Yedek hedefi: masaüstünde "farklı kaydet" penceresi (vazgeçilirse null), tarayıcıda indirme adı. */
  pickBackupTarget: () => call<string | null>("pick_backup_target", {}, mockBackupName),
  /** Masaüstü: `.zip` dosyaya yazar; tarayıcı: `.json` indirir. */
  exportBackup: (path: string): Promise<Exported> =>
    isDesktop ? invoke<Exported>("export_backup", { path }) : mockExportBackup(path),
  /** Yalnız masaüstü; tarayıcıda dosya `<input type="file">` ile seçilir. */
  pickBackupFile: () => invoke<string | null>("pick_backup_file"),
  /** Masaüstü: dosya yolu (zip WebView'a alınmaz); tarayıcı: `.json` baytları. */
  importBackup: async (source: string | Uint8Array): Promise<BackupSummary> => {
    if (typeof source !== "string") return mockImportBackup(source);
    const summary = await invoke<BackupSummary>("import_backup", { path: source });
    // Eski yerel kopya, yedekten gelen tema/dili ezmesin (sayfa yenilenince DB'den okunur).
    localStorage.removeItem("theme");
    localStorage.removeItem("photudy_lang");
    return summary;
  },

  getPhotonContext: () => call<PhotonContext>("get_photon_context", {}, () => mockContext(read())),
  logPhotonMood: (mood: string, responseId: string) =>
    call<MoodLog>("log_photon_mood", { mood, responseId }, () =>
      write((s) => {
        const row: MoodLog = { id: s.nextId++, mood, response_id: responseId, micro_action_done: false, created_at: now() };
        s.moods.push(row);
        addEvent(s, "photon_mood_checked", { id: row.id, mood, response_id: responseId });
        return row;
      }),
    ),
  markPhotonMicroActionDone: (logId: number) =>
    call<MoodLog>("mark_photon_micro_action_done", { logId }, () =>
      write((s) => {
        const row = find(s.moods, logId);
        if (!row.micro_action_done) {
          row.micro_action_done = true;
          addEvent(s, "photon_micro_action_done", { id: logId, mood: row.mood });
        }
        return row;
      }),
    ),

  addPhotonMessages: (messages: Omit<PhotonMessage, "id" | "created_at">[]) =>
    call<PhotonMessage[]>("add_photon_messages", { messages }, () =>
      write((s) => {
        const rows = messages.map((m) => ({ ...m, id: s.nextId++, created_at: now() }));
        s.photonMessages.push(...rows);
        return rows;
      }),
    ),
  /** En yeni `limit` kayıt (`beforeId` verilirse ondan eskiler), eskiden yeniye. */
  listPhotonMessages: (beforeId: number | null, limit: number) =>
    call<PhotonMessage[]>("list_photon_messages", { beforeId, limit }, () =>
      read().photonMessages.filter((m) => beforeId === null || m.id < beforeId).slice(-limit),
    ),

  getSchoolProfile: () => call<SchoolProfile>("get_school_profile", {}, () => read().profile),
  saveSchoolProfile: (p: SchoolProfile) =>
    call<SchoolProfile>(
      "save_school_profile",
      { universityName: p.university_name, department: p.department, studentName: p.student_name },
      () =>
        write((s) => {
          s.profile = {
            university_name: p.university_name.trim(),
            department: p.department.trim(),
            student_name: p.student_name.trim(),
          };
          return s.profile;
        }),
    ),
  listSchoolLinks: () => call<SchoolLink[]>("list_school_links", {}, () => sortedLinks(read())),
  createSchoolLink: (input: LinkInput) =>
    call<SchoolLink>("create_school_link", { ...input }, () => write((s) => addLink(s, input))),
  updateSchoolLink: (id: number, input: LinkInput) =>
    call<SchoolLink>("update_school_link", { id, ...input }, () => write((s) => Object.assign(find(s.links, id), linkRow(input)))),
  reorderSchoolLinks: (orderedIds: number[]) =>
    call<void>("reorder_school_links", { orderedIds }, () =>
      write((s) => {
        orderedIds.forEach((id, order) => (find(s.links, id).sort_order = order));
      }),
    ),
  deleteSchoolLink: (id: number) =>
    call<void>("delete_school_link", { id }, () =>
      write((s) => {
        s.links = s.links.filter((l) => l.id !== id);
      }),
    ),
  openExternalUrl: async (url: string): Promise<void> => {
    if (isDesktop) return invoke<void>("open_external_url", { url });
    window.open(cleanUrl(url), "_blank", "noopener,noreferrer");
  },
  applySchoolTemplate: (templateId: SchoolTemplate) =>
    call<SchoolLink[]>("apply_school_template", { templateId }, () =>
      write((s) => {
        for (const [label, url, category, icon] of TEMPLATES[templateId]) {
          if (!s.links.some((l) => l.url === url)) addLink(s, { label, url, category, icon });
        }
        return sortedLinks(s);
      }),
    ),

  listSchoolPhotos: () =>
    call<SchoolPhoto[]>("list_school_photos", {}, () => [...read().photos].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)),
  importSchoolPhoto: async (filename: string, caption: string, bytes: Uint8Array): Promise<SchoolPhoto> => {
    if (isDesktop)
      return invoke<SchoolPhoto>("import_school_photo", bytes, {
        headers: { "x-photo": encodeURIComponent(JSON.stringify({ filename, caption })) },
      });
    if (!/\.(png|jpe?g|webp)$/i.test(filename)) throw new Error("Yalnızca geçerli PNG, JPG veya WEBP eklenebilir");
    if (bytes.length > 20 * 1024 * 1024) throw new Error("Fotoğraf 20 MB sınırını aşıyor");
    const row = write((s) => {
      const photo = { id: s.nextId++, file_path: filename, caption: caption.trim(), sort_order: s.nextId, created_at: now() };
      s.photos.push(photo);
      return photo;
    });
    await pdfStore("readwrite", (st) => st.put(bytes, photoKey(row.id)));
    return row;
  },
  readSchoolPhoto: async (id: number): Promise<Uint8Array<ArrayBuffer>> => {
    if (isDesktop) return new Uint8Array(await invoke<ArrayBuffer>("read_school_photo", { id }));
    const bytes = await pdfStore<Uint8Array<ArrayBuffer> | undefined>("readonly", (st) => st.get(photoKey(id)));
    if (!bytes) throw new Error("Fotoğraf bulunamadı");
    return bytes;
  },
  updateSchoolPhotoCaption: (id: number, caption: string) =>
    call<SchoolPhoto>("update_school_photo_caption", { id, caption }, () =>
      write((s) => Object.assign(find(s.photos, id), { caption: caption.trim() })),
    ),
  deleteSchoolPhoto: async (id: number): Promise<void> => {
    if (isDesktop) return invoke<void>("delete_school_photo", { id });
    write((s) => {
      s.photos = s.photos.filter((p) => p.id !== id);
    });
    await pdfStore("readwrite", (st) => st.delete(photoKey(id)));
  },


  listPomodoroSessions: (limit?: number) =>
    call<PomodoroSession[]>("list_pomodoro_sessions", { limit }, () =>
      [...read().pomodoro].sort((a, b) => b.started_at.localeCompare(a.started_at) || b.id - a.id).slice(0, limit ?? 50),
    ),
  getPomodoroStats: () => call<PomodoroStats>("get_pomodoro_stats", {}, () => mockStats(read().pomodoro)),
  recordPomodoroSession: (input: PomodoroInput) =>
    call<PomodoroSession>("record_pomodoro_session", { ...input }, () =>
      write((s) => {
        const row: PomodoroSession = {
          id: s.nextId++,
          started_at: input.startedAt,
          ended_at: input.endedAt,
          duration_min: input.durationMin,
          break_min: input.breakMin,
          completed: input.completed,
          focus_mode_used: input.focusModeUsed,
          label: blankToNull(input.label ?? ""),
        };
        s.pomodoro.push(row);
        const payload = { id: row.id, duration_min: row.duration_min, label: row.label, completed: row.completed };
        if (row.completed) addEvent(s, "pomodoro_completed", payload);
        if (row.focus_mode_used) addEvent(s, "focus_session_ended", payload);
        return row;
      }),
    ),
  deletePomodoroSession: (id: number) =>
    call<void>("delete_pomodoro_session", { id }, () =>
      write((s) => {
        s.pomodoro = s.pomodoro.filter((p) => p.id !== id);
      }),
    ),
  listFocusRules: () =>
    call<FocusRule[]>("list_focus_rules", {}, () =>
      [...read().rules].sort((a, b) => a.rule_type.localeCompare(b.rule_type) || a.value.localeCompare(b.value)),
    ),
  createFocusRule: (ruleType: RuleType, value: string, mode: RuleMode) =>
    call<FocusRule>("create_focus_rule", { ruleType, value, mode }, () =>
      write((s) => {
        const clean = normalizeRule(ruleType, value);
        const old = s.rules.find((r) => r.rule_type === ruleType && r.value === clean);
        if (old) return Object.assign(old, { mode, enabled: true });
        const row: FocusRule = { id: s.nextId++, rule_type: ruleType, value: clean, mode, enabled: true };
        s.rules.push(row);
        return row;
      }),
    ),
  toggleFocusRule: (id: number, enabled: boolean) =>
    call<FocusRule>("toggle_focus_rule", { id, enabled }, () => write((s) => Object.assign(find(s.rules, id), { enabled }))),
  deleteFocusRule: (id: number) =>
    call<void>("delete_focus_rule", { id }, () =>
      write((s) => {
        s.rules = s.rules.filter((r) => r.id !== id);
      }),
    ),
  getFocusStatus: () => call<FocusStatus>("get_focus_status", {}, () => mockFocus),
  startFocusMode: (o: FocusOptions) =>
    call<FocusStatus>("start_focus_mode", { ...o }, () => {
      const rules = read().rules.filter((r) => r.enabled);
      // Tarayıcıda engelleme olmaz; `mock_blocked` ayarı yalnız arayüz testinde sayaç verir.
      const blocked_sites: FocusStatus["blocked_sites"] = JSON.parse(read().settings.mock_blocked ?? "[]");
      return (mockFocus = {
        ...idleFocus,
        blocked_sites,
        blocked_count: blocked_sites.reduce((n, b) => n + b.count, 0),
        active: true,
        dnd_active: o.enableDnd,
        dnd_engine: o.enableDnd ? "simülasyon" : null,
        proxy_address: o.enableSiteProxy ? "127.0.0.1:18420 (simülasyon)" : null,
        system_proxy_applied: o.enableSiteProxy && o.applySystemProxy,
        app_guard: o.enableAppGuard,
        app_policy: o.appPolicy,
        protection_mode: rules.some((r) => r.mode === "allow") ? "allowlist" : rules.length ? "blocklist" : "none",
      });
    }),
  stopFocusMode: () =>
    call<FocusStatus>("stop_focus_mode", {}, () => {
      const { blocked_count, blocked_sites } = mockFocus;
      mockFocus = idleFocus;
      return { ...idleFocus, blocked_count, blocked_sites };
    }),
  listRunningUserApps: () => call<RunningApp[]>("list_running_user_apps", {}, () => []),
  recoverFocusFailsafe: () =>
    call<void>("recover_focus_failsafe", {}, () => {
      /* tarayıcıda geri alınacak OS ayarı yok */
    }),
  listDecks: () =>
    call<Deck[]>("list_decks", {}, () => {
      const s = read();
      return s.decks.map((d) => withCounts(s, d)).sort((a, b) => b.id - a.id);
    }),
  createDeck: (input: DeckInput) =>
    call<Deck>("create_deck", { ...input }, () =>
      write((s) => {
        const row = { id: s.nextId++, ...deckRow(input), created_at: now(), updated_at: now() };
        s.decks.push(row);
        return withCounts(s, row);
      }),
    ),
  updateDeck: (id: number, input: DeckInput) =>
    call<Deck>("update_deck", { id, ...input }, () =>
      write((s) => withCounts(s, Object.assign(find(s.decks, id), deckRow(input), { updated_at: now() }))),
    ),
  deleteDeck: (id: number) =>
    call<void>("delete_deck", { id }, () =>
      write((s) => {
        const gone = new Set(s.cards.filter((c) => c.deck_id === id).map((c) => c.id));
        s.decks = s.decks.filter((d) => d.id !== id);
        s.cards = s.cards.filter((c) => !gone.has(c.id));
        s.reviews = s.reviews.filter((r) => !gone.has(r.card_id));
      }),
    ),
  listCards: (deckId: number) =>
    call<Flashcard[]>("list_cards", { deckId }, () => read().cards.filter((c) => c.deck_id === deckId)),
  createCard: (deckId: number, input: CardInput) =>
    call<Flashcard>("create_card", { deckId, ...input }, () => {
      const card = write((s) => addCard(s, deckId, input));
      assertSaved(card.id);
      return card;
    }),
  bulkCreateCards: (deckId: number, items: CardText[]) =>
    call<number>("bulk_create_cards", { deckId, items }, () => {
      const ids = write((s) => items.map((i) => addCard(s, deckId, { ...i, frontLang: null, backLang: null }).id));
      if (ids.length) assertSaved(ids[ids.length - 1]);
      return ids.length;
    }),
  updateCard: (id: number, input: CardInput) =>
    call<Flashcard>("update_card", { id, ...input }, () =>
      write((s) => Object.assign(find(s.cards, id), cardRow(input), { updated_at: now() })),
    ),
  deleteCard: (id: number) =>
    call<void>("delete_card", { id }, () =>
      write((s) => {
        s.cards = s.cards.filter((c) => c.id !== id);
        s.reviews = s.reviews.filter((r) => r.card_id !== id);
      }),
    ),
  getStudyQueue: (deckId: number, includeAll = false) =>
    call<StudyCard[]>("get_study_queue", { deckId, includeAll }, () =>
      read()
        .cards.filter((c) => c.deck_id === deckId && (includeAll || isDue(c)))
        .sort(
          (a, b) =>
            Number(a.fsrs.state === "New") - Number(b.fsrs.state === "New") ||
            (a.due_at ?? "").localeCompare(b.due_at ?? "") ||
            a.id - b.id,
        )
        .map(studyCard),
    ),
  submitCardReview: (cardId: number, rating: Rating, elapsedMs: number, practiceOnly = false) =>
    call<StudyCard>("submit_card_review", { cardId, rating, elapsedMs, practiceOnly }, () => {
      if (practiceOnly) return studyCard(find(read().cards, cardId));
      return write((s) => {
        const card = find(s.cards, cardId);
        const next = reviewCard(card.fsrs, rating, unixNow());
        Object.assign(card, { fsrs: next.state, due_at: next.due_at, updated_at: now() });
        s.reviews.push({ card_id: cardId, rating, reviewed_at: now(), elapsed_ms: elapsedMs });
        addEvent(s, "flashcard_reviewed", { card_id: cardId, deck_id: card.deck_id, rating, state: next.state.state, due_at: next.due_at });
        return studyCard(card);
      });
    }),
  completeFlashcardSession: (deckId: number, reviewedCount: number, againCount: number, goodEasyCount: number) =>
    call<void>("complete_flashcard_session", { deckId, reviewedCount, againCount, goodEasyCount }, () =>
      write((s) => {
        addEvent(s, "flashcard_session_completed", {
          deck_id: deckId,
          deck: find(s.decks, deckId).name,
          reviewed_count: reviewedCount,
          again_count: againCount,
          good_easy_count: goodEasyCount,
        });
      }),
    ),

  getTtsStatus: () =>
    call<TtsStatus>("get_tts_status", {}, () => ({ piper_path: null, espeak_path: null, models: [], models_dir: "" })),
  /** Model dosyaları onlarca MB: ham gövde. */
  importTtsModel: (filename: string, bytes: Uint8Array): Promise<void> =>
    isDesktop
      ? invoke<void>("import_tts_model", bytes, { headers: { "x-filename": encodeURIComponent(filename) } })
      : Promise.reject(new Error("Model içe aktarma yalnızca masaüstü uygulamasında çalışır")),
  synthesizeTts: (text: string, langCode: string) =>
    call<TtsResult>("synthesize_tts", { text, langCode }, () => ({
      available: false,
      engine: "browser_fallback",
      wav_base64: null,
      hint: "Tarayıcı önizlemesinde yalnızca lokal tarayıcı sesi kullanılır.",
    })),

  healthCheck: () =>
    call<Health>("health_check", {}, () => ({
      ok: false,
      table_count: 0,
      schema_version: 0,
      sqlite_version: "-",
    })),
  getAppPaths: () => call<AppPaths | null>("get_app_paths", {}, () => null),
  getReminderStatus: () => call<ReminderStatus>("get_reminder_status", {}, () => reminderStatus(read())),
  setRemindersEnabled: (enabled: boolean) =>
    call<ReminderStatus>("set_reminders_enabled", { enabled }, () =>
      write((s) => {
        s.settings.reminders_enabled = enabled ? "1" : "0";
        return reminderStatus(s);
      }),
    ),
  getSettings: () => call<Record<string, string>>("get_settings", {}, () => ({ ...read().settings })),
  setSetting: (key: string, value: string) =>
    call<void>("set_setting", { key, value }, () =>
      write((s) => {
        s.settings[key] = value;
      }),
    ),
  logStudyEvent: (eventType: string, payload: unknown) =>
    call<number>("log_study_event", { eventType, payload }, () => write((s) => addEvent(s, eventType, payload))),
  listRecentStudyEvents: (limit: number) =>
    call<StudyEvent[]>("list_recent_study_events", { limit }, () => read().events.slice(0, limit)),

  listCalendarEvents: ({ from, to, eventType }: EventFilter = {}) =>
    call<CalendarEvent[]>("list_calendar_events", { from, to, eventType }, () =>
      read()
        .calendar.filter(
          (e) =>
            (!from || (e.end_at ?? e.start_at).slice(0, 10) >= from) &&
            (!to || e.start_at.slice(0, 10) <= to) &&
            (!eventType || e.type === eventType),
        )
        .sort((a, b) => a.start_at.localeCompare(b.start_at) || a.id - b.id),
    ),
  createCalendarEvent: (input: EventInput) =>
    call<CalendarEvent>("create_calendar_event", { input }, () =>
      write((s) => {
        const event = { ...cleanEvent(input), id: s.nextId++, created_at: now(), updated_at: now() };
        s.calendar.push(event);
        syncEventTasks(s, event);
        addEvent(s, "calendar_event_added", { id: event.id, title: event.title, type: event.type, start_at: event.start_at });
        return event;
      }),
    ),
  updateCalendarEvent: (id: number, input: EventInput) =>
    call<CalendarEvent>("update_calendar_event", { id, input }, () =>
      write((s) => {
        const event = find(s.calendar, id);
        const old = { ...event };
        Object.assign(event, cleanEvent(input), { updated_at: now() });
        syncEventTasks(s, event, old);
        return event;
      }),
    ),
  deleteCalendarEvent: (id: number) =>
    call<void>("delete_calendar_event", { id }, () =>
      write((s) => {
        s.calendar = s.calendar.filter((e) => e.id !== id);
        // Tamamlananlar geçmişte kalır, bağı kopar.
        s.tasks = s.tasks.filter((t) => t.event_id !== id || t.completed);
        for (const t of s.tasks) if (t.event_id === id) t.event_id = null;
      }),
    ),

  listDailyTasks: (taskDate: string) =>
    call<DailyTask[]>("list_daily_tasks", { taskDate }, () => {
      const s = read();
      return s.tasks
        .filter((t) => t.task_date === taskDate)
        .sort(
          (a, b) =>
            Number(a.completed) - Number(b.completed) || a.priority - b.priority || a.sort_order - b.sort_order || a.id - b.id,
        )
        .map((t) => taskView(s, t));
    }),
  createDailyTask: (taskDate: string, title: string, priority: Priority) =>
    call<DailyTask>("create_daily_task", { taskDate, title, priority }, () =>
      write((s) => taskView(s, newTask(s, taskDate, cleanTitle(title), priority))),
    ),
  updateDailyTask: (id: number, title: string, priority: Priority, taskDate: string) =>
    call<DailyTask>("update_daily_task", { id, title, priority, taskDate }, () =>
      write((s) => {
        const task = find(s.tasks, id);
        if (task.task_date !== taskDate || task.priority !== priority) task.sort_order = nextOrder(s, taskDate);
        return taskView(s, Object.assign(task, { title: cleanTitle(title), priority, task_date: taskDate, updated_at: now() }));
      }),
    ),
  toggleTaskComplete: (id: number, completed: boolean) =>
    call<DailyTask>("toggle_task_complete", { id, completed }, () =>
      write((s) => {
        const task = find(s.tasks, id);
        if (completed) task.progress_pct = 100;
        else if (task.progress_pct === 100) task.progress_pct = 0;
        setDone(s, task, completed);
        return taskView(s, task);
      }),
    ),
  updateTaskProgress: (id: number, progressPct: number, progressNote: string) =>
    call<DailyTask>("update_task_progress", { id, progressPct, progressNote }, () =>
      write((s) => {
        const task = find(s.tasks, id);
        task.progress_pct = Math.round(Math.min(100, Math.max(0, progressPct)));
        task.progress_note = progressNote.trim();
        addEvent(s, "task_progress_updated", {
          id,
          title: task.title,
          progress_pct: task.progress_pct,
          note: task.progress_note.slice(0, 200),
        });
        setDone(s, task, task.progress_pct === 100);
        return taskView(s, task);
      }),
    ),
  reorderTasks: (taskDate: string, orderedIds: number[]) =>
    call<void>("reorder_tasks", { taskDate, orderedIds }, () =>
      write((s) => {
        orderedIds.forEach((id, order) => {
          const task = find(s.tasks, id);
          if (task.task_date !== taskDate) throw new Error(`Görev ${id} bu güne ait değil`);
          task.sort_order = order;
        });
      }),
    ),
  listCompletedHistory: (query?: string, limit?: number) =>
    call<DailyTask[]>("list_completed_history", { query, limit }, () => {
      const needle = fold(query?.trim() ?? "");
      const s = read();
      return s.tasks
        .filter((t) => t.completed && (fold(t.title).includes(needle) || fold(t.progress_note).includes(needle)))
        .sort((a, b) => b.completed_at!.localeCompare(a.completed_at!) || b.id - a.id)
        .slice(0, limit ?? 200)
        .map((t) => taskView(s, t));
    }),
  deleteDailyTask: (id: number) =>
    call<void>("delete_daily_task", { id }, () =>
      write((s) => {
        s.tasks = s.tasks.filter((t) => t.id !== id);
      }),
    ),

  listBooks: (subject?: string) =>
    call<Book[]>("list_books", { subject }, () =>
      read()
        .books.filter((b) => !subject || b.subject === subject)
        .sort((a, b) => b.id - a.id),
    ),
  importBookPdf: (title: string, subject: string, filename: string, bytes: Uint8Array, totalPages: number): Promise<Book> =>
    isDesktop
      ? // Ham gövde: büyük PDF'ler JSON sayı dizisine çevrilmesin.
        invoke<Book>("import_book_pdf", bytes, {
          headers: { "x-book": encodeURIComponent(JSON.stringify({ title, subject, filename, totalPages })) },
        })
      : mockImportPdf(title, subject, filename, bytes, totalPages),
  bookPdfSize: async (id: number): Promise<number> =>
    isDesktop ? invoke<number>("book_pdf_size", { id }) : (await mockPdfBytes(id)).length,
  /** `[begin, end)`; Rust çağrı başına en çok 8 MB verir. */
  readBookPdfRange: async (id: number, begin: number, end: number): Promise<Uint8Array> =>
    isDesktop
      ? new Uint8Array(await invoke<ArrayBuffer>("read_book_pdf_range", { id, begin, end }))
      : (await mockPdfBytes(id)).slice(begin, end),
  updateBookMeta: (id: number, title: string, subject: string) =>
    call<Book>("update_book_meta", { id, title, subject }, () =>
      write((s) => Object.assign(find(s.books, id), { title: cleanTitle(title), subject: blankToNull(subject) })),
    ),
  updateBookProgress: (id: number, lastPage: number, totalPages?: number) =>
    call<Book>("update_book_progress", { id, lastPage, totalPages }, () =>
      write((s) => {
        const book = find(s.books, id);
        const total = totalPages || book.total_pages;
        const page = Math.min(Math.max(1, lastPage), total || Infinity);
        const changed = page !== book.last_page;
        Object.assign(book, { last_page: page, total_pages: total });
        if (changed) addCoalesced(s, "book_read_progress", id, { id, title: book.title, last_page: page, total_pages: total });
        return book;
      }),
    ),
  updateBookBookmarks: (id: number, bookmarksJson: string) =>
    call<Book>("update_book_bookmarks", { id, bookmarksJson }, () =>
      write((s) => {
        if (!Array.isArray(JSON.parse(bookmarksJson))) throw new Error("Yer imleri geçerli bir JSON dizisi olmalı");
        return Object.assign(find(s.books, id), { bookmarks_json: bookmarksJson });
      }),
    ),
  deleteBook: async (id: number): Promise<void> => {
    if (isDesktop) return invoke<void>("delete_book", { id });
    write((s) => {
      s.books = s.books.filter((b) => b.id !== id);
      s.annotations = s.annotations.filter((a) => a.book_id !== id);
    });
    await pdfStore("readwrite", (st) => st.delete(id));
  },
  setBookNotebookPage: (bookId: number, pageId: number | null) =>
    call<void>("set_book_notebook_page", { bookId, pageId }, () =>
      write((s) => {
        if (pageId !== null && !s.pages.some((p) => p.id === pageId)) throw new Error("Sayfa bulunamadı");
        find(s.books, bookId).notebook_page_id = pageId;
      }),
    ),
  listBookAnnotations: (bookId: number) =>
    call<BookAnnotation[]>("list_book_annotations", { bookId }, () =>
      read()
        .annotations.filter((a) => a.book_id === bookId)
        .sort((a, b) => a.page - b.page || a.id - b.id),
    ),
  createBookAnnotation: (a: { bookId: number; page: number; kind: BookAnnotation["kind"]; color: string; rectsJson: string; text: string }) =>
    call<BookAnnotation>("create_book_annotation", a, () =>
      write((s) => {
        find(s.books, a.bookId);
        checkAnnotation(a.color, a.rectsJson, a.text);
        const row: BookAnnotation = { id: s.nextId++, book_id: a.bookId, page: a.page, kind: a.kind, color: a.color, rects_json: a.rectsJson, text: a.text, created_at: now(), updated_at: now() };
        s.annotations.push(row);
        return row;
      }),
    ),
  updateBookAnnotation: (a: { id: number; color: string; rectsJson: string; text: string }) =>
    call<BookAnnotation>("update_book_annotation", a, () =>
      write((s) => {
        checkAnnotation(a.color, a.rectsJson, a.text);
        return Object.assign(find(s.annotations, a.id), { color: a.color, rects_json: a.rectsJson, text: a.text, updated_at: now() });
      }),
    ),
  deleteBookAnnotation: (id: number) =>
    call<void>("delete_book_annotation", { id }, () =>
      write((s) => {
        s.annotations = s.annotations.filter((a) => a.id !== id);
      }),
    ),

  listNotebooks: () =>
    call<Notebook[]>("list_notebooks", {}, () => {
      const s = read();
      return s.notebooks.map((n) => withCount(s, n)).sort((a, b) => a.title.localeCompare(b.title) || a.id - b.id);
    }),
  createNotebook: (title: string, subject: string, color: string) =>
    call<Notebook>("create_notebook", { title, subject, color }, () =>
      write((s) => {
        const row = {
          id: s.nextId++,
          title: cleanTitle(title),
          subject: blankToNull(subject),
          color: blankToNull(color),
          created_at: now(),
          updated_at: now(),
        };
        s.notebooks.push(row);
        return withCount(s, row);
      }),
    ),
  updateNotebook: (id: number, title: string, subject: string, color: string) =>
    call<Notebook>("update_notebook", { id, title, subject, color }, () =>
      write((s) => {
        const row = Object.assign(find(s.notebooks, id), {
          title: cleanTitle(title),
          subject: blankToNull(subject),
          color: blankToNull(color),
          updated_at: now(),
        });
        return withCount(s, row);
      }),
    ),
  deleteNotebook: (id: number) =>
    call<void>("delete_notebook", { id }, () =>
      write((s) => {
        s.notebooks = s.notebooks.filter((n) => n.id !== id);
        s.pages = s.pages.filter((p) => p.notebook_id !== id);
        unlinkPages(s);
      }),
    ),
  listNotebookPages: (notebookId: number) =>
    call<NotebookPage[]>("list_notebook_pages", { notebookId }, () =>
      read()
        .pages.filter((p) => p.notebook_id === notebookId)
        .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    ),
  createNotebookPage: (notebookId: number, title: string) =>
    call<NotebookPage>("create_notebook_page", { notebookId, title }, () =>
      write((s) => {
        find(s.notebooks, notebookId);
        const page: NotebookPage = {
          id: s.nextId++,
          notebook_id: notebookId,
          title: cleanTitle(title),
          content_json: "{}",
          sort_order: Math.max(-1, ...s.pages.filter((p) => p.notebook_id === notebookId).map((p) => p.sort_order)) + 1,
          created_at: now(),
          updated_at: now(),
        };
        s.pages.push(page);
        return page;
      }),
    ),
  updateNotebookPage: (id: number, title: string, contentJson: string) =>
    call<NotebookPage>("update_notebook_page", { id, title, contentJson }, () => {
      const result = write((s) => {
        const page = find(s.pages, id);
        const clean = cleanTitle(title);
        if (page.title === clean && page.content_json === contentJson) return page;
        Object.assign(page, { title: clean, content_json: contentJson, updated_at: now() });
        const notebook = Object.assign(find(s.notebooks, page.notebook_id), { updated_at: now() });
        addCoalesced(s, "notebook_edited", id, { id, title: clean, notebook_id: notebook.id, notebook: notebook.title });
        return page;
      });
      // write() kota hatasını yutar; not kaybı "Kaydedildi" diye gösterilmesin.
      if (localStorage.getItem(STORE_KEY)?.includes(JSON.stringify(contentJson)) !== true) throw new Error("Tarayıcı deposu dolu");
      return result;
    }),
  deleteNotebookPage: (id: number) =>
    call<void>("delete_notebook_page", { id }, () =>
      write((s) => {
        s.pages = s.pages.filter((p) => p.id !== id);
        unlinkPages(s);
      }),
    ),
};
