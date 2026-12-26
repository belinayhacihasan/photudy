import { useI18n } from "../../lib/i18n";
import { ArrowDown, ArrowUp, ExternalLink, Link as LinkIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ipc, type LinkCategory, type LinkInput, type SchoolLink } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import Modal from "../flashcard/Modal";
import DeleteButton from "../planner/DeleteButton";

const CATEGORIES: LinkCategory[] = ["obs", "mail", "lms", "other"];

const EMPTY: LinkInput = { label: "", url: "https://", category: "other", icon: "" };

export default function LinksWindow() {
  const { t } = useI18n();
  const { data: links, error, run } = useData<SchoolLink[]>(ipc.listSchoolLinks, [], []);
  const [filter, setFilter] = useState<LinkCategory | "all">("all");
  const [edit, setEdit] = useState<{ id: number | null; input: LinkInput } | null>(null);
  const shown = links.filter((l) => filter === "all" || l.category === filter);

  const move = (index: number, step: number) => {
    // Filtreli görünümde komşuyla yer değiştirir; tam listedeki sıra korunur.
    const ids = links.map((l) => l.id);
    const a = ids.indexOf(shown[index].id);
    const b = ids.indexOf(shown[index + step].id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    void run(() => ipc.reorderSchoolLinks(ids));
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    const ok = await run(() => (edit.id === null ? ipc.createSchoolLink(edit.input) : ipc.updateSchoolLink(edit.id, edit.input)));
    if (ok) setEdit(null);
  };

  const field = (patch: Partial<LinkInput>) => edit && setEdit({ ...edit, input: { ...edit.input, ...patch } });

  return (
    <AeroWindow title={t("links.title")} icon={<LinkIcon size={15} aria-hidden />} bodyClassName="space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {(["all", ...CATEGORIES] as const).map((id) => (
          <AeroButton key={id} variant={filter === id ? "blue" : "white"} aria-pressed={filter === id} className="px-3! py-1! text-xs!" onClick={() => setFilter(id)}>
            {id === "all" ? t("common.all") : t(`links.${id}`)}
          </AeroButton>
        ))}
        <AeroButton variant="green" className="ms-auto py-1! text-xs!" onClick={() => setEdit({ id: null, input: EMPTY })}>
          {t("links.add")}
        </AeroButton>
      </div>
      <p className="text-xs text-(--ink-soft)">{t("links.external")}</p>
      {error && <p role="alert" className="rounded border border-red-400 bg-red-100 p-2 text-sm text-red-900">{error}</p>}
      {!shown.length && <p className="text-sm text-(--ink-soft)">{t("links.empty")}</p>}
      <ul className="space-y-1.5">
        {shown.map((link, i) => (
          <li key={link.id} className="aero-inset flex items-center gap-2 p-2">
            <span aria-hidden className="text-xl">{link.icon ?? "🔗"}</span>
            <button type="button" className="min-w-0 flex-1 text-start" title={t("links.open")} onClick={() => void run(() => ipc.openExternalUrl(link.url))}>
              <span className="flex items-center gap-1 text-sm font-bold text-(--accent)">
                <bdi>{link.label}</bdi> <ExternalLink size={12} aria-hidden />
              </span>
              <span dir="ltr" className="block truncate text-xs text-(--ink-soft) rtl:text-right">{link.url}</span>
            </button>
            <button type="button" aria-label={t("common.moveUp", { name: link.label })} disabled={i === 0} className="disabled:opacity-30" onClick={() => move(i, -1)}>
              <ArrowUp size={15} aria-hidden />
            </button>
            <button type="button" aria-label={t("common.moveDown", { name: link.label })} disabled={i === shown.length - 1} className="disabled:opacity-30" onClick={() => move(i, 1)}>
              <ArrowDown size={15} aria-hidden />
            </button>
            <AeroButton variant="white" className="px-3! py-1! text-xs!" onClick={() => setEdit({ id: link.id, input: { label: link.label, url: link.url, category: link.category, icon: link.icon ?? "" } })}>
              {t("common.edit")}
            </AeroButton>
            <DeleteButton label={link.label} onConfirm={() => void run(() => ipc.deleteSchoolLink(link.id))} />
          </li>
        ))}
      </ul>
      {edit && (
        <Modal title={t(edit.id === null ? "links.newTitle" : "links.editTitle")} onClose={() => setEdit(null)}>
          <form onSubmit={(e) => void save(e)} className="space-y-2">
            <label className="block text-sm font-bold">
              {t("links.name")}
              <input required dir="auto" className="aero-field mt-1 w-full" value={edit.input.label} onChange={(e) => field({ label: e.target.value })} />
            </label>
            <label className="block text-sm font-bold">
              {t("links.url")}
              <input required dir="ltr" className="aero-field mt-1 w-full" value={edit.input.url} onChange={(e) => field({ url: e.target.value })} />
            </label>
            <div className="flex gap-2">
              <label className="block flex-1 text-sm font-bold">
                {t("links.category")}
                <select className="aero-field mt-1 w-full" value={edit.input.category} onChange={(e) => field({ category: e.target.value as LinkCategory })}>
                  {CATEGORIES.map((id) => (
                    <option key={id} value={id}>{t(`links.${id}`)}</option>
                  ))}
                </select>
              </label>
              <label className="block w-24 text-sm font-bold">
                {t("links.icon")}
                <input className="aero-field mt-1 w-full" maxLength={4} value={edit.input.icon} onChange={(e) => field({ icon: e.target.value })} />
              </label>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button type="submit" className="gel gel-green px-5 py-2 text-sm">{t("common.save")}</button>
          </form>
        </Modal>
      )}
    </AeroWindow>
  );
}
