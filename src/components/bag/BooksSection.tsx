import { getLang, translate, useI18n } from "../../lib/i18n";
import { BookOpen, Library } from "lucide-react";
import { useLayoutEffect, useState } from "react";
import { ipc, type Book } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroChip from "../aero/AeroChip";
import AeroProgressBar from "../aero/AeroProgressBar";
import AeroWindow from "../aero/AeroWindow";
import DeleteButton from "../planner/DeleteButton";
import MetaModal, { type Meta } from "./MetaModal";
import { openPdf } from "./pdf";
import PdfReader from "./PdfReader";
import { fold } from "../../lib/text";

const small = "px-3! py-1! text-xs!";
/** Aynı ders hep aynı kapak rengini alır. */
const hue = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 200);

async function importBook({ title, subject, file }: Meta) {
  if (!file) throw new Error(translate(getLang(), "bag.choosePdf"));
  // Sayfa sayısı + bozuk/şifreli PDF kontrolü, dosyanın yalnız gereken parçalarıyla.
  let task: ReturnType<typeof openPdf> | undefined;
  let numPages: number;
  try {
    numPages = await new Promise<number>((resolve, reject) => {
      task = openPdf(file.size, async (begin, end) => new Uint8Array(await file.slice(begin, end).arrayBuffer()), reject);
      task.promise.then((pdf) => resolve(pdf.numPages), reject);
    });
  } finally {
    await task?.destroy();
  }
  // Tam kopya ancak worker kapandıktan sonra belleğe alınır.
  await ipc.importBookPdf(title, subject, file.name, new Uint8Array(await file.arrayBuffer()), numPages);
}

/** `onReading`: kitap açıkken okuma görünümü üst bar altındaki tüm alanı alır. */
export default function BooksSection({ onReading }: { onReading: (on: boolean) => void }) {
  const { t, lang } = useI18n();
  const [subject, setSubject] = useState<string>();
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<Book | "new" | null>(null);
  const [reading, setReading] = useState<Book | null>(null);
  const { data: books, error, run, reload } = useData(() => ipc.listBooks(), [], [] as Book[]);

  useLayoutEffect(() => {
    onReading(!!reading);
    return () => onReading(false);
  }, [!!reading]);

  if (reading)
    return (
      <PdfReader
        book={reading}
        onClose={() => {
          setReading(null);
          reload();
        }}
      />
    );

  const subjects = [...new Set(books.flatMap((b) => b.subject ?? []))].sort((a, b) => a.localeCompare(b, lang));
  const active = subject && subjects.includes(subject) ? subject : undefined;
  const shown = books.filter((b) => (!active || b.subject === active) && fold(`${b.title} ${b.subject ?? ""}`).includes(fold(query.trim())));

  return (
    <AeroWindow title={t("bag.books")} icon={<Library size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <AeroButton variant="green" onClick={() => setModal("new")}>
          {t("bag.addBook")}
        </AeroButton>
        <input dir="auto" className="aero-field ms-auto w-60" type="search" aria-label={t("bag.searchBook")} placeholder={t("bag.searchBookPh")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div role="group" aria-label={t("bag.courseFilter")} className="flex flex-wrap gap-1.5">
        {[undefined, ...subjects].map((s) => (
          <button
            key={s ?? ""}
            type="button"
            aria-pressed={active === s}
            onClick={() => setSubject(s)}
            className={`rounded-full ${active === s ? "ring-2 ring-amber-400" : "opacity-70"}`}
          >
            <AeroChip>{s ?? t("bag.allCourses")}</AeroChip>
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {error}
        </p>
      )}

      {shown.length === 0 ? (
        <p className="aero-inset p-6 text-center text-sm text-(--ink-soft)">
          {t(books.length ? "bag.noBookMatch" : "bag.emptyShelf")}
        </p>
      ) : (
        <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(200px,1fr))]">
          {shown.map((book) => (
            <li key={book.id} className="aero-inset flex flex-col gap-2 p-2">
              <button
                type="button"
                aria-label={t("bag.readNamed", { name: book.title })}
                onClick={() => setReading(book)}
                className="grid h-32 place-items-center rounded border-s-8 border-black/25 px-2 text-center text-white [text-shadow:0_1px_2px_#000]"
                style={{ background: `linear-gradient(160deg, hsl(${hue(book.subject ?? book.title)} 70% 58%), hsl(${hue(book.subject ?? book.title)} 70% 32%))` }}
              >
                <BookOpen aria-hidden />
                <span dir="auto" className="line-clamp-2 text-sm font-bold break-all">{book.title}</span>
                <span dir="auto" className="text-[11px]">{book.subject}</span>
              </button>
              <AeroProgressBar
                label={t("bag.readProgress", { name: book.title })}
                value={book.total_pages ? (book.last_page / book.total_pages) * 100 : 0}
                color="blue"
              />
              <p className="text-xs text-(--ink-soft)">
                {t("bag.pageOf", { page: book.last_page, total: book.total_pages ?? "?" })}
              </p>
              <div className="flex flex-wrap gap-1">
                <AeroButton variant="green" className={small} onClick={() => setReading(book)}>
                  {t("bag.read")}
                </AeroButton>
                <AeroButton variant="white" className={small} onClick={() => setModal(book)}>
                  {t("common.edit")}
                </AeroButton>
                <DeleteButton label={book.title} onConfirm={() => void run(() => ipc.deleteBook(book.id))} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {modal && (
        <MetaModal
          heading={t(modal === "new" ? "bag.addBookTitle" : "bag.editBookTitle")}
          initial={modal === "new" ? undefined : modal}
          withFile={modal === "new"}
          onSave={async (meta) => {
            if (modal === "new") await importBook(meta);
            else await ipc.updateBookMeta(modal.id, meta.title, meta.subject);
            reload();
          }}
          onClose={() => setModal(null)}
        />
      )}
    </AeroWindow>
  );
}
