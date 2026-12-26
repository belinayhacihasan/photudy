import { useI18n } from "../../lib/i18n";
import { Notebook as NotebookIcon } from "lucide-react";
import { useState } from "react";
import { ipc, type Notebook, type NotebookPage } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import DeleteButton from "../planner/DeleteButton";
import MetaModal from "./MetaModal";
import NoteEditor from "./NoteEditor";

const small = "px-3! py-1! text-xs!";

export default function NotebooksSection() {
  const { t } = useI18n();
  const [notebookId, setNotebookId] = useState<number>();
  const [pageId, setPageId] = useState<number>();
  const [modal, setModal] = useState<Notebook | "new" | null>(null);
  const books = useData(() => ipc.listNotebooks(), [], [] as Notebook[]);
  const notebook = books.data.find((n) => n.id === notebookId) ?? books.data[0];
  const pages = useData(
    () => (notebook ? ipc.listNotebookPages(notebook.id) : Promise.resolve([] as NotebookPage[])),
    [notebook?.id],
    [] as NotebookPage[],
  );
  // Defter değişirken önceki defterin sayfaları görünmesin.
  const own = pages.data.filter((p) => p.notebook_id === notebook?.id);
  const page = own.find((p) => p.id === pageId) ?? own[0];
  const error = books.error || pages.error;

  const addPage = async () => {
    if (!notebook) return;
    await pages.run(async () => setPageId((await ipc.createNotebookPage(notebook.id, t("reader.page", { page: own.length + 1 }))).id));
    books.reload();
  };

  const removePage = async (id: number) => {
    await pages.run(() => ipc.deleteNotebookPage(id));
    books.reload();
  };

  return (
    <div className="grid items-start gap-4 min-[860px]:grid-cols-[260px_minmax(0,1fr)]">
      <AeroWindow title={t("notes.notebooks")} icon={<NotebookIcon size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-3">
        <AeroButton variant="green" onClick={() => setModal("new")}>
          {t("notes.newNotebook")}
        </AeroButton>
        {error && (
          <p role="alert" className="text-xs font-bold text-red-600">
            {error}
          </p>
        )}
        <ul className="space-y-1">
          {books.data.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                aria-pressed={n.id === notebook?.id}
                onClick={() => setNotebookId(n.id)}
                className={`aero-inset w-full border-s-8! px-2 py-1 text-start ${n.id === notebook?.id ? "ring-2 ring-sky-500" : ""}`}
                style={{ borderInlineStartColor: n.color ?? undefined }}
              >
                <span dir="auto" className="block text-sm font-bold break-words">{n.title}</span>
                <span className="block text-xs text-(--ink-soft)">{[n.subject, t("notes.pageCount", { n: n.page_count })].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>

        {notebook && (
          <section aria-label={t("notes.pages")} className="space-y-2 border-t border-(--line) pt-2">
            <div className="flex flex-wrap gap-1">
              <AeroButton variant="white" className={small} onClick={() => setModal(notebook)}>
                {t("notes.editNotebook")}
              </AeroButton>
              <DeleteButton label={t("notes.notebookNamed", { name: notebook.title })} onConfirm={() => void books.run(() => ipc.deleteNotebook(notebook.id))} />
            </div>
            <AeroButton variant="blue" className={small} onClick={() => void addPage()}>
              {t("notes.newPage")}
            </AeroButton>
            <ul className="space-y-1">
              {own.map((p) => (
                <li key={p.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    dir="auto"
                    aria-pressed={p.id === page?.id}
                    onClick={() => setPageId(p.id)}
                    className={`aero-inset min-w-0 flex-1 truncate px-2 py-1 text-start text-sm ${p.id === page?.id ? "font-bold ring-2 ring-sky-500" : ""}`}
                  >
                    {p.title}
                  </button>
                  <DeleteButton label={p.title} onConfirm={() => void removePage(p.id)} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </AeroWindow>

      {page ? (
        <NoteEditor key={page.id} page={page} onSaved={pages.reload} />
      ) : (
        <AeroWindow title={t("notes.editor")} bodyClassName="p-6 text-center text-sm">
          {t(notebook ? "notes.noPage" : "notes.noNotebook")}
        </AeroWindow>
      )}

      {modal && (
        <MetaModal
          heading={t(modal === "new" ? "notes.newTitle" : "notes.editTitle")}
          initial={modal === "new" ? undefined : modal}
          withColor
          onSave={async ({ title, subject, color }) => {
            if (modal === "new") setNotebookId((await ipc.createNotebook(title, subject, color)).id);
            else await ipc.updateNotebook(modal.id, title, subject, color);
            books.reload();
          }}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
