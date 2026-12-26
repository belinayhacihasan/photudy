import { useI18n, type Key } from "../../lib/i18n";
import type { PDFDocumentProxy, PDFPageProxy, PageViewport } from "pdfjs-dist";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import DeleteButton from "../planner/DeleteButton";
import { clamp, readSelection, type Annotation, type Rect, type useAnnotations } from "./annotations";
import { TextLayerBuilder } from "./pdf";

export type Tool = "text" | "area" | "note";

export const COLORS: [string, Key][] = [
  ["#ffd60a", "reader.yellow"],
  ["#5fd13a", "reader.green"],
  ["#3fb8ff", "reader.blue"],
  ["#ff6fae", "reader.pink"],
  ["#ff9f1c", "reader.orange"],
];

/** PDF.js'in %100'ü 72 dpi, ekranınki 96. */
const CSS_UNITS = 96 / 72;
/** Dev sayfada (poster) belleği taşırma; pdf.js görüntüleyicisinin sınırı. */
const MAX_PIXELS = 2 ** 25;
const pct = (v: number) => `${v * 100}%`;
const boxStyle = ([x, y, w, h]: Rect): CSSProperties => ({ left: pct(x), top: pct(y), width: pct(w), height: pct(h) });

interface Shown {
  no: number;
  page: PDFPageProxy;
  base: PageViewport;
  canvas: HTMLCanvasElement;
}

interface Props {
  doc: PDFDocumentProxy;
  page: number;
  /** null = genişliğe sığdır. */
  zoom: number | null;
  onZoomPct: (pct: number) => void;
  tool: Tool;
  onTool: (tool: Tool) => void;
  marks: ReturnType<typeof useAnnotations>;
  active: number | null;
  onActive: (key: number | null) => void;
  color: string;
  onColor: (color: string) => void;
  onError: (e: unknown) => void;
}

