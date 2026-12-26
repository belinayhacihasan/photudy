// Dil dosyalarını İngilizce kaynakla karşılaştırır; hata varsa çıkış kodu 1 (derleme düşer).
//   node scripts/check-locales.mjs          tüm diller, kısa özet
//   node scripts/check-locales.mjs fr ja    yalnız bu diller, uyarılar tek tek listelenir
//   node scripts/check-locales.mjs --write  packaging/*.desktop açıklamalarını ui.native.tagline'dan yeniler
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const DIR = new URL("../src/lib/locales/", import.meta.url);
const FILES = ["ui", "photon", "messages"];
const { LANGS } = await import(new URL("langs.ts", DIR));

/** { "ui.common.save": "Save", "photon.tactics.fsrs.steps.0": … } — dizi uzunluğu ve kimlikler de anahtara girer. */
const flat = (value, path, out = new Map()) => {
  if (typeof value === "string") return out.set(path, value);
  for (const [k, v] of Object.entries(value)) flat(v, `${path}.${k}`, out);
  return out;
};
const source = async (id, file) => (await import(new URL(`${id}/${file}.ts`, DIR)))[file];
const unique = (text, re) => [...new Set(text.match(re))].sort().join(" ");
const PARAM = /\{\w+\}/g;
/** Olduğu gibi kalması gereken parçalar. */
const FIXED = /sudo [a-z]+ \S+ espeak-ng|manifest\.json|\$\$…\$\$|\$…\$|\$\$\.\.\.\$\$|\$\.\.\.\$|\.onnx\.json|\.onnx|\.json|https?:\/\/|127\.0\.0\.1|E = hν|Dr\. Pengino Po Photon|[←→]/g;
const BRANDS = /Photudy|Dr\. Photon|Pomodoro|FSRS|Piper|espeak-ng|LaTeX/g;
/** Üst bar tek satırda kalsın (1366 px): sekme adlarının ve durum hapının toplam genişliği; CJK/Korece/Hintçe/Bengalce harfi iki sayılır. */
const NAV_MAX = 78;
const width = (text) => [...text].reduce((w, c) => w + (/[\u0900-\u09ff\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(c) ? 1.7 : /\p{M}/u.test(c) ? 0 : 1), 0);

const en = new Map();
for (const file of FILES) flat(await source("en", file), file, en);
const write = process.argv.includes("--write");
const picked = process.argv.slice(2).filter((a) => a !== "--write");
const dirs = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const errors = [];
for (const id of new Set([...dirs, ...picked])) if (!LANGS[id]) errors.push(`${id}: langs.ts içinde yok`);

for (const id of Object.keys(LANGS)) {
  if (picked.length && !picked.includes(id)) continue;
  const { locale, plural, dir } = LANGS[id];
  const warnings = [];
  const fail = (key, why) => errors.push(`${id} ${key}: ${why}`);
  const texts = new Map();
  const todo = [];
  if (!existsSync(new URL(`${id}/index.ts`, DIR))) errors.push(`${id}/index.ts: yok`);
  for (const file of FILES)
    try {
      const value = await source(id, file);
      // İngilizceyi yeniden dışa aktaran geçici dosya: hata değil, çevrilmemiş.
      if (id !== "en" && value === (await source("en", file))) todo.push(`${file}.ts`);
      else flat(value, file, texts);
    } catch (e) {
      errors.push(`${id}/${file}.ts: ${e.message}`);
      todo.push(`${file}.ts`);
    }
  // Çoğul sınıfı tek bir sayıysa (ör. Arapça "iki") biçimde {n} yazılmayabilir.
  const rules = new Intl.PluralRules(locale);
  const single = plural.map((c) => Array.from({ length: 300 }, (_, n) => rules.select(n)).filter((x) => x === c).length === 1);

  for (const key of en.keys()) if (!texts.has(key) && !todo.includes(`${key.split(".")[0]}.ts`)) fail(key, "eksik");
  let same = 0;
  for (const [key, text] of texts) {
    const from = en.get(key);
    if (from === undefined) {
      fail(key, "İngilizcede yok (fazla anahtar ya da dizi öğesi)");
      continue;
    }
    if (!text.trim()) fail(key, "boş metin");
    // tr/messages Rust metninin aynısıdır (kalıp); {1} orada fazladan bulunabilir.
    const pattern = id === "tr" && key.startsWith("messages.");
    if (!pattern && unique(text, PARAM) !== unique(from, PARAM)) fail(key, `parametreler farklı: "${unique(text, PARAM)}", beklenen "${unique(from, PARAM)}"`);

    const forms = text.split("|");
    if (forms.length > 1) {
      if (!from.includes("{n}")) fail(key, "`|` yalnız {n} içeren metinde kullanılır");
      else if (forms.length !== plural.length) fail(key, `${forms.length} çoğul biçim var, ${plural.length} olmalı (${plural.join("|")})`);
      else
        forms.forEach((form, i) => {
          if (!form.trim()) fail(key, `boş çoğul biçim (${plural[i]})`);
          if (!form.includes("{n}") && !single[i]) fail(key, `"${plural[i]}" biçiminde {n} yok (birden çok sayı bu biçimi kullanır)`);
        });
    } else if (from.includes("|") && plural.length > 2) fail(key, `çoğul biçimler eksik (${plural.join("|")})`);

    const arrows = (v) => (dir === "rtl" ? v.replace(/[←→]/g, (a) => (a === "←" ? "→" : "←")) : v);
    if (unique(text, FIXED) !== unique(arrows(from), FIXED)) fail(key, `değişmeyecek parça farklı: "${unique(text, FIXED)}", beklenen "${unique(arrows(from), FIXED)}"`);
    // Yan yana eklenen metinlerin kenar boşluğu; Çince/Japoncada gerekmez.
    const edge = (v) => [/^\s/.test(v), /\s$/.test(v)].join();
    if (!["zh", "ja"].includes(id) && edge(text) !== edge(from)) fail(key, "baştaki/sondaki boşluk İngilizceden farklı");

    if (id === "en" || pattern) continue;
    if (text === from) {
      same++;
      if (/\p{L}{2}/u.test(from.replace(PARAM, ""))) warnings.push(`${key}: İngilizceyle aynı: ${JSON.stringify(text)}`);
    } else if (unique(text, BRANDS) !== unique(from, BRANDS)) warnings.push(`${key}: marka/terim farklı: "${unique(text, BRANDS)}", İngilizcede "${unique(from, BRANDS)}"`);
  }
  const bar = [...texts].filter(([k]) => k.startsWith("ui.nav.")).reduce((w, [, v]) => w + width(v), 0);
  if (bar > NAV_MAX) warnings.push(`ui.nav.*: sekme adları toplam ${Math.round(bar)} harf genişliğinde; üst bara sığması için en çok ${NAV_MAX}`);

  console.log(`${id}: ${texts.size}/${en.size} metin, İngilizceyle aynı ${same}, uyarı ${warnings.length}${todo.length ? ` — ÇEVRİLMEDİ: ${todo.join(", ")}` : ""}`);
  if (picked.length) for (const w of warnings.slice(0, 200)) console.log(`  uyarı ${w}`);
}
// Uygulama menüsü: çevrilmemiş dil satır almaz. .deb şablonu aynı içerik, kategoriyi Tauri doldurur.
const DESKTOP = new URL("../packaging/photudy.desktop", import.meta.url);
const DEB = new URL("../packaging/photudy-deb.desktop", import.meta.url);
const CODES = { pt: "pt_BR", zh: "zh_CN" };
const enUi = await source("en", "ui");
const comments = [`Comment=${enUi.native.tagline}`];
for (const id of Object.keys(LANGS)) {
  const ui = await source(id, "ui").catch(() => enUi);
  if (ui !== enUi && ui.native.tagline) comments.push(`Comment[${CODES[id] ?? id}]=${ui.native.tagline}`);
}
const desktop = readFileSync(DESKTOP, "utf8")
  .replace(/^Comment(\[.*\])?=.*\n/gm, "")
  .replace(/^Name=.*\n/m, (name) => `${name}${comments.join("\n")}\n`);
for (const [file, text] of [[DESKTOP, desktop], [DEB, desktop.replace(/^Categories=.*$/m, "Categories={{categories}}")]]) {
  if (write) writeFileSync(file, text);
  else if (!existsSync(file) || readFileSync(file, "utf8") !== text) errors.push(`packaging/${file.pathname.split("/").pop()}: eski; node scripts/check-locales.mjs --write`);
}

if (errors.length) {
  console.error(`\n${errors.length} HATA`);
  for (const e of errors.slice(0, 200)) console.error(`  ${e}`);
  process.exit(1);
}
console.log("Dil dosyaları tutarlı.");
