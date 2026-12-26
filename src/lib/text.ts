/** Aramada karşılaştırma biçimi: harf büyüklüğü, aksan, Arapça hareke ve tam/yarım genişlik fark etmez (dilden bağımsız). */
export const fold = (v: string) =>
  v
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u0640\u064b-\u065f\u0670]/g, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/ß/g, "ss");
