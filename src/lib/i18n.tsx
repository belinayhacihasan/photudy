// %100 offline, bağımlılıksız i18n. Varsayılan İngilizce; yalnızca arayüz metni çevrilir, kullanıcı içeriği asla.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ipc } from "./ipc";
import { de } from "./locales/de";
import { en, type Dict } from "./locales/en";
import { tr } from "./locales/tr";

export type UiLang = "en" | "tr" | "de";
export const UI_LANGS: { id: UiLang; name: string }[] = [
  { id: "en", name: "English" },
  { id: "tr", name: "Türkçe" },
  { id: "de", name: "Deutsch" },
];
export const LOCALES = { en: "en-US", tr: "tr-TR", de: "de-DE" } as const;

const DICTS: Record<UiLang, Dict> = { en, tr, de };
const SETTING = "ui_lang";
/** Rust'ın bildirim ve odak blok sayfasında kullandığı metinler. */
const NATIVE = "native_texts";
const STORAGE = "photudy_lang";

type Paths<T> = { [K in keyof T & string]: T[K] extends string ? K : `${K}.${Paths<T[K]>}` }[keyof T & string];
export type Key = Paths<Dict>;
export type Params = Record<string, string | number>;

const isLang = (v: unknown): v is UiLang => v === "en" || v === "tr" || v === "de";

function initialLang(): UiLang {
  try {
    const saved = localStorage.getItem(STORAGE);
    if (isLang(saved)) return saved;
  } catch {
    /* localStorage kapalı olabilir */
  }
  return "en";
}

// React dışı kod (tarih biçimi, TTS ipucu, matematik düğümü) için güncel dil.
let current: UiLang = initialLang();
export const getLang = () => current;
export const getLocale = () => LOCALES[current];

/** `{ad}` doldurur; `n` parametresi varsa "tekil|çoğul" biçiminden seçer. */
export function translate(lang: UiLang, key: Key, params: Params = {}): string {
  const [group, ...rest] = key.split(".");
  let text = (DICTS[lang] as unknown as Record<string, Record<string, string>>)[group]?.[rest.join(".")] ?? key;
  if ("n" in params && text.includes("|")) text = text.split("|")[params.n === 1 ? 0 : 1];
  return text.replace(/\{(\w+)\}/g, (all, name) => (name in params ? String(params[name]) : all));
}

interface I18n {
  lang: UiLang;
  setLang: (lang: UiLang) => void;
  t: (key: Key, params?: Params) => string;
  locale: (typeof LOCALES)[UiLang];
}

const Context = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<UiLang>(current);
  const touched = useRef(false);
  /** Kayıtlı yerel metinler; null = ayarlar henüz okunmadı (geri yüklenen dil ezilmesin diye yazılmaz). */
  const [native, setNative] = useState<string | null>(null);
  current = lang; // alt bileşenler çizilmeden önce güncel olsun

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(STORAGE, lang);
    } catch {
      /* yok say */
    }
  }, [lang]);

  // DB kalıcı kaynak; kullanıcı bu arada seçim yaptıysa ezme.
  useEffect(() => {
    ipc.getSettings().then((s) => {
      if (!touched.current && isLang(s[SETTING])) setState(s[SETTING]);
      setNative(s[NATIVE] ?? "");
    }, console.error);
  }, []);

  useEffect(() => {
    const json = JSON.stringify({ lang, dir: "ltr", ...DICTS[lang].native });
    if (native === null || json === native) return;
    setNative(json);
    ipc.setSetting(NATIVE, json).catch(console.error);
  }, [lang, native]);

  const value = useMemo<I18n>(
    () => ({
      lang,
      locale: LOCALES[lang],
      t: (key, params) => translate(lang, key, params),
      setLang: (next) => {
        touched.current = true;
        setState(next);
        ipc.setSetting(SETTING, next).catch(console.error);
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
