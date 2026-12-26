// Dil kaydı. Yalnız veri + çoğul kuralı: scripts/check-locales.mjs de (Node) bu dosyayı okur.
export type UiLang = "en" | "zh" | "hi" | "es" | "ar" | "fr" | "pt" | "ru" | "tr" | "de" | "ja" | "sv"
  | "bn" | "ur" | "id" | "vi" | "ko" | "fa" | "it" | "th" | "pl" | "ms" | "af" | "ro" | "sr" | "he" | "hu" | "hy" | "el";

export interface LangInfo {
  /** Dilin kendi adı. */
  name: string;
  /** Intl ayarı; `-u-` sonrası takvim/rakam tercihi. */
  locale: string;
  /** `|` ile ayrılmış çoğul biçimlerinin sırası. Listede olmayan sınıf son biçimi alır. */
  plural: readonly Intl.LDMLPluralRule[];
  dir?: "rtl";
  /** Listede öğeler arası (varsayılan ", "). */
  comma?: string;
}

const TWO = ["one", "other"] as const;

export const LANGS: Record<UiLang, LangInfo> = {
  en: { name: "English", locale: "en-US", plural: TWO },
  zh: { name: "简体中文", locale: "zh-CN", plural: ["other"], comma: "、" },
  hi: { name: "हिन्दी", locale: "hi-IN", plural: TWO },
  es: { name: "Español", locale: "es-ES", plural: TWO },
  ar: { name: "العربية", locale: "ar-u-ca-gregory-nu-latn", plural: ["zero", "one", "two", "few", "many", "other"], dir: "rtl", comma: "، " },
  fr: { name: "Français", locale: "fr-FR", plural: TWO },
  pt: { name: "Português (Brasil)", locale: "pt-BR", plural: TWO },
  ru: { name: "Русский", locale: "ru-RU", plural: ["one", "few", "many"] },
  tr: { name: "Türkçe", locale: "tr-TR", plural: TWO },
  de: { name: "Deutsch", locale: "de-DE", plural: TWO },
  ja: { name: "日本語", locale: "ja-JP", plural: ["other"], comma: "、" },
  sv: { name: "Svenska", locale: "sv-SE", plural: TWO },
  bn: { name: "বাংলা", locale: "bn-BD-u-nu-latn", plural: TWO },
  ur: { name: "اردو", locale: "ur-PK", plural: TWO, dir: "rtl", comma: "، " },
  id: { name: "Bahasa Indonesia", locale: "id-ID", plural: ["other"] },
  vi: { name: "Tiếng Việt", locale: "vi-VN", plural: ["other"] },
  ko: { name: "한국어", locale: "ko-KR", plural: ["other"] },
  fa: { name: "فارسی", locale: "fa-IR-u-ca-gregory-nu-latn", plural: TWO, dir: "rtl", comma: "، " },
  it: { name: "Italiano", locale: "it-IT", plural: TWO },
  th: { name: "ไทย", locale: "th-TH-u-ca-gregory-nu-latn", plural: ["other"] },
  pl: { name: "Polski", locale: "pl-PL", plural: ["one", "few", "many"] },
  ms: { name: "Bahasa Melayu", locale: "ms-MY", plural: ["other"] },
  af: { name: "Afrikaans", locale: "af-ZA", plural: TWO },
  ro: { name: "Română", locale: "ro-RO", plural: ["one", "few", "other"] },
  sr: { name: "Српски", locale: "sr-Cyrl-RS", plural: ["one", "few", "other"] },
  he: { name: "עברית", locale: "he-IL", plural: ["one", "two", "other"], dir: "rtl" },
  hu: { name: "Magyar", locale: "hu-HU", plural: TWO },
  hy: { name: "Հայերեն", locale: "hy-AM", plural: TWO },
  el: { name: "Ελληνικά", locale: "el-GR", plural: TWO },
};

/** `a|b|c` metninden `n`'e uyan biçim; tek biçim her sayıda geçerlidir. */
export function pluralForm(lang: UiLang, text: string, n: number): string {
  const forms = text.split("|");
  const { locale, plural } = LANGS[lang];
  return forms[plural.indexOf(new Intl.PluralRules(locale).select(n))] ?? forms[forms.length - 1];
}
