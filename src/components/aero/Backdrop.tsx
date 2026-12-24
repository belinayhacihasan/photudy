/** Bliss: gökyüzü + dalgalı yeşil tepeler. Saf CSS/SVG, görsel dosyası yok. */
export default function Backdrop() {
  return (
    <div aria-hidden className="aero-sky fixed inset-0">
      <svg className="absolute inset-x-0 bottom-0 h-[38vh] w-full" viewBox="0 0 1440 320" preserveAspectRatio="none">
        <defs>
          <linearGradient id="hill-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--hill-2)" }} />
            <stop offset="1" style={{ stopColor: "var(--hill-1)" }} />
          </linearGradient>
          <linearGradient id="hill-front" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" style={{ stopColor: "var(--hill-1)" }} />
            <stop offset="0.55" style={{ stopColor: "var(--hill-2)" }} />
            <stop offset="1" style={{ stopColor: "var(--hill-1)" }} />
          </linearGradient>
        </defs>
        <path fill="url(#hill-back)" d="M0 150C220 40 430 40 660 130S1150 190 1440 60V320H0Z" />
        <path fill="url(#hill-front)" d="M0 250C260 150 520 170 800 235S1230 170 1440 190V320H0Z" />
        <path fill="none" stroke="#fff" strokeOpacity="0.3" strokeWidth="3" d="M0 250C260 150 520 170 800 235S1230 170 1440 190" />
      </svg>
    </div>
  );
}
