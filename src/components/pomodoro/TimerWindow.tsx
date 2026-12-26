import { useI18n } from "../../lib/i18n";
import { Timer } from "lucide-react";
import AeroButton from "../aero/AeroButton";
import AeroProgressBar from "../aero/AeroProgressBar";
import AeroWindow from "../aero/AeroWindow";
import FocusBox from "./FocusBox";
import { finish, MODES, pause, reset, saveSettings, setLabel, setMode, start, useTimer } from "./timer";

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function TimerWindow() {
  const { t: tx } = useI18n();
  const t = useTimer();
  const running = t.endAt !== null;
  return (
    <AeroWindow title={tx("pomo.timer")} icon={<Timer size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap justify-center gap-2">
        {MODES.map((m) => (
          <AeroButton
            key={m}
            variant={t.mode === m ? "green" : "white"}
            aria-pressed={t.mode === m}
            disabled={t.startedAt !== null && t.mode !== m}
            className="disabled:opacity-50"
            onClick={() => setMode(m)}
          >
            {tx(`pomo.${m}`)}
          </AeroButton>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-xs font-bold">
        {tx("pomo.label")}
        <input dir="auto" className="aero-field" placeholder={tx("pomo.labelPh")} maxLength={120} value={t.label} onChange={(e) => setLabel(e.target.value)} />
      </label>

      <div className="gel gel-navy rounded-2xl! py-4 text-center">
        <time role="timer" dir="ltr" className="block font-mono text-7xl font-bold tabular-nums [text-shadow:0_0_18px_rgb(120_220_255/0.9)]">
          {clock(t.remaining)}
        </time>
      </div>
      <AeroProgressBar label={tx("pomo.progress")} value={((t.total - t.remaining) / t.total) * 100} color={t.mode === "work" ? "green" : "blue"} />

      <div className="flex flex-wrap justify-center gap-2">
        <AeroButton variant="green" onClick={() => (running ? pause() : void start())}>
          {tx(running ? "pomo.pause" : t.startedAt ? "pomo.resume" : t.settings.focus && t.mode === "work" ? "pomo.startFocus" : "pomo.start")}
        </AeroButton>
        <AeroButton variant="white" onClick={reset}>
          {tx("pomo.reset")}
        </AeroButton>
        <AeroButton disabled={!t.startedAt} className="disabled:opacity-50" onClick={() => void finish(false)}>
          {tx("pomo.finishEarly")}
        </AeroButton>
      </div>
      {t.message && (
        <p role="status" className="text-center text-sm font-bold">
          {tx(t.message)}
        </p>
      )}

      <fieldset className="aero-inset flex flex-wrap items-center justify-center gap-3 p-2 text-xs font-bold">
        <legend className="px-1">{tx("pomo.durations")}</legend>
        {MODES.map((m) => (
          <label key={m} className="flex items-center gap-1">
            {tx(`pomo.${m}`)}
            {/* key: kaydedilen değer değişince alan tazelenir; yazarken kırpılmaz. */}
            <input
              key={t.settings[m]}
              type="number"
              min={1}
              max={180}
              className="aero-field w-16"
              defaultValue={t.settings[m]}
              onBlur={(e) => saveSettings({ [m]: Number(e.target.value) })}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </label>
        ))}
      </fieldset>

      <FocusBox />
    </AeroWindow>
  );
}