/** Tek sayfa: canvas + vurgular + seçilebilir metin katmanı + notlar. Yalnız görünen sayfa çizilir. */
export default function PdfPage({ doc, page, zoom, onZoomPct, tool, onTool, marks, active, onActive, color, onColor, onError }: Props) {
  const { t } = useI18n();
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const textHost = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [shown, setShown] = useState<Shown | null>(null);
  const [textless, setTextless] = useState(false);
  /** Renk bekleyen seçim; `drawing` = alan hâlâ sürükleniyor. */
  const [pending, setPending] = useState<{ rects: Rect[]; text: string; drawing?: boolean } | null>(null);
  const dragged = useRef(false);

  // Taranmış sayfada seçilecek metin yok: doğrudan alan seçilir.
  const mode = tool === "text" && textless ? "area" : tool;
  const scaleOf = (base: PageViewport) => (zoom === null ? width / base.width : (zoom / 100) * CSS_UNITS);
  const scale = shown ? scaleOf(shown.base) : 1;
  const items = shown ? marks.items.filter((a) => a.page === shown.no) : [];
  const current = items.find((a) => a.key === active);
  const target = pending ?? current;

  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    watch.observe(scroller.current!);
    return () => watch.disconnect();
  }, []);

  // Çizim: yeni canvas hazır olunca eskisinin yerine geçer; sayfa/zoom değişince süren çizim iptal edilir.
  useEffect(() => {
    if (!width) return;
    let stale = false;
    let render: { cancel: () => void } | undefined;
    const draw = async () => {
      const pdfPage = await doc.getPage(page);
      if (stale) return;
      const base = pdfPage.getViewport({ scale: 1 });
      const viewport = pdfPage.getViewport({ scale: scaleOf(base) });
      const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (viewport.width * viewport.height)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width * ratio);
      canvas.height = Math.round(viewport.height * ratio);
      canvas.className = "block h-full w-full";
      const task = pdfPage.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      render = task;
      await task.promise;
      if (!stale) setShown({ no: page, page: pdfPage, base, canvas });
    };
    // Aynı sayfa yeniden boyutlanırken canvas CSS ile esner; net çizim durunca yapılır.
    const timer = setTimeout(() => draw().catch((e) => !stale && onError(e)), shown?.no === page ? 120 : 0);
    return () => {
      stale = true;
      clearTimeout(timer);
      render?.cancel();
    };
  }, [doc, page, zoom, zoom === null ? width : width > 0]);

  useLayoutEffect(() => {
    if (shown) canvasHost.current?.replaceChildren(shown.canvas);
  }, [shown?.canvas]);

  // Metin katmanı ölçeği CSS değişkeninden alır; zoom'da yeniden kurulmaz.
  useEffect(() => {
    if (!shown) return;
    let stale = false;
    const { page: pdfPage, base } = shown;
    const layer = new TextLayerBuilder({ pdfPage });
    textHost.current!.replaceChildren(layer.div);
    layer.render({ viewport: base.clone({ scale }) } as Parameters<typeof layer.render>[0]).then(
      () => !stale && setTextless(!layer.div.textContent?.trim()),
      (e) => !stale && onError(e),
    );
    return () => {
      stale = true;
      layer.cancel();
      pdfPage.cleanup();
      setPending(null);
    };
  }, [shown?.page]);

  // Zoom/sürükleme sonrası okunan yer kaymasın; yeni sayfa baştan başlar.
  const lastScale = useRef(scale);
  useLayoutEffect(() => {
    scroller.current!.scrollTop *= scale / lastScale.current;
    lastScale.current = scale;
    if (shown) onZoomPct(Math.round((scale / CSS_UNITS) * 100));
  }, [scale, !shown]);
  useLayoutEffect(() => scroller.current?.scrollTo(0, 0), [shown?.no]);

  // Listeden seçilen vurgu/not görünür alana gelsin.
  useEffect(() => {
    const el = box.current?.querySelector(`[data-key="${active}"]`);
    if (!el) return;
    const [a, b] = [el.getBoundingClientRect(), scroller.current!.getBoundingClientRect()];
    if (a.top < b.top || a.bottom > b.bottom) el.scrollIntoView({ block: "center" });
  }, [active, shown?.no]);

  useEffect(() => {
    const onUp = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(".mark-bar, .pdf-note, .pdf-tool-layer")) return;
      // Tıklamayla kalkan seçim ancak olaydan sonra boşalır.
      setTimeout(() => {
        if (shown && textHost.current && box.current) setPending(readSelection(textHost.current, box.current, shown.base.rotation));
      });
    };
    document.addEventListener("pointerup", onUp);
    return () => document.removeEventListener("pointerup", onUp);
  }, [shown]);

  useEffect(() => setPending(null), [tool]);

  const point = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)] as const;
  };

  const startArea = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button) return;
    const el = e.currentTarget;
    const [x0, y0] = point(e);
    dragged.current = false;
    setPending(null);
    el.setPointerCapture(e.pointerId);
    let rect: Rect | null = null;
    const move = (m: PointerEvent) => {
      const [x, y] = point(m);
      rect = Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 5 || x === x0 || y === y0 ? null : [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)];
      dragged.current ||= rect !== null;
      setPending(rect && { rects: [rect], text: "", drawing: true });
    };
    const stop = () => {
      el.removeEventListener("pointermove", move);
      setPending(rect && { rects: [rect], text: "" });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", stop, { once: true });
  };

  const onClick = (e: MouseEvent) => {
    if (!shown || (e.target instanceof Element && e.target.closest(".mark-bar, .pdf-note"))) return;
    const [x, y] = point(e);
    if (tool === "note") {
      const [w, h] = [0.36, 0.09];
      onActive(marks.add({ page: shown.no, kind: "note", color, text: "", rects: [[Math.min(x, 1 - w), Math.min(y, 1 - h), w, h]] }));
      return onTool("text");
    }
    if (dragged.current) return void (dragged.current = false);
    if (mode === "text" && !getSelection()?.isCollapsed) return;
    const hit = items.filter((a) => a.kind === "highlight" && a.rects.some((r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]));
    onActive(hit.at(-1)?.key ?? null);
  };

  // Var olan nota yazmaya geçince not/alan modu biter; sonraki tık yeni not açmasın.
  const focusNote = (key: number | null) => {
    onActive(key);
    if (key !== null) onTool("text");
  };

  /** `keep`: renk seçici açıkken çubuk kapanmaz, sonraki değerler aynı vurguyu günceller. */
  const pick = (next: string, keep: boolean) => {
    onColor(next);
    if (pending && shown) {
      const key = marks.add({ page: shown.no, kind: "highlight", color: next, text: pending.text, rects: pending.rects });
      getSelection()?.removeAllRanges();
      setPending(null);
      onActive(keep ? key : null);
      onTool("text");
    } else if (current) {
      marks.change(current.key, { color: next });
      if (!keep && current.kind === "highlight") onActive(null);
    }
  };

  // Tam piksel: canvas ile birebir örtüşsün, yazı bulanmasın.
  const size = shown ? ({ width: Math.round(shown.base.width * scale), height: Math.round(shown.base.height * scale), "--total-scale-factor": scale * shown.base.userUnit } as CSSProperties) : undefined;
  const hint = tool === "note" ? "reader.noteHint" : tool === "area" ? "reader.areaHint" : textless ? "reader.textless" : null;

  return (
    <div className="relative min-w-0 flex-1">
      <div ref={scroller} dir="ltr" className="pdf-scroll absolute inset-0 overflow-x-auto overflow-y-scroll p-1.5">
        <div
          ref={box}
          className="pdf-page"
          aria-label={t("reader.page", { page: shown?.no ?? page })}
          role="group"
          hidden={!shown}
          onClick={onClick}
          style={size}
        >
          <div ref={canvasHost} className="absolute inset-0" />
          {items.map(
            (a) =>
              a.kind === "highlight" &&
              a.rects.map((r, i) => <div key={`${a.key}-${i}`} data-key={a.key} className={`pdf-mark ${a.key === active ? "is-active" : ""}`} style={{ ...boxStyle(r), backgroundColor: a.color }} />),
          )}
          <div ref={textHost} />
          {mode !== "text" && <div className="pdf-tool-layer" onPointerDown={mode === "area" ? startArea : undefined} />}
          {pending && !pending.text && pending.rects.map((r, i) => <div key={i} className="pdf-area" style={boxStyle(r)} />)}
          {items.map((a) => a.kind === "note" && <PageNote key={a.key} note={a} active={a.key === active} onActive={focusNote} marks={marks} />)}
          {target && !pending?.drawing && (
            <ColorBar rects={target.rects} value={current && !pending ? current.color : null} last={color} onPick={pick}>
              {current && !pending && (
                <DeleteButton key={current.key} label={t(current.kind === "note" ? "reader.noteItem" : "reader.highlightItem")} onConfirm={() => marks.remove(current.key)} />
              )}
            </ColorBar>
          )}
        </div>
      </div>
      {hint && (
        <p key={hint} role="status" className={`pdf-hint ${tool === "text" ? "is-brief" : ""}`}>
          {t(hint)}
        </p>
      )}
    </div>
  );
}

