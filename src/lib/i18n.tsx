// %100 offline, bağımlılıksız i18n. Varsayılan İngilizce (gömülü), diğer diller seçilince yüklenir.
// Yalnızca arayüz metni çevrilir, kullanıcı içeriği asla.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ipc } from "./ipc";
import en, { type Locale } from "./locales/en";
import type { Ui } from "./locales/en/ui";
import { LANGS, pluralForm, type UiLang } from "./locales/langs";

export type { UiLang };
export const UI_LANGS = (Object.keys(LANGS) as UiLang[]).map((id) => ({ id, name: LANGS[id].name, tag: LANGS[id].locale.split("-u-")[0] }));

const LOADERS: Record<Exclude<UiLang, "en">, () => Promise<{ default: Locale }>> = {
  zh: () => import("./locales/zh"),
  hi: () => import("./locales/hi"),
  es: () => import("./locales/es"),
  ar: () => import("./locales/ar"),
  fr: () => import("./locales/fr"),
  pt: () => import("./locales/pt"),
  ru: () => import("./locales/ru"),
  tr: () => import("./locales/tr"),
  de: () => import("./locales/de"),
  ja: () => import("./locales/ja"),
  sv: () => import("./locales/sv"),
};
const loaded: Partial<Record<UiLang, Locale>> = { en };

async function loadLang(lang: UiLang) {
  if (lang !== "en") loaded[lang] ??= (await LOADERS[lang]()).default;
}

/** Yüklenmiş dilin içeriği; seçili dil çizimden önce hep yüklüdür. */
export const content = (lang: UiLang): Locale => loaded[lang] ?? en;

const SETTING = "ui_lang";
/** Rust'ın bildirim ve odak blok sayfasında kullandığı metinler. */
const NATIVE = "native_texts";
const STORAGE = "photudy_lang";

type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
export type Key = Paths<Ui>;
export type Params = Record<string, string | number>;

const isLang = (v: unknown): v is UiLang => typeof v === "string" && Object.hasOwn(LANGS, v);

function storedLang(): UiLang {
  try {
    const saved = localStorage.getItem(STORAGE);
    if (isLang(saved)) return saved;
  } catch {
    /* localStorage kapalı olabilir */
  }
  return "en";
}

// React dışı kod (tarih biçimi, TTS ipucu, matematik düğümü) için güncel dil.
let current: UiLang = "en";
/** Kayıtlı yerel metinler; null = ayarlar okunamadı (geri yüklenen dil ezilmesin diye yazılmaz). */
let savedNative: string | null = null;

export const getLang = () => current;
export const getLocale = () => LANGS[current].locale;
/** Seslendirme ve `lang` özniteliği için sade kod ("ar", "pt-BR"). */
export const getTag = () => UI_LANGS.find((l) => l.id === current)!.tag;

/** İlk çizimden önce: kayıtlı dil (DB kalıcı kaynak, yoksa localStorage) yüklenir; İngilizce yanıp sönmez. */
export async function initI18n() {
  let lang = storedLang();
  try {
    const s = await ipc.getSettings();
    if (isLang(s[SETTING])) lang = s[SETTING];
    savedNative = s[NATIVE] ?? "";
  } catch (e) {
    console.error(e);
  }
  await loadLang(lang);
  current = lang;
}

const RTL_TEXT = /[\u0590-\u08ff\ufb1d-\ufefc]/;

/**
 * `{ad}` doldurur; `n` parametresi varsa `|` ile ayrılmış çoğul biçiminden seçer.
 * Yazı yönü karışan yerde eklenen metin yalıtılır (FSI…PDI): "Calculus 1." Arapça cümleyi dağıtmasın.
 */
export function translate(lang: UiLang, key: Key, params: Params = {}): string {
  const [group, ...rest] = key.split(".");
  let text = (content(lang).ui as unknown as Record<string, Record<string, string>>)[group]?.[rest.join(".")] ?? key;
  if (typeof params.n === "number") text = pluralForm(lang, text, params.n);
  return text.replace(/\{(\w+)\}/g, (all, name) => {
    const value = params[name];
    if (value === undefined) return all;
    return typeof value === "string" && value && (LANGS[lang].dir || RTL_TEXT.test(value)) ? `\u2068${value}\u2069` : String(value);
  });
}

interface I18n {
  lang: UiLang;
  dir: "ltr" | "rtl";
  setLang: (lang: UiLang) => void;
  t: (key: Key, params?: Params) => string;
  locale: string;
}

const Context = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<UiLang>(current);
  const wanted = useRef(lang);
  current = lang; // alt bileşenler çizilmeden önce güncel olsun
  const dir = LANGS[lang].dir ?? "ltr";

  useLayoutEffect(() => {
    document.documentElement.lang = getTag();
    document.documentElement.dir = dir;
    try {
      localStorage.setItem(STORAGE, lang);
    } catch {
      /* yok say */
    }
  }, [lang]);

  useEffect(() => {
    const json = JSON.stringify({ lang: getTag(), dir, ...content(lang).ui.native });
    if (savedNative === null || json === savedNative) return;
    savedNative = json;
    ipc.setSetting(NATIVE, json).catch(console.error);
  }, [lang]);

  const value = useMemo<I18n>(
    () => ({
      lang,
      dir,
      locale: LANGS[lang].locale,
      t: (key, params) => translate(lang, key, params),
      setLang: (next) => {
        wanted.current = next;
        loadLang(next).then(() => {
          if (wanted.current !== next) return; // bu arada başka dil seçildi
          setState(next);
          ipc.setSetting(SETTING, next).catch(console.error);
        }, console.error);
      },
    }),
    [lang],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("I18nProvider missing");
  return value;
}
