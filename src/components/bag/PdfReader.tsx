import { translateMessage } from "../../lib/errors";
import { getLang, translate, useI18n } from "../../lib/i18n";
import { BookOpen, Bookmark } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ipc, type Book } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import AeroProgressBar from "../aero/AeroProgressBar";
import AeroWindow from "../aero/AeroWindow";
import { openPdf } from "./pdf";

interface Mark {
  page: number;
  label: string;
}

const small = "px-3! py-1! text-xs!";
const fold = (v: string) => v.replace(/[İIı]/g, "i").toLowerCase();

function parseMarks(json: string): Mark[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((m) => Number.isInteger(m?.page)) : [];
  } catch {
    return [];
  }
}

export default function PdfReader({ book, onClose }: { book: Book; onClose: () => void }) {
  const { t } = useI18n();
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(book.last_page);
  const [pageInput, setPageInput] = useState(String(book.last_page));
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState("");
  const [marks, setMarks] = useState(() => parseMarks(book.bookmarks_json));
  const [markLabel, setMarkLabel] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState<{ hits: { page: number; count: number }[]; scanned: number } | null>(null);
  const holder = useRef<HTMLDivElement>(null);
  const searchRun = useRef(0);
  /** Henüz yazılmamış son sayfa. */
  const unsaved = useRef<number | null>(null);
  const total = doc?.numPages ?? book.total_pages ?? 1;

  const fail = (e: unknown) => setError(String(e));

  const go = (n: number) => {
    if (doc && Number.isFinite(n)) setPage(Math.min(doc.numPages, Math.max(1, Math.trunc(n))));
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
      .readBookPdf(book.id)
      .then(async (bytes) => {
        if (stale) return;
        task = openPdf(bytes);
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

  // Sayfa çizimi: her seferinde yeni canvas, eski çizim iptal edilir.
  useEffect(() => {
    if (!doc) return;
    let stale = false;
    let render: { cancel: () => void } | undefined;
    (async () => {
      const pdfPage = await doc.getPage(page);
      if (stale) return;
      const viewport = pdfPage.getViewport({ scale: (zoom / 100) * (96 / 72) });
      const ratio = window.devicePixelRatio || 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * ratio);
      canvas.height = Math.floor(viewport.height * ratio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      canvas.className = "mx-auto bg-white shadow-lg";
      canvas.setAttribute("aria-label", translate(getLang(), "reader.page", { page }));
      const task = pdfPage.render({ canvas, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      render = task;
      await task.promise;
      if (!stale) holder.current?.replaceChildren(canvas);
    })().catch((e) => !stale && fail(e));
    return () => {
      stale = true;
      render?.cancel();
    };
  }, [doc, page, zoom]);

  useEffect(() => {
    setPageInput(String(page));
    holder.current?.parentElement?.scrollTo(0, 0);
    if (!doc) return;
    unsaved.current = page;
    const timer = setTimeout(flush, 500);
    return () => clearTimeout(timer);
  }, [doc, page]);

  // Sekme/görünüm değişirken bekleyen sayfa kaybolmasın.
  useEffect(() => flush, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight") go(page + 1);
      if (e.key === "ArrowLeft") go(page - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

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

  const saveMarks = (next: Mark[]) => {
    setMarks(next);
    ipc.updateBookBookmarks(book.id, JSON.stringify(next)).catch(fail);
  };

  const addMark = (e: FormEvent) => {
    e.preventDefault();
    const mark = { page, label: markLabel.trim() || t("reader.page", { page }) };
    saveMarks([...marks, mark].sort((a, b) => a.page - b.page));
    setMarkLabel("");
  };

  return (
    <AeroWindow title={book.title} icon={<BookOpen size={15} aria-hidden />} bodyClassName="flex flex-col gap-2 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <AeroButton variant="white" className={small} onClick={onClose}>
          {t("reader.library")}
        </AeroButton>
        <AeroButton variant="blue" className={small} aria-label={t("reader.prevPage")} disabled={!doc || page <= 1} onClick={() => go(page - 1)}>
          ‹
        </AeroButton>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(Number(pageInput));
          }}
          className="flex items-center gap-1 text-sm font-bold"
        >
          <input
            className="aero-field w-16 text-center"
            inputMode="numeric"
            aria-label={t("reader.pageNumber")}
            value={pageInput}
            onChange={(e) => setPageInput(e.target.value)}
            onBlur={() => (Number(pageInput) ? go(Number(pageInput)) : setPageInput(String(page)))}
          />
          / {total}
        </form>
        <AeroButton variant="blue" className={small} aria-label={t("reader.nextPage")} disabled={!doc || page >= total} onClick={() => go(page + 1)}>
          ›
        </AeroButton>
        <AeroButton variant="white" className={small} aria-label={t("reader.zoomOut")} disabled={zoom <= 50} onClick={() => setZoom(zoom - 25)}>
          −
        </AeroButton>
        <span className="w-12 text-center text-xs font-bold">{t("planner.pct", { pct: zoom })}</span>
        <AeroButton variant="white" className={small} aria-label={t("reader.zoomIn")} disabled={zoom >= 200} onClick={() => setZoom(zoom + 25)}>
          +
        </AeroButton>
        <form onSubmit={(e) => void runSearch(e)} className="ml-auto flex gap-1">
          <input className="aero-field w-44" type="search" aria-label={t("reader.searchPdf")} placeholder={t("reader.searchPdfPh")} value={query} onChange={(e) => setQuery(e.target.value)} />
          <AeroButton type="submit" variant="white" className={small} disabled={!doc}>
            {t("reader.search")}
          </AeroButton>
        </form>
      </div>
      <AeroProgressBar label={t("reader.progress")} value={(page / total) * 100} color="blue" />
      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {translateMessage(error)}
        </p>
      )}

      <div className="grid gap-2 min-[900px]:grid-cols-[minmax(0,1fr)_230px]">
        <div className="aero-inset h-[calc(100vh-290px)] min-h-80 overflow-auto p-3">
          {!doc && !error && <p className="text-center text-sm">{t("reader.loading")}</p>}
          <div ref={holder} />
        </div>
        <div className="flex max-h-[calc(100vh-290px)] flex-col gap-2 overflow-y-auto">
          <section aria-label={t("reader.bookmarks")} className="aero-inset p-2">
            <h3 className="mb-1 flex items-center gap-1 text-xs font-bold text-(--accent)">
              <Bookmark size={13} aria-hidden /> {t("reader.bookmarks")}
            </h3>
            <form onSubmit={addMark} className="flex gap-1">
              <input className="aero-field flex-1" aria-label={t("reader.bookmarkLabel")} placeholder={t("reader.bookmarkPh", { page })} value={markLabel} onChange={(e) => setMarkLabel(e.target.value)} />
              <AeroButton type="submit" variant="green" className={small} aria-label={t("reader.addBookmark")}>
                +
              </AeroButton>
            </form>
            <ul className="mt-1 space-y-1">
              {marks.map((mark, i) => (
                <li key={i} className="flex items-center gap-1 text-xs">
                  <button type="button" className="min-w-0 flex-1 truncate text-left underline" onClick={() => go(mark.page)}>
                    {t("reader.pageShort", { page: mark.page })} · {mark.label}
                  </button>
                  <button type="button" className="font-bold text-red-600" aria-label={t("reader.deleteBookmark", { name: mark.label })} onClick={() => saveMarks(marks.filter((_, k) => k !== i))}>
                    ×
                  </button>
                </li>
              ))}
              {marks.length === 0 && <li className="text-xs text-(--ink-soft)">{t("reader.noBookmarks")}</li>}
            </ul>
          </section>
          {search && (
            <section aria-label={t("reader.results")} className="aero-inset p-2">
              <h3 className="mb-1 text-xs font-bold text-(--accent)">
                {t("reader.matches", { n: search.hits.length })}{search.scanned < total && ` ${t("reader.scanned", { done: search.scanned, total })}`}
              </h3>
              <ul className="space-y-1">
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
        </div>
      </div>
    </AeroWindow>
  );
}