interface BarProps {
  rects: Rect[];
  /** Seçili vurgunun rengi; yeni seçimde null. */
  value: string | null;
  last: string;
  onPick: (color: string, keep: boolean) => void;
  children?: ReactNode;
}

/** Seçimin/vurgunun yanında renk çubuğu. */
function ColorBar({ rects, value, last, onPick, children }: BarProps) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const swatches = COLORS.some(([c]) => c === last) ? COLORS : [...COLORS, [last, "reader.lastColor"] as const];

  // Altta yer yoksa üste, o da yoksa görünen alanın dibine; hep görünür kalır.
  useLayoutEffect(() => {
    const el = ref.current!;
    const page = el.parentElement!.getBoundingClientRect();
    const view = el.closest(".pdf-scroll")!.getBoundingClientRect();
    const end = rects[rects.length - 1];
    const below = page.top + Math.max(...rects.map((r) => r[1] + r[3])) * page.height + 6;
    const above = page.top + Math.min(...rects.map((r) => r[1])) * page.height - el.offsetHeight - 6;
    const lowest = view.bottom - el.offsetHeight - 6;
    const top = below <= lowest ? below : above >= view.top ? above : lowest;
    const left = clamp(page.left + (end[0] + end[2] / 2) * page.width - el.offsetWidth / 2, view.left + 6, view.right - el.offsetWidth - 18);
    el.style.top = `${top - page.top}px`;
    el.style.left = `${left - page.left}px`;
  });

  return (
    // Odak notta/seçim metinde kalsın.
    <div ref={ref} role="toolbar" aria-label={t("reader.color")} className="mark-bar" onMouseDown={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}>
      {swatches.map(([c, name]) => (
        <button key={c} type="button" className="swatch" style={{ backgroundColor: c }} title={t(name)} aria-label={t(name)} aria-pressed={(value ?? last) === c} onClick={() => onPick(c, false)} />
      ))}
      <label className="swatch swatch-any" title={t("reader.customColor")}>
        <input type="color" aria-label={t("reader.customColor")} value={value ?? last} onChange={(e) => onPick(e.target.value, true)} />
      </label>
      {children}
    </div>
  );
}

