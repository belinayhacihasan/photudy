// Dil kaydı. Yalnız veri + çoğul kuralı: scripts/check-locales.mjs de (Node) bu dosyayı okur.
export type UiLang = "en" | "zh" | "hi" | "es" | "ar" | "fr" | "pt" | "ru" | "tr" | "de" | "ja" | "sv";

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
};

/** `a|b|c` metninden `n`'e uyan biçim; tek biçim her sayıda geçerlidir. */
export function pluralForm(lang: UiLang, text: string, n: number): string {
  const forms = text.split("|");
  const { locale, plural } = LANGS[lang];
  return forms[plural.indexOf(new Intl.PluralRules(locale).select(n))] ?? forms[forms.length - 1];
}
