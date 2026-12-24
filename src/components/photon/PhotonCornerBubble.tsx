import { useI18n } from "../../lib/i18n";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { DrPhotonChibi } from "../../features/photon/DrPhotonAvatar";
import { headline } from "../../features/photon/engine";
import { ipc, type PhotonContext } from "../../lib/ipc";

export default function PhotonCornerBubble({ section, onOpen, onHide }: { section: string; onOpen: () => void; onHide: () => void }) {
  const { t, lang } = useI18n();
  const [context, setContext] = useState<PhotonContext | null>(null);

  useEffect(() => {
    let stale = false;
    const load = () =>
      ipc.getPhotonContext().then(
        (c) => !stale && setContext(c),
        () => {},
      );
    void load();
    const timer = setInterval(load, 60_000);
    return () => {
      stale = true;
      clearInterval(timer);
    };
  }, [section]);

  if (!context) return null;
  const text = headline(context, lang);
  return (
    <aside aria-label={t("bubble.label")} className="fixed right-4 bottom-3 z-20 flex items-end gap-1">
      <div className="aero-window max-w-60 px-3! py-2!">
        <div className="flex items-start gap-2">
          <button type="button" className="text-left text-xs font-bold" onClick={onOpen}>
            {text}
            <span className="mt-1 block text-(--accent) underline">{t("bubble.go")}</span>
          </button>
          <button type="button" aria-label={t("bubble.hide")} title={t("bubble.hideTitle")} onClick={onHide}>
            <X size={14} aria-hidden />
          </button>
        </div>
      </div>
      <button type="button" aria-label={t("bubble.go")} onClick={onOpen}>
        <DrPhotonChibi className="h-16 w-16" />
      </button>
    </aside>
  );
}
