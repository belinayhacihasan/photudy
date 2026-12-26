// Kitap üstündeki vurgu ve notlar: seçimi dikdörtgene çevirme + sıralı otomatik kayıt. Asıl PDF dosyası değişmez.
import { useEffect, useRef, useState } from "react";
import { ipc, type BookAnnotation } from "../../lib/ipc";

/**
 * [x, y, w, h], 0–1 oranlı. Tek tanım: ekranda GÖRÜNEN sayfa kutusuna göre (PDF'in kendi /Rotate'i uygulanmış hali),
 * başlangıç sol üst köşe. Zoom ve pencere boyutundan bağımsızdır.
 */
export type Rect = [x: number, y: number, w: number, h: number];

export interface Annotation extends Pick<BookAnnotation, "page" | "kind" | "color" | "text"> {
  /** Ekrandaki kimlik; veritabanı id'si ilk kayıtta oluşur. */
  key: number;
  rects: Rect[];
}

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Bozuk PDF yazı tiplerinden gelen NUL ve eşsiz vekil karakterler JSON/SQLite'ı bozar. */
const cleanText = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, 20_000).replace(/[\0\p{Surrogate}]/gu, "");

/** Seçimin bu sayfadaki parçaları (satır başına tek dikdörtgen) ve metni; seçim sayfada değilse null. */
export function readSelection(layer: HTMLElement, pageBox: HTMLElement, rotation: number): { rects: Rect[]; text: string } | null {
  const selection = getSelection();
  if (!selection || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  // s–e yazı yönünde, t–b satır yüksekliğinde; dik yazıda eksenler yer değiştirir.
  const lines: { s: number; e: number; t: number; b: number; vertical: boolean }[] = [];
  let text = "";
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    if (node.nodeName === "BR") text += " ";
    if (!(node instanceof Text)) continue;
    const part = document.createRange();
    part.setStart(node, node === range.startContainer ? range.startOffset : 0);
    part.setEnd(node, node === range.endContainer ? range.endOffset : node.length);
    text += part.toString();
    if (!part.toString().trim()) continue;
    const span = node.parentElement!;
    const vertical = Math.round((rotation + (parseFloat(span.style.getPropertyValue("--rotate")) || 0)) / 90) % 2 !== 0;
    const chars = part.getBoundingClientRect();
    const line = span.getBoundingClientRect(); // yazı tipi payı olmadan satır yüksekliği
    const box = vertical
      ? { s: chars.top, e: chars.bottom, t: line.left, b: line.right, vertical }
      : { s: chars.left, e: chars.right, t: line.top, b: line.bottom, vertical };
    const same = lines.find((l) => {
      const height = Math.min(l.b - l.t, box.b - box.t);
      const overlap = Math.min(l.b, box.b) - Math.max(l.t, box.t);
      const gap = Math.max(l.s, box.s) - Math.min(l.e, box.e);
      return l.vertical === vertical && overlap > height / 2 && gap < height * 2;
    });
    if (same) Object.assign(same, { s: Math.min(same.s, box.s), e: Math.max(same.e, box.e), t: Math.min(same.t, box.t), b: Math.max(same.b, box.b) });
    else lines.push(box);
  }
  const page = pageBox.getBoundingClientRect();
  const rects = lines.flatMap(({ s, e, t, b, vertical }): Rect[] => {
    const [left, right, top, bottom] = vertical ? [t, b, s, e] : [s, e, t, b];
    const x = clamp((left - page.left) / page.width, 0, 1);
    const y = clamp((top - page.top) / page.height, 0, 1);
    const w = clamp((right - page.left) / page.width, 0, 1) - x;
    const h = clamp((bottom - page.top) / page.height, 0, 1) - y;
    return w > 0.0005 && h > 0.0005 ? [[x, y, w, h]] : [];
  });
  return rects.length ? { rects: rects.slice(0, 500), text: cleanText(text) } : null;
}

const toJson = (rects: Rect[]) => JSON.stringify(rects.map((r) => r.map((v) => Math.round(v * 1e5) / 1e5)));
const isBlank = (a: Annotation) => a.kind === "note" && !a.text.trim();

/** Kitabın vurgu/notları. Kayıtlar tek sırada yazılır: hızlı düzenlemede ekle/güncelle/sil birbirini geçemez. */
export function useAnnotations(bookId: number, onError: (e: unknown) => void) {
  const [items, setItems] = useState<Annotation[]>([]);
  // Sıradaki iş, çalıştığı andaki son hali görsün diye ref'te.
  const live = useRef(items);
  const ids = useRef(new Map<number, number>());
  const dirty = useRef(new Set<number>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<number>(undefined);
  const nextKey = useRef(0);

  const put = (next: Annotation[]) => {
    live.current = next;
    setItems(next);
  };

  const save = async (key: number) => {
    const a = live.current.find((i) => i.key === key);
    const id = ids.current.get(key);
    // Silinmiş ya da boş bırakılmış not veritabanında durmaz.
    if (!a || isBlank(a)) {
      if (id === undefined) return;
      await ipc.deleteBookAnnotation(id);
      ids.current.delete(key);
    } else if (id === undefined) {
      const row = await ipc.createBookAnnotation({ bookId, page: a.page, kind: a.kind, color: a.color, rectsJson: toJson(a.rects), text: a.text });
      ids.current.set(key, row.id);
    } else await ipc.updateBookAnnotation({ id, color: a.color, rectsJson: toJson(a.rects), text: a.text });
  };

  const flush = () => {
    clearTimeout(timer.current);
    for (const key of dirty.current)
      queue.current = queue.current
        .then(() => save(key))
        .catch((e) => {
          dirty.current.add(key); // sonraki kayıtta yeniden denenir
          onError(e);
        });
    dirty.current.clear();
  };

  useEffect(() => {
    let stale = false;
    ipc.listBookAnnotations(bookId).then((rows) => {
      if (stale) return;
      const loaded = rows.map((row): Annotation => {
        const key = ++nextKey.current;
        ids.current.set(key, row.id);
        return { key, page: row.page, kind: row.kind, color: row.color, text: row.text, rects: JSON.parse(row.rects_json) };
      });
      put([...loaded, ...live.current]);
    }, onError);
    return () => {
      stale = true;
      flush(); // kitap kapanırken bekleyen kayıt kaybolmasın
    };
  }, [bookId]);

  return {
    items,
    add: (a: Omit<Annotation, "key">) => {
      const key = ++nextKey.current;
      put([...live.current, { ...a, key }]);
      dirty.current.add(key);
      flush();
      return key;
    },
    /** Yazarken/sürüklerken sık çağrılır: gecikmeli kaydeder. */
    change: (key: number, patch: Partial<Pick<Annotation, "color" | "rects" | "text">>) => {
      put(live.current.map((a) => (a.key === key ? { ...a, ...patch } : a)));
      dirty.current.add(key);
      clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, 500);
    },
    remove: (key: number) => {
      put(live.current.filter((a) => a.key !== key));
      dirty.current.add(key);
      flush();
    },
    flush,
    /** Yazılmadan bırakılan notlar listeden düşer (`editing` hariç). */
    prune: (editing: number | null) => {
      const kept = live.current.filter((a) => a.key === editing || !isBlank(a));
      if (kept.length < live.current.length) put(kept);
    },
  };
}
