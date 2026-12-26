import { translateMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Highlighter, PanelLeft, Search, SquareDashedMousePointer, StickyNote, ZoomIn, ZoomOut } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ipc, type Book } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import { clamp, useAnnotations } from "./annotations";
import NotePane from "./NotePane";
import { openPdf } from "./pdf";
import PdfPage, { COLORS, type Tool } from "./PdfPage";
import { fold } from "../../lib/text";

interface Mark {
  page: number;
  label: string;
}

const small = "px-3! py-1! text-xs!";
const iconButton = "shrink-0 px-2! py-1! text-xs! @max-[480px]:px-1!";
/** Ok tuşu ve harfler bunların içinde yazıya aittir; sayfa çevirmez, not açmaz. */
const TYPING = "input, textarea, select, math-field, dialog, [contenteditable=true], [role=separator]";
const ZOOM = { step: 25, min: 25, max: 300 };

function parseMarks(json: string): Mark[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((m) => Number.isInteger(m?.page)) : [];
  } catch {
    return [];
  }
}

/** Okuma görünümü: her dilde solda kitap, sağda defter; panoların içi arayüz yönündedir. */
export default function PdfReader({ book, onClose }: { book: Book; onClose: () => void }) {
  const { t, dir } = useI18n();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(book.last_page);
  const [pageInput, setPageInput] = useState(String(book.last_page));
  const [zoom, setZoom] = useState<number | null>(null);
  const [zoomPct, setZoomPct] = useState(100);
  const [error, setError] = useState("");
  const [bookmarks, setBookmarks] = useState(() => parseMarks(book.bookmarks_json));
  const [markLabel, setMarkLabel] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<{ hits: { page: number; count: number }[]; scanned: number } | null>(null);
  const [panel, setPanel] = useState(false);
  const [tool, setTool] = useState<Tool>("text");
  const [active, setActive] = useState<number | null>(null);
  const [color, setColor] = useState(COLORS[0][0]);
  const [split, setSplit] = useState(50);
  const layout = useRef<HTMLDivElement>(null);
  const searchRun = useRef(0);
  /** Henüz yazılmamış son sayfa. */
  const unsaved = useRef<number | null>(null);
  const total = doc?.numPages ?? book.total_pages ?? 1;

  const fail = (e: unknown) => setError(String(e));
  const marks = useAnnotations(book.id, fail);

  const go = (n: number) => {
    if (!doc || !Number.isFinite(n)) return;
    setPage(clamp(Math.trunc(n), 1, doc.numPages));
    setActive(null);
  };

  const flush = () => {
    if (unsaved.current === null) return;
    const last = unsaved.current;
    unsaved.current = null;
    ipc.updateBookProgress(book.id, last).catch(fail);
  };

  useEffect(() => {
    let stale = false;
    let task: ReturnType<typeof openPdf> | undefined;
    ipc
      .bookPdfSize(book.id)
      .then(async (size) => {
        if (stale) return;
        task = openPdf(size, (begin, end) => ipc.readBookPdfRange(book.id, begin, end), (e) => !stale && fail(e));
        const pdf = await task.promise;
        if (stale) return;
        const start = Math.min(pdf.numPages, Math.max(1, book.last_page));
        if (pdf.numPages !== book.total_pages) await ipc.updateBookProgress(book.id, start, pdf.numPages);
        setPage(start);
        setDoc(pdf);
      })
      .catch((e) => !stale && fail(e));
    return () => {
      stale = true;
      searchRun.current++;
      void task?.destroy();
    };
  }, [book.id]);

  // Son renk ve bölme oranı kitaplar arasında ortaktır.
  useEffect(() => {
    ipc.getSettings().then((s) => {
      if (/^#[0-9a-f]{6}$/i.test(s.highlight_color ?? "")) setColor(s.highlight_color);
      const saved = Number(s.reader_split);
      if (saved >= 30 && saved <= 70) setSplit(saved);
    }, fail);
  }, []);

  useEffect(() => {
    setPageInput(String(page));
    if (!doc) return;
    unsaved.current = page;
    const timer = setTimeout(flush, 500);
    return () => clearTimeout(timer);
  }, [doc, page]);

  // Sekme/görünüm değişirken bekleyen sayfa kaybolmasın.
  useEffect(() => flush, []);

  useEffect(() => marks.prune(active), [active]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || (e.target instanceof Element && e.target.closest(TYPING))) return;
      // Ok, ekrandaki ileri/geri düğmesinin baktığı yöne çevirir.
      if (e.key === (dir === "rtl" ? "ArrowLeft" : "ArrowRight")) go(page + 1);
      if (e.key === (dir === "rtl" ? "ArrowRight" : "ArrowLeft")) go(page - 1);
      if (e.key === "n" || e.key === "N") setTool("note");
      if (e.key === "Escape") {
        setTool("text");
        setActive(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const chooseColor = (next: string) => {
    setColor(next);
    ipc.setSetting("highlight_color", next).catch(fail);
  };

  const saveSplit = (value = split) => {
    setSplit(value);
    ipc.setSetting("reader_split", String(Math.round(value))).catch(fail);
  };

  const runSearch = async (e: FormEvent) => {
    e.preventDefault();
    const needle = fold(query.trim());
    const id = ++searchRun.current;
    if (!doc || !needle) return setSearch(null);
    const hits: { page: number; count: number }[] = [];
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const content = await (await doc.getPage(n)).getTextContent();
        if (searchRun.current !== id) return;
        const text = fold(content.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? " " : "") : "")).join(""));
        const count = text.split(needle).length - 1;
        if (count) hits.push({ page: n, count });
        if (n % 10 === 0 || n === doc.numPages) setSearch({ hits: [...hits], scanned: n });
      }
    } catch (err) {
      if (searchRun.current === id) fail(err);
    }
  };

  const saveBookmarks = (next: Mark[]) => {
    setBookmarks(next);
    ipc.updateBookBookmarks(book.id, JSON.stringify(next)).catch(fail);
  };

  const addBookmark = (e: FormEvent) => {
    e.preventDefault();
    const mark = { page, label: markLabel.trim() || t("reader.page", { page }) };
    saveBookmarks([...bookmarks, mark].sort((a, b) => a.page - b.page));
    setMarkLabel("");
  };

  const top = (key: number) => Math.min(...marks.items.find((a) => a.key === key)!.rects.map((r) => r[1]));
  const listed = marks.items.filter((a) => a.kind === "highlight" || a.text.trim()).sort((a, b) => a.page - b.page || top(a.key) - top(b.key));
  const toggle = (on: boolean) => ({ variant: on ? ("blue" as const) : ("white" as const), "aria-pressed": on });

  const flip = dir === "rtl" ? "-scale-x-100" : "";
  const heading = "mb-1 flex items-center gap-1 text-xs font-bold text-(--accent)";

  return (
    <div ref={layout} dir="ltr" className="grid h-full" style={{ gridTemplateColumns: `minmax(400px, ${split}fr) 10px minmax(400px, ${100 - split}fr)`, gridTemplateRows: "minmax(0, 1fr)" }}>
      <section aria-label={book.title} dir={dir} className="aero-window @container">
        {/* Düğmeye basınca odak defterde kalsın: yazarken sayfa çevrilebilir. */}
        <header className="aero-title reader-title" onMouseDown={(e) => !(e.target instanceof HTMLInputElement) && e.preventDefault()}>
          <AeroButton variant="white" className={iconButton} aria-label={t("reader.library")} title={t("reader.library")} onClick={onClose}>
            <ArrowLeft size={15} aria-hidden className={flip} />
          </AeroButton>
          <h2 dir="auto" className="min-w-0 flex-1 truncate" title={book.title}>
            {book.title}
          </h2>
          <AeroButton variant="blue" className={iconButton} aria-label={t("reader.prevPage")} title={t("reader.prevPage")} disabled={!doc || page <= 1} onClick={() => go(page - 1)}>
            <ChevronLeft size={15} aria-hidden className={flip} />
          </AeroButton>
          <form
            dir="ltr"
            onSubmit={(e) => {
              e.preventDefault();
              go(Number(pageInput));
            }}
            className="flex shrink-0 items-center gap-1 text-xs"
          >
            <input
              className="aero-field w-11 px-1! py-0.5! text-center"
              inputMode="numeric"
              aria-label={t("reader.pageNumber")}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => (Number(pageInput) ? Number(pageInput) !== page && go(Number(pageInput)) : setPageInput(String(page)))}
            />
            / {total}
          </form>
          <AeroButton variant="blue" className={iconButton} aria-label={t("reader.nextPage")} title={t("reader.nextPage")} disabled={!doc || page >= total} onClick={() => go(page + 1)}>
            <ChevronRight size={15} aria-hidden className={flip} />
          </AeroButton>
          <span className="w-1 shrink-0 @max-[480px]:hidden" />
          <AeroButton
            variant="white"
            className={iconButton}
            aria-label={t("reader.zoomOut")}
            title={t("reader.zoomOut")}
            disabled={!doc || zoomPct <= ZOOM.min}
            onClick={() => setZoom(Math.max(ZOOM.min, Math.ceil(zoomPct / ZOOM.step - 1) * ZOOM.step))}
          >
            <ZoomOut size={15} aria-hidden />
          </AeroButton>
          <AeroButton {...toggle(zoom === null)} className={`${iconButton} w-12 px-0!`} aria-label={t("reader.fit")} title={t("reader.fit")} onClick={() => setZoom(null)}>
            {t("planner.pct", { pct: zoomPct })}
          </AeroButton>
          <AeroButton
            variant="white"
            className={iconButton}
            aria-label={t("reader.zoomIn")}
            title={t("reader.zoomIn")}
            disabled={!doc || zoomPct >= ZOOM.max}
            onClick={() => setZoom(Math.min(ZOOM.max, Math.floor(zoomPct / ZOOM.step + 1) * ZOOM.step))}
          >
            <ZoomIn size={15} aria-hidden />
          </AeroButton>
          <span className="w-1 shrink-0 @max-[480px]:hidden" />
          <AeroButton {...toggle(tool === "area")} className={iconButton} aria-label={t("reader.areaTool")} title={t("reader.areaTool")} disabled={!doc} onClick={() => setTool(tool === "area" ? "text" : "area")}>
            <SquareDashedMousePointer size={15} aria-hidden />
          </AeroButton>
          <AeroButton {...toggle(tool === "note")} className={iconButton} aria-label={t("reader.addNote")} title={t("reader.addNote")} disabled={!doc} onClick={() => setTool(tool === "note" ? "text" : "note")}>
            <StickyNote size={15} aria-hidden />
          </AeroButton>
          <AeroButton {...toggle(panel)} className={iconButton} aria-label={t("reader.panel")} title={t("reader.panel")} onClick={() => setPanel(!panel)}>
            <PanelLeft size={15} aria-hidden className={flip} />
          </AeroButton>
        </header>
        <div role="progressbar" aria-label={t("reader.progress")} aria-valuenow={Math.round((page / total) * 100)} aria-valuemin={0} aria-valuemax={100} className="aero-track h-1.5! shrink-0 rounded-none! border-x-0!">
          <div className="aero-fill fill-blue" style={{ width: `${(page / total) * 100}%` }} />
        </div>
        {error && (
          <p role="alert" className="bg-(--pane) px-2 py-1 text-xs font-bold text-red-600">
            {translateMessage(error)}
          </p>
        )}

        <div className="aero-body relative flex">
          {panel && (
            <aside aria-label={t("reader.panel")} className="reader-panel">
              <form onSubmit={(e) => void runSearch(e)} className="flex gap-1">
                <input dir="auto" className="aero-field flex-1" type="search" aria-label={t("reader.searchPdf")} placeholder={t("reader.searchPdfPh")} value={query} onChange={(e) => setQuery(e.target.value)} />
                <AeroButton type="submit" variant="white" className={iconButton} aria-label={t("reader.search")} title={t("reader.search")} disabled={!doc}>
                  <Search size={14} aria-hidden />
                </AeroButton>
              </form>
              {search && (
                <section aria-label={t("reader.results")} className="aero-inset p-2">
                  <h3 className={heading}>
                    {t("reader.matches", { n: search.hits.length })}
                    {search.scanned < total && ` ${t("reader.scanned", { done: search.scanned, total })}`}
                  </h3>
                  <ul className="max-h-48 space-y-1 overflow-y-auto">
                    {search.hits.map((hit) => (
                      <li key={hit.page}>
                        <button type="button" className={`text-xs underline ${hit.page === page ? "font-bold" : ""}`} onClick={() => go(hit.page)}>
                          {t("reader.page", { page: hit.page })} ({hit.count})
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section aria-label={t("reader.bookmarks")} className="aero-inset p-2">
                <h3 className={heading}>
                  <Bookmark size={13} aria-hidden /> {t("reader.bookmarks")}
                </h3>
                <form onSubmit={addBookmark} className="flex gap-1">
                  <input dir="auto" className="aero-field flex-1" aria-label={t("reader.bookmarkLabel")} placeholder={t("reader.bookmarkPh", { page })} value={markLabel} onChange={(e) => setMarkLabel(e.target.value)} />
                  <AeroButton type="submit" variant="green" className={small} aria-label={t("reader.addBookmark")}>
                    +
                  </AeroButton>
                </form>
                <ul className="mt-1 space-y-1">
                  {bookmarks.map((mark, i) => (
                    <li key={i} className="flex items-center gap-1 text-xs">
                      <button type="button" className="min-w-0 flex-1 truncate text-start underline" onClick={() => go(mark.page)}>
                        {t("reader.pageShort", { page: mark.page })} · <bdi>{mark.label}</bdi>
                      </button>
                      <button type="button" className="font-bold text-red-600" aria-label={t("reader.deleteBookmark", { name: mark.label })} onClick={() => saveBookmarks(bookmarks.filter((_, k) => k !== i))}>
                        ×
                      </button>
                    </li>
                  ))}
                  {bookmarks.length === 0 && <li className="text-xs text-(--ink-soft)">{t("reader.noBookmarks")}</li>}
                </ul>
              </section>
              <section aria-label={t("reader.marks")} className="aero-inset p-2">
                <h3 className={heading}>
                  <Highlighter size={13} aria-hidden /> {t("reader.marks")}
                </h3>
                <ul className="space-y-1">
                  {listed.map((a) => (
                    <li key={a.key}>
                      <button
                        type="button"
                        aria-pressed={a.key === active}
                        className="flex w-full items-start gap-1.5 rounded px-1 py-0.5 text-start text-xs hover:bg-(--stripe) aria-pressed:bg-(--stripe)"
                        onClick={() => {
                          go(a.page);
                          setActive(a.key);
                        }}
                      >
                        {a.kind === "note" ? <StickyNote size={13} aria-hidden className="mt-0.5 shrink-0" fill={a.color} /> : <span className="mt-0.5 h-3 w-3 shrink-0 rounded-sm border border-black/30" style={{ background: a.color }} />}
                        <span dir="auto" className="line-clamp-2 min-w-0 break-words">
                          <b>{t("reader.pageShort", { page: a.page })}</b> · {a.text || t("reader.areaMark")}
                        </span>
                      </button>
                    </li>
                  ))}
                  {listed.length === 0 && <li className="text-xs text-(--ink-soft)">{t("reader.noMarks")}</li>}
                </ul>
              </section>
            </aside>
          )}
          {doc ? (
            <PdfPage
              doc={doc}
              page={page}
              zoom={zoom}
              onZoomPct={setZoomPct}
              tool={tool}
              onTool={setTool}
              marks={marks}
              active={active}
              onActive={setActive}
              color={color}
              onColor={chooseColor}
              onError={fail}
            />
          ) : (
            !error && <p className="flex-1 p-4 text-center text-sm">{t("reader.loading")}</p>
          )}
        </div>
      </section>

      <div
        role="separator"
        tabIndex={0}
        aria-orientation="vertical"
        aria-label={t("reader.resize")}
        title={t("reader.resize")}
        aria-valuenow={Math.round(split)}
        aria-valuemin={30}
        aria-valuemax={70}
        className="reader-split"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const box = layout.current!.getBoundingClientRect();
          setSplit(clamp(((e.clientX - box.left) / box.width) * 100, 30, 70));
        }}
        onPointerUp={() => saveSplit()}
        onDoubleClick={() => saveSplit(50)}
        onKeyDown={(e) => {
          const next = { ArrowLeft: split - 2, ArrowRight: split + 2, Home: 30, End: 70 }[e.key];
          if (next === undefined) return;
          e.preventDefault();
          saveSplit(clamp(next, 30, 70));
        }}
      />

      <NotePane book={book} />
    </div>
  );
}
