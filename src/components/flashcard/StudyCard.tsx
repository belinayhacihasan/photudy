import { useI18n } from "../../lib/i18n";
import type { CardTheme } from "../../lib/ipc";

interface Props {
  theme: CardTheme;
  front: string;
  back: string;
  number: number;
  flipped: boolean;
  onFlip: () => void;
  onSpeak: (side: "front" | "back") => void;
}

/** Fiziksel kart: iki yüzlü, `rotateY(180deg)` ile çevrilir. */
export default function StudyCard({ theme, front, back, number, flipped, onFlip, onSpeak }: Props) {
  const { t } = useI18n();
  const face = (side: "front" | "back", text: string) => (
    <div className={`card-face card-${side} paper paper-${theme}`} aria-hidden={(side === "back") !== flipped} inert={(side === "back") !== flipped}>
      <span className="card-corner">{number}</span>
      <span className="card-side">{t(side === "front" ? "study.sideFront" : "study.sideBack")}</span>
      {theme === "physics-chalkboard" && <span aria-hidden className="card-formula">{side === "front" ? "E = mc²" : "∇·E = ρ/ε₀"}</span>}
      {/* Tıklama alanı tüm yüz; 🔊 onun üstünde ayrı buton. */}
      <button type="button" className="card-text" onClick={onFlip} aria-label={t("study.flip", { text })}>
        <span dir="auto">{text}</span>
      </button>
      <button type="button" className="card-speak" onClick={() => onSpeak(side)}>
        {t("common.listen")}
      </button>
    </div>
  );
  return (
    <div className="card-scene">
      <div className={`card-flip ${flipped ? "is-flipped" : ""}`}>
        {face("front", front)}
        {face("back", back)}
      </div>
    </div>
  );
}
