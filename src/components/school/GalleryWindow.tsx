import { useI18n } from "../../lib/i18n";
import { Image } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ipc, type SchoolPhoto } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import Modal from "../flashcard/Modal";
import DeleteButton from "../planner/DeleteButton";

/** Baytları IPC ile okuyup geçici `blob:` adresi üretir. */
function usePhotoUrl(id: number) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let stale = false;
    let made = "";
    ipc.readSchoolPhoto(id).then(
      (bytes) => !stale && setUrl((made = URL.createObjectURL(new Blob([bytes])))),
      () => {},
    );
    return () => {
      stale = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  return url;
}

function Photo({ photo, className }: { photo: SchoolPhoto; className: string }) {
  const { t } = useI18n();
  const url = usePhotoUrl(photo.id);
  return url ? <img src={url} alt={photo.caption || t("gallery.alt")} className={className} /> : <div className={`${className} bg-(--stripe)`} />;
}

export default function GalleryWindow() {
  const { t } = useI18n();
  const { data: photos, error, run } = useData<SchoolPhoto[]>(ipc.listSchoolPhotos, [], []);
  const [openId, setOpenId] = useState<number | null>(null);
  const [caption, setCaption] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const open = photos.find((p) => p.id === openId);

  const add = (files: File[]) =>
    void run(async () => {
      for (const file of files) {
        await ipc.importSchoolPhoto(file.name, file.name.replace(/\.[^.]+$/, ""), new Uint8Array(await file.arrayBuffer()));
      }
    });

  return (
    <AeroWindow title={t("gallery.title")} icon={<Image size={15} aria-hidden />} bodyClassName="space-y-3 p-3">
      <AeroButton variant="green" onClick={() => picker.current?.click()}>{t("gallery.add")}</AeroButton>
      <input
        ref={picker}
        type="file"
        multiple
        accept=".png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          add([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {error && <p role="alert" className="rounded border border-red-400 bg-red-100 p-2 text-sm text-red-900">{error}</p>}
      {!photos.length && <p className="text-sm text-(--ink-soft)">{t("gallery.empty")}</p>}
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2">
        {photos.map((p) => (
          <li key={p.id} className="aero-inset p-1.5">
            <button
              type="button"
              className="block w-full"
              aria-label={t("gallery.enlarge", { name: p.caption || t("gallery.photo") })}
              onClick={() => {
                setOpenId(p.id);
                setCaption(p.caption);
              }}
            >
              <Photo photo={p} className="h-28 w-full rounded object-cover" />
              <span dir="auto" className="block truncate pt-1 text-xs font-bold">{p.caption || " "}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Modal title={open.caption || t("gallery.modal")} onClose={() => setOpenId(null)}>
          <Photo photo={open} className="max-h-[55vh] w-full rounded object-contain" />
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => ipc.updateSchoolPhotoCaption(open.id, caption));
            }}
          >
            <input dir="auto" aria-label={t("gallery.caption")} className="aero-field flex-1" value={caption} onChange={(e) => setCaption(e.target.value)} />
            <button type="submit" className="gel gel-blue px-3 py-1 text-xs">{t("common.save")}</button>
            <DeleteButton
              label={open.caption || t("gallery.photo")}
              onConfirm={() => {
                setOpenId(null);
                void run(() => ipc.deleteSchoolPhoto(open.id));
              }}
            />
          </form>
          <AeroButton variant="white" className="mt-2 py-1! text-xs!" onClick={() => setOpenId(null)}>{t("common.close")}</AeroButton>
        </Modal>
      )}
    </AeroWindow>
  );
}