interface NoteProps {
  note: Annotation;
  active: boolean;
  onActive: (key: number | null) => void;
  marks: ReturnType<typeof useAnnotations>;
}

/** Sayfa üstünde klavyeyle yazılan yapışkan not. */
function PageNote({ note, active, onActive, marks }: NoteProps) {
  const { t } = useI18n();
  const area = useRef<HTMLTextAreaElement>(null);
  const [x, y, w, h] = note.rects[0];

  useEffect(() => {
    if (active) area.current?.focus({ preventScroll: true });
  }, [active]);

  const drag = (e: ReactPointerEvent<HTMLElement>, resize: boolean) => {
    if (e.button) return;
    e.preventDefault(); // yazarken taşınırsa odak notta kalsın
    const el = e.currentTarget;
    const page = el.closest(".pdf-page")!.getBoundingClientRect();
    el.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - e.clientX) / page.width;
      const dy = (m.clientY - e.clientY) / page.height;
      const rect: Rect = resize ? [x, y, clamp(w + dx, 0.1, 1 - x), clamp(h + dy, 0.04, 1 - y)] : [clamp(x + dx, 0, 1 - w), clamp(y + dy, 0, 1 - h), w, h];
      marks.change(note.key, { rects: [rect] });
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("lostpointercapture", () => el.removeEventListener("pointermove", move), { once: true });
  };

  return (
    <div
      data-key={note.key}
      className={`pdf-note ${active ? "is-active" : ""}`}
      style={{ ...boxStyle(note.rects[0]), "--note": note.color } as CSSProperties}
    >
      <div className="pdf-note-grip" title={t("reader.moveNote")} onPointerDown={(e) => drag(e, false)} />
      <textarea
        ref={area}
        dir="auto"
        aria-label={t("reader.noteText", { page: note.page })}
        placeholder={t("reader.notePh")}
        maxLength={20_000}
        value={note.text}
        onFocus={() => onActive(note.key)}
        onChange={(e) => {
          const el = e.target;
          // Yazdıkça kutu aşağı uzar; sayfa sonunda kaydırmaya geçer.
          const grow = (el.scrollHeight - el.clientHeight) / el.closest(".pdf-page")!.clientHeight;
          marks.change(note.key, { text: el.value, ...(grow > 0 && { rects: [[x, y, w, Math.min(1 - y, h + grow)]] }) });
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          e.currentTarget.blur();
        }}
        onBlur={(e) => {
          // Renk seçici penceresi açılınca pencere odağı gider ama not etkin kalır.
          if (document.activeElement === e.target || e.relatedTarget?.closest(".mark-bar")) return;
          marks.flush();
          onActive(null);
        }}
      />
      <div className="pdf-note-size" title={t("reader.resizeNote")} onPointerDown={(e) => drag(e, true)} />
    </div>
  );
}
