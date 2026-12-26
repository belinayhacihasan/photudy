import { useI18n } from "../lib/i18n";
import { Layers } from "lucide-react";
import { useState } from "react";
import AeroButton from "../components/aero/AeroButton";
import AeroChip from "../components/aero/AeroChip";
import AeroWindow from "../components/aero/AeroWindow";
import CardsView from "../components/flashcard/CardsView";
import DeckModal from "../components/flashcard/DeckModal";
import { langBadge } from "../components/flashcard/meta";
import StudySession from "../components/flashcard/StudySession";
import TtsModal from "../components/flashcard/TtsModal";
import DeleteButton from "../components/planner/DeleteButton";
import { ipc, type Deck } from "../lib/ipc";
import { useData } from "../lib/useData";

type Route = { view: "decks" } | { view: "cards"; deck: Deck } | { view: "study"; deck: Deck; free: boolean; round: number };

const small = "px-3! py-1! text-xs!";

export default function FlashcardView() {
  const { t } = useI18n();
  const [route, setRoute] = useState<Route>({ view: "decks" });
  const [modal, setModal] = useState<Deck | "new" | "tts" | null>(null);
  const { data: decks, error, run, reload } = useData(() => ipc.listDecks(), [], [] as Deck[]);

  const back = () => {
    reload();
    setRoute({ view: "decks" });
  };

  if (route.view === "cards") return <CardsView deck={route.deck} onBack={back} />;
  if (route.view === "study")
    return (
      <StudySession
        key={route.round}
        deck={route.deck}
        free={route.free}
        onBack={back}
        onFree={() => setRoute({ ...route, free: true, round: route.round + 1 })}
      />
    );

  const study = (deck: Deck, free: boolean) => setRoute({ view: "study", deck, free, round: 0 });

  return (
    <div className="mx-auto max-w-6xl">
      <AeroWindow title={t("nav.flashcard")} icon={<Layers size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <AeroButton variant="green" onClick={() => setModal("new")}>
            {t("cards.newDeck")}
          </AeroButton>
          <AeroButton variant="white" onClick={() => setModal("tts")}>
            {t("cards.ttsSettings")}
          </AeroButton>
          <span className="ms-auto">
            <AeroChip>{t("cards.unlimited")}</AeroChip>
          </span>
        </div>
        {error && (
          <p role="alert" className="text-xs font-bold text-red-600">
            {error}
          </p>
        )}
        {!decks.length && <p className="p-6 text-center text-sm">{t("cards.noDecks")}</p>}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {decks.map((d) => (
            <li key={d.id} className="aero-inset flex flex-col gap-2 p-3">
              <div aria-hidden className={`paper paper-${d.card_theme ?? "classic-cream"} flex h-20 items-center justify-center text-sm font-bold`}>
                {t(`theme.${d.card_theme ?? "classic-cream"}`)}
              </div>
              <div className="flex items-start gap-2">
                <h3 dir="auto" className="min-w-0 flex-1 text-base font-bold break-words">{d.name}</h3>
                <AeroChip>
                  <span className="normal-case">{langBadge(d.language_code)}</span>
                </AeroChip>
              </div>
              {d.description && <p dir="auto" className="text-xs text-(--ink-soft) break-words">{d.description}</p>}
              <p className="text-xs font-bold">
                {t("cards.counts", { due: d.due_cards, fresh: d.new_cards, total: d.total_cards })}
              </p>
              <div className="mt-auto flex flex-wrap gap-1.5">
                <AeroButton variant="green" className={small} onClick={() => study(d, false)}>
                  {t("cards.study")}
                </AeroButton>
                <AeroButton className={small} disabled={!d.total_cards} onClick={() => study(d, true)}>
                  {t("cards.free")}
                </AeroButton>
                <AeroButton variant="white" className={small} onClick={() => setRoute({ view: "cards", deck: d })}>
                  {t("cards.cards")}
                </AeroButton>
                <AeroButton variant="white" className={small} onClick={() => setModal(d)}>
                  {t("common.edit")}
                </AeroButton>
                <DeleteButton label={d.name} onConfirm={() => void run(() => ipc.deleteDeck(d.id))} />
              </div>
            </li>
          ))}
        </ul>
      </AeroWindow>
      {modal === "tts" ? (
        <TtsModal onClose={() => setModal(null)} />
      ) : (
        modal && (
          <DeckModal
            deck={modal === "new" ? undefined : modal}
            onSave={async (input) => {
              await (modal === "new" ? ipc.createDeck(input) : ipc.updateDeck(modal.id, input));
              reload();
            }}
            onClose={() => setModal(null)}
          />
        )
      )}
    </div>
  );
}
