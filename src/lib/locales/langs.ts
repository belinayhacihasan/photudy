// Dil kaydı. Yalnız veri + çoğul kuralı: scripts/check-locales.mjs de (Node) bu dosyayı okur.
export type UiLang = "en" | "zh" | "hi" | "es" | "ar" | "fr" | "pt" | "ru" | "tr" | "de" | "ja" | "sv"
  | "bn" | "ur" | "id" | "vi" | "ko" | "fa" | "it" | "th" | "pl" | "ms" | "af" | "ro" | "sr" | "he" | "hu" | "hy" | "el";

export interface LangInfo {
  /** Dilin kendi adı. */
  name: string;
  /** Ülke bayrağı: dil listeleri ve kart desteleri. */
  flag: string;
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
  en: { name: "English", flag: "🇺🇸", locale: "en-US", plural: TWO },
  zh: { name: "简体中文", flag: "🇨🇳", locale: "zh-CN", plural: ["other"], comma: "、" },
  hi: { name: "हिन्दी", flag: "🇮🇳", locale: "hi-IN", plural: TWO },
  es: { name: "Español", flag: "🇪🇸", locale: "es-ES", plural: TWO },
  ar: { name: "العربية", flag: "🇸🇦", locale: "ar-u-ca-gregory-nu-latn", plural: ["zero", "one", "two", "few", "many", "other"], dir: "rtl", comma: "، " },
  fr: { name: "Français", flag: "🇫🇷", locale: "fr-FR", plural: TWO },
  pt: { name: "Português (Brasil)", flag: "🇧🇷", locale: "pt-BR", plural: TWO },
  ru: { name: "Русский", flag: "🇷🇺", locale: "ru-RU", plural: ["one", "few", "many"] },
  tr: { name: "Türkçe", flag: "🇹🇷", locale: "tr-TR", plural: TWO },
  de: { name: "Deutsch", flag: "🇩🇪", locale: "de-DE", plural: TWO },
  ja: { name: "日本語", flag: "🇯🇵", locale: "ja-JP", plural: ["other"], comma: "、" },
  sv: { name: "Svenska", flag: "🇸🇪", locale: "sv-SE", plural: TWO },
  bn: { name: "বাংলা", flag: "🇧🇩", locale: "bn-BD-u-nu-latn", plural: TWO },
  ur: { name: "اردو", flag: "🇵🇰", locale: "ur-PK", plural: TWO, dir: "rtl", comma: "، " },
  id: { name: "Bahasa Indonesia", flag: "🇮🇩", locale: "id-ID", plural: ["other"] },
  vi: { name: "Tiếng Việt", flag: "🇻🇳", locale: "vi-VN", plural: ["other"] },
  ko: { name: "한국어", flag: "🇰🇷", locale: "ko-KR", plural: ["other"] },
  fa: { name: "فارسی", flag: "🇮🇷", locale: "fa-IR-u-ca-gregory-nu-latn", plural: TWO, dir: "rtl", comma: "، " },
  it: { name: "Italiano", flag: "🇮🇹", locale: "it-IT", plural: TWO },
  th: { name: "ไทย", flag: "🇹🇭", locale: "th-TH-u-ca-gregory-nu-latn", plural: ["other"] },
  pl: { name: "Polski", flag: "🇵🇱", locale: "pl-PL", plural: ["one", "few", "many"] },
  ms: { name: "Bahasa Melayu", flag: "🇲🇾", locale: "ms-MY", plural: ["other"] },
  af: { name: "Afrikaans", flag: "🇿🇦", locale: "af-ZA", plural: TWO },
  ro: { name: "Română", flag: "🇷🇴", locale: "ro-RO", plural: ["one", "few", "other"] },
  sr: { name: "Српски", flag: "🇷🇸", locale: "sr-Cyrl-RS", plural: ["one", "few", "other"] },
  he: { name: "עברית", flag: "🇮🇱", locale: "he-IL", plural: ["one", "two", "other"], dir: "rtl" },
  hu: { name: "Magyar", flag: "🇭🇺", locale: "hu-HU", plural: TWO },
  hy: { name: "Հայերեն", flag: "🇦🇲", locale: "hy-AM", plural: TWO },
  el: { name: "Ελληνικά", flag: "🇬🇷", locale: "el-GR", plural: TWO },
};

/** `a|b|c` metninden `n`'e uyan biçim; tek biçim her sayıda geçerlidir. */
export function pluralForm(lang: UiLang, text: string, n: number): string {
  const forms = text.split("|");
  const { locale, plural } = LANGS[lang];
  return forms[plural.indexOf(new Intl.PluralRules(locale).select(n))] ?? forms[forms.length - 1];
}
