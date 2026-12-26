import { useI18n } from "../../lib/i18n";
import { BookPlus, FilePlus, NotebookPen } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ipc, type Book, type Notebook, type NotebookPage } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import MetaModal from "./MetaModal";
import NoteEditor from "./NoteEditor";

const iconButton = "shrink-0 px-2! py-1! text-xs!";
const field = "aero-field min-w-0 flex-1 px-1! py-0.5! font-bold";

/** Okuma görünümünün sağ yarısı: kitap kapanmadan defter/sayfa seçilir; son sayfa kitap başına hatırlanır. */
export default function NotePane({ book }: { book: Book }) {
  const { t, dir } = useI18n();
  const [notebookId, setNotebookId] = useState<number | null>(null);
  const [pageId, setPageId] = useState(book.notebook_page_id ?? null);
  const [resolving, setResolving] = useState(pageId !== null);
  const [creating, setCreating] = useState(false);
  const remembered = useRef(pageId);
  const books = useData(() => ipc.listNotebooks(), [], [] as Notebook[]);
  const pages = useData(
    () => (notebookId === null ? Promise.resolve([] as NotebookPage[]) : ipc.listNotebookPages(notebookId)),
    [notebookId],
    [] as NotebookPage[],
  );
  // Defter değişirken önceki defterin sayfaları görünmesin.
  const own = pages.data.filter((p) => p.notebook_id === notebookId);
  const page = own.find((p) => p.id === pageId) ?? own[0];
  const error = books.error || pages.error;

  // Kitap yalnız sayfa id'sini tutar: sayfanın defterini bul.
  useEffect(() => {
    if (pageId === null) return;
    let stale = false;
    void books
      .run(async () => {
        for (const n of await ipc.listNotebooks()) {
          if (!(await ipc.listNotebookPages(n.id)).some((p) => p.id === pageId)) continue;
          if (!stale) setNotebookId(n.id);
          break;
        }
      })
      .then(() => !stale && setResolving(false));
    return () => {
      stale = true;
    };
  }, []);

  const remember = (id: number | null) => {
    if (remembered.current === id) return;
    remembered.current = id;
    void books.run(() => ipc.setBookNotebookPage(book.id, id));
  };

  useEffect(() => {
    if (page) remember(page.id);
  }, [page?.id]);

  const choose = (id: number | null) => {
    setPageId(null);
    setNotebookId(id);
    if (id === null) remember(null);
  };

  const addPage = () =>
    pages.run(async () => {
      if (notebookId !== null) setPageId((await ipc.createNotebookPage(notebookId, t("reader.page", { page: own.length + 1 }))).id);
    });

  return (
    <section aria-label={t("notes.editor")} dir={dir} className="aero-window">
      <header className="aero-title reader-title">
        <NotebookPen size={15} aria-hidden className="shrink-0" />
        <select className={field} aria-label={t("notes.choose")} value={notebookId ?? ""} onChange={(e) => choose(Number(e.target.value) || null)}>
          <option value="">{t("notes.choose")}</option>
          {books.data.map((n) => (
            <option key={n.id} value={n.id}>
              {n.title}
            </option>
          ))}
        </select>
        {notebookId !== null && (
          <>
            <select className={field} aria-label={t("notes.choosePage")} value={page?.id ?? ""} disabled={!page} onChange={(e) => setPageId(Number(e.target.value))}>
              {own.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
            <AeroButton variant="blue" className={iconButton} aria-label={t("notes.newPage")} title={t("notes.newPage")} onClick={() => void addPage()}>
              <FilePlus size={15} aria-hidden />
            </AeroButton>
          </>
        )}
        <AeroButton variant="green" className={iconButton} aria-label={t("notes.newNotebook")} title={t("notes.newNotebook")} onClick={() => setCreating(true)}>
          <BookPlus size={15} aria-hidden />
        </AeroButton>
      </header>
      <div className="aero-body flex flex-col gap-1.5 p-1.5">
        {error && (
          <p role="alert" className="text-xs font-bold text-red-600">
            {error}
          </p>
        )}
        {page ? (
          <NoteEditor key={page.id} page={page} compact onSaved={pages.reload} />
        ) : notebookId !== null ? (
          <p className="m-auto p-4 text-center text-sm">{t("notes.noPage")}</p>
        ) : (
          !resolving && (
            <div className="m-auto flex max-w-sm flex-col items-stretch gap-2 overflow-y-auto p-4 text-center">
              <p className="text-sm">{t("notes.openBeside")}</p>
              {books.data.map((n) => (
                <button key={n.id} type="button" className="aero-inset shrink-0 border-s-8! px-2 py-1.5 text-start text-sm font-bold" style={{ borderInlineStartColor: n.color ?? undefined }} onClick={() => choose(n.id)}>
                  <span dir="auto" className="block truncate">
                    {n.title}
                  </span>
                </button>
              ))}
              <AeroButton variant="green" className="self-center" onClick={() => setCreating(true)}>
                {t("notes.newNotebook")}
              </AeroButton>
            </div>
          )
        )}
      </div>

      {creating && (
        <MetaModal
          heading={t("notes.newTitle")}
          withColor
          onSave={async ({ title, subject, color }) => {
            const { id } = await ipc.createNotebook(title, subject, color);
            // İlk sayfa hazır gelsin: hemen yazılabilsin.
            const first = await ipc.createNotebookPage(id, t("reader.page", { page: 1 }));
            setNotebookId(id);
            setPageId(first.id);
            books.reload();
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </section>
  );
}
