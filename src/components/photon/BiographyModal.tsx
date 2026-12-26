import { useI18n } from "../../lib/i18n";
import { useEffect, useRef, type ReactNode } from "react";
import { biography, NAME } from "../../features/photon/content";
import { DrPhotonChibi } from "../../features/photon/DrPhotonAvatar";
import AeroButton from "../aero/AeroButton";
import AeroChip from "../aero/AeroChip";
import AeroWindow from "../aero/AeroWindow";

const Heading = ({ children }: { children: ReactNode }) => <h3 className="mt-5 mb-2 text-sm font-bold text-(--accent)">{children}</h3>;

export default function BiographyModal({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n();
  const bio = biography(lang);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el || el.open) return;
    // showModal alttaki Kapat'a odaklanıp oraya kaydırır: odak gövdede olsun (ok tuşları da kaydırır).
    // React `autoFocus` özniteliği yazmadığı için elle.
    const body = el.querySelector<HTMLElement>(".aero-body")!;
    body.tabIndex = 0;
    body.setAttribute("autofocus", "");
    el.showModal(); // Escape'i tarayıcı halleder.
  }, []);

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={t("bio.modal")}
      className="aero-modal"
      style={{ width: "min(640px, 94vw)" }}
      onClose={onClose}
      onClick={(e) => {
        // Arka plan tıklaması dialog'un kendisine düşer; başlıktaki × de kapatsın.
        const target = e.target as HTMLElement;
        if (target === e.currentTarget || target.closest(".aero-ctl-close")) e.currentTarget.close();
      }}
    >
      <AeroWindow title={t("photon.who")} bodyClassName="max-h-[78vh] overflow-y-auto p-4 text-sm">
        <div className="flex items-center gap-3">
          <DrPhotonChibi className="h-24 w-24 shrink-0" />
          <div className="min-w-0">
            <p lang="en" className="font-serif text-xl leading-tight font-bold italic">{NAME}</p>
            <p className="text-(--ink-soft)">{bio.title}</p>
            <div className="mt-2 flex flex-wrap gap-1">
              {bio.badges.map((b) => (
                <AeroChip key={b}>{b}</AeroChip>
              ))}
            </div>
          </div>
        </div>

        <Heading>{t("bio.education")}</Heading>
        <ol className="ms-1 border-s-2 border-(--line)">
          {bio.timeline.map((step) => (
            <li key={step.stage} className="relative pb-3 ps-4 last:pb-0">
              <span aria-hidden className="absolute top-1 -start-[7px] h-3 w-3 rounded-full border-2 border-white bg-sky-500" />
              <p className="font-bold">{step.stage}</p>
              <p>{step.place}</p>
              <p className="text-(--ink-soft)">{step.story}</p>
            </li>
          ))}
        </ol>

        <Heading>{t("bio.friends")}</Heading>
        <div className="grid gap-2 sm:grid-cols-2">
          {bio.friends.map((f) => (
            <article key={f.who} className="aero-inset p-3">
              <h4 className="font-bold">{f.who}</h4>
              <p>{f.story}</p>
              <p className="mt-2 text-(--ink-soft)">
                {f.quoteIntro} <em><q>{f.quote}</q></em>
              </p>
            </article>
          ))}
        </div>

        <Heading>{t("bio.shelf")}</Heading>
        {bio.shelf.map((s) => (
          <div key={s.side} className="mb-1 flex flex-wrap items-center gap-1">
            <span className="font-bold">{s.side}:</span>
            {s.books.map((b) => (
              <AeroChip key={b}>{b}</AeroChip>
            ))}
          </div>
        ))}

        <Heading>{t("bio.interests")}</Heading>
        <div className="flex flex-wrap gap-1">
          {bio.interests.map((i) => (
            <AeroChip key={i}>{i}</AeroChip>
          ))}
        </div>

        <Heading>{t("bio.motto")}</Heading>
        <blockquote className="aero-inset border-s-4! border-s-(--accent)! p-3 font-serif text-base font-bold italic"><q>{bio.motto}</q></blockquote>
        <p className="mt-3 text-xs text-(--ink-soft)">{bio.note}</p>

        <div className="mt-3 flex justify-end">
          <AeroButton variant="white" onClick={() => dialog.current?.close()}>
            {t("common.close")}
          </AeroButton>
        </div>
      </AeroWindow>
    </dialog>
  );
}
