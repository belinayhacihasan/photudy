import { translateMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { useEffect, useRef, useState, type FormEvent } from "react";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import FileField from "../aero/FileField";

export interface Meta {
  title: string;
  subject: string;
  color: string;
  file: File | null;
}

interface Props {
  heading: string;
  initial?: { title: string; subject: string | null; color?: string | null };
  withFile?: boolean;
  withColor?: boolean;
  /** Hata atarsa modal açık kalır ve mesaj gösterilir. */
  onSave: (meta: Meta) => Promise<unknown>;
  onClose: () => void;
}

/** Kitap ve defter ekle/düzenle formu. */
export default function MetaModal({ heading, initial, withFile, withColor, onSave, onClose }: Props) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [meta, setMeta] = useState<Meta>({
    title: initial?.title ?? "",
    subject: initial?.subject ?? "",
    color: initial?.color ?? "#2563eb",
    file: null,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(meta);
      onClose();
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };

  const label = "flex flex-col gap-1 text-xs font-bold";

  return (
    <dialog ref={dialog} className="aero-modal" onClose={onClose} aria-label={heading}>
      <AeroWindow title={heading}>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
          {withFile && (
            <label className={label}>
              {t("bag.pdfFile")}
              <FileField
                text={meta.file?.name ?? t("bag.choosePdf")}
                accept="application/pdf,.pdf"
                required
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setMeta((m) => ({ ...m, file, title: m.title || (file?.name.replace(/\.pdf$/i, "") ?? "") }));
                }}
              />
            </label>
          )}
          <label className={label}>
            {t("common.title")}
            <input dir="auto" className="aero-field" required value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
          </label>
          <label className={label}>
            {t("bag.courseTag")}
            <input dir="auto" className="aero-field" placeholder={t("bag.courseTagPh")} value={meta.subject} onChange={(e) => setMeta({ ...meta, subject: e.target.value })} />
          </label>
          {withColor && (
            <label className="flex items-center gap-2 text-xs font-bold">
              {t("bag.notebookColor")}
              <input type="color" value={meta.color} onChange={(e) => setMeta({ ...meta, color: e.target.value })} />
            </label>
          )}
          {error && (
            <p role="alert" className="text-xs font-bold text-red-600">
              {translateMessage(error)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <AeroButton variant="white" onClick={onClose}>
              {t("common.cancel")}
            </AeroButton>
            <AeroButton type="submit" variant="green" disabled={busy}>
              {t(busy ? "bag.saving" : "common.save")}
            </AeroButton>
          </div>
        </form>
      </AeroWindow>
    </dialog>
  );
}
