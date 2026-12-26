import { translateMessage } from "../../lib/errors";
import { getTag, useI18n } from "../../lib/i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { AUTO_TTS_KEY, ipc, type Deck, type Rating, type StudyCard as Item } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import AeroProgressBar from "../aero/AeroProgressBar";
import AeroWindow from "../aero/AeroWindow";
import { formatInterval } from "./meta";
import { speak, stopSpeaking } from "./speak";
import StudyCard from "./StudyCard";

/** Anki "learn ahead": bu süreden kısa aralıklı kart aynı oturumda geri gelir. */
const LEARN_AHEAD_SECS = 20 * 60;
const BUTTONS = [
  [1, "study.again", "#d4503c"],
  [2, "study.hard", "#d98a0c"],
  [3, "study.good", "#38991a"],
  [4, "study.easy", "#1d7fd0"],
] as const;
const ZERO = { reviewed: 0, again: 0, goodEasy: 0 };

interface Props {
  deck: Deck;
  free: boolean;
  onBack: () => void;
  onFree: () => void;
}

export default function StudySession({ deck, free, onBack, onFree }: Props) {
  const { t } = useI18n();
  const [queue, setQueue] = useState<Item[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [stats, setStats] = useState(ZERO);
  const [auto, setAuto] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const shownAt = useRef(Date.now());
  const busy = useRef(false);
  const completed = useRef(false);

  useEffect(() => {
    ipc.getSettings().then((all) => setAuto(all[AUTO_TTS_KEY] === "1"), console.error);
  }, []);

  useEffect(() => {
    let stale = false;
    ipc.getStudyQueue(deck.id, free).then(
      (q) => !stale && setQueue(q),
      (e) => !stale && setError(String(e)),
    );
    return () => {
      stale = true;
      stopSpeaking();
    };
  }, [deck.id, free]);

  const item = queue?.[index];
  const done = !!queue && !item;

  const say = useCallback(
    (side: "front" | "back") => {
      if (!item) return;
      const { card } = item;
      // Arka yüz genellikle çeviri: dili belirtilmemişse deck dili (ön yüzün) değil arayüz dili.
      const lang = side === "front" ? (card.front_lang ?? deck.language_code) : (card.back_lang ?? getTag());
      void speak(card[side], lang).then(setNote);
    },
    [item, deck.language_code],
  );

  useEffect(() => {
    shownAt.current = Date.now();
  }, [index, queue]);

  useEffect(() => {
    if (auto && item) say(flipped ? "back" : "front");
  }, [item, flipped, auto]);

  // Oturum özeti bir kez kaydedilir: bitişte ya da yarıda çıkarken.
  const finish = useRef(() => {});
  finish.current = () => {
    if (completed.current || !stats.reviewed) return;
    completed.current = true;
    ipc.completeFlashcardSession(deck.id, stats.reviewed, stats.again, stats.goodEasy).catch((e) => setError(String(e)));
  };
  useEffect(() => {
    if (done) finish.current();
  }, [done]);

  const rate = useCallback(
    async (rating: Rating) => {
      if (!item || !flipped || busy.current) return;
      busy.current = true;
      try {
        const next = await ipc.submitCardReview(item.card.id, rating, Date.now() - shownAt.current, free);
        const again = free ? rating === 1 : item.previews[rating - 1].interval_secs <= LEARN_AHEAD_SECS;
        if (again) setQueue((q) => q && [...q, next]);
        setStats((s) => ({
          reviewed: s.reviewed + 1,
          again: s.again + (rating === 1 ? 1 : 0),
          goodEasy: s.goodEasy + (rating >= 3 ? 1 : 0),
        }));
        setError("");
        setFlipped(false);
        setIndex((i) => i + 1);
      } catch (e) {
        setError(String(e));
      } finally {
        busy.current = false;
      }
    },
    [item, flipped, free],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !item) return;
      if (e.code === "Space") {
        e.preventDefault(); // odaktaki butonun "tıklaması" da tetiklenmesin
        setFlipped((f) => !f);
      } else if (e.key === "r" || e.key === "R") say(flipped ? "back" : "front");
      else if ("1234".includes(e.key)) void rate(Number(e.key) as Rating);
    };
    // Space, buton tıklamasını keyup'ta üretir.
    const onKeyUp = (e: KeyboardEvent) => e.code === "Space" && item && e.preventDefault();
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [item, flipped, rate, say]);

  const total = queue?.length ?? 0;
  const leave = () => {
    finish.current();
    onBack();
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="aero-window">
        <div className="aero-body flex flex-wrap items-center gap-3 p-2">
          <AeroButton variant="white" className="px-3! py-1! text-xs!" onClick={leave}>
            {t("study.back")}
          </AeroButton>
          <div className="min-w-32 flex-1">
            <AeroProgressBar value={total ? (index / total) * 100 : 0} label={t("study.progress")} />
          </div>
          <span className="text-xs font-bold">
            <bdi dir="ltr">
              {Math.min(index, total)} / {total}
            </bdi>
            {free && ` · ${t("study.freeTag")}`}
          </span>
          <label className="flex items-center gap-1 text-xs font-bold">
            <input
              type="checkbox"
              role="switch"
              checked={auto}
              onChange={(e) => {
                setAuto(e.target.checked);
                if (!e.target.checked) stopSpeaking();
                ipc.setSetting(AUTO_TTS_KEY, e.target.checked ? "1" : "0").catch(console.error);
              }}
            />
            {t("study.autoAudio")}
          </label>
        </div>
      </div>

      {item && (
        <>
          <StudyCard
            key={index}
            theme={deck.card_theme ?? "classic-cream"}
            front={item.card.front}
            back={item.card.back}
            number={index + 1}
            flipped={flipped}
            onFlip={() => setFlipped((f) => !f)}
            onSpeak={say}
          />
          {flipped ? (
            <div className="grid grid-cols-4 gap-2">
              {BUTTONS.map(([rating, name, color]) => (
                <div key={rating} className="flex flex-col items-center gap-1">
                  <button type="button" className="gel gel-rate w-full py-2 text-sm" style={{ background: color }} onClick={() => void rate(rating)}>
                    {t(name)} ({rating})
                  </button>
                  <span className="rounded-full bg-(--pane) px-2 text-xs font-bold">{free ? t("study.practice") : formatInterval(item.previews[rating - 1].interval_secs)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex justify-center">
              <AeroButton variant="blue" onClick={() => setFlipped(true)}>
                {t("study.show")}
              </AeroButton>
            </div>
          )}
        </>
      )}

      {done && (
        <AeroWindow title={t("study.finishedTitle")} bodyClassName="flex flex-col items-center gap-3 p-6 text-center">
          <p className="aero-hero text-3xl">{t(stats.reviewed ? "study.great" : "study.nothing")}</p>
          <p className="text-sm font-bold">
            {t("study.summary", { reviewed: stats.reviewed, again: stats.again, good: stats.goodEasy })}
          </p>
          {deck.total_cards > 0 && (
            <AeroButton variant="green" onClick={onFree}>
              {t("study.continueFree")}
            </AeroButton>
          )}
          <AeroButton variant="white" onClick={leave}>
            {t("study.backToDeck")}
          </AeroButton>
        </AeroWindow>
      )}

      {(error || note) && (
        <p role="status" className="aero-inset p-2 text-center text-xs font-bold">
          {translateMessage(error) || note}
        </p>
      )}
    </div>
  );
}
