import { useI18n } from "../../lib/i18n";
import { Wrench } from "lucide-react";
import { useState } from "react";
import { ANECDOTES } from "../../features/photon/anecdotes";
import { MOODS, type MoodId } from "../../features/photon/moods";
import { TACTICS } from "../../features/photon/tactics";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";

export type ToolTab = "mood" | "tactics" | "stories";

const TABS = [
  ["mood", "tools.mood"],
  ["tactics", "tools.tactics"],
  ["stories", "tools.stories"],
] as const;

interface Props {
  tab: ToolTab;
  onTab: (tab: ToolTab) => void;
  current: { moodId: MoodId; reply: number; done: boolean } | null;
  onMood: (mood: MoodId) => void;
  onDone: () => void;
  className?: string;
}

export default function ToolsWindow({ tab, onTab, current, onMood, onDone, className = "" }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const { t, lang } = useI18n();
  const mood = MOODS[lang].find((m) => m.id === current?.moodId);
  const reply = mood && current && mood.replies[current.reply];
  return (
    <AeroWindow title={t("tools.title")} icon={<Wrench size={15} aria-hidden />} className={className} bodyClassName="flex flex-col gap-2 overflow-hidden p-2">
      <div role="tablist" aria-label={t("tools.label")} className="grid grid-cols-3 gap-1">
        {TABS.map(([id, label]) => (
          <AeroButton key={id} role="tab" aria-selected={tab === id} variant={tab === id ? "blue" : "white"} className="px-1! py-1! text-xs!" onClick={() => onTab(id)}>
            {t(label)}
          </AeroButton>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {tab === "mood" && (
          <>
            <p className="text-xs text-(--ink-soft)">{t("tools.how")}</p>
            <div className="flex flex-wrap gap-1.5">
              {MOODS[lang].map((m) => (
                <AeroButton key={m.id} variant={current?.moodId === m.id ? "blue" : "white"} className="px-3! py-1! text-xs!" onClick={() => onMood(m.id)}>
                  <span aria-hidden>{m.icon} </span>
                  {m.label}
                </AeroButton>
              ))}
            </div>
            {current && reply && (
              <div className="aero-inset space-y-2 p-3 text-sm">
                <p>
                  <em className="text-purple-700 dark:text-purple-300">*{reply.action}*</em> {reply.text}
                </p>
                <p className="rounded bg-(--stripe) p-2">
                  <strong>{t("tools.micro")}</strong> {reply.micro}
                </p>
                {current.done ? (
                  <p role="status" className="font-bold text-green-700 dark:text-green-300">{t("tools.done")}</p>
                ) : (
                  <AeroButton variant="green" className="w-full" onClick={onDone}>
                    {t("tools.didIt")}
                  </AeroButton>
                )}
              </div>
            )}
          </>
        )}
        {tab === "tactics" &&
          TACTICS[lang].map((tactic) => (
            <article key={tactic.id} className="aero-inset p-2 text-sm">
              <button type="button" className="w-full text-left font-bold" aria-expanded={open === tactic.id} onClick={() => setOpen(open === tactic.id ? null : tactic.id)}>
                <span aria-hidden>{tactic.icon} </span>
                {tactic.title}
              </button>
              <p className="text-xs text-(--ink-soft)">{tactic.why}</p>
              {open === tactic.id && (
                <ol className="mt-1 list-decimal space-y-0.5 pl-5">
                  {tactic.steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              )}
            </article>
          ))}
        {tab === "stories" && (
          <>
            <p className="text-xs text-(--ink-soft)">{t("tools.fiction")}</p>
            {ANECDOTES[lang].map((a) => (
              <article key={a.id} className="aero-inset space-y-1 p-2 text-sm">
                <h3 className="font-bold">
                  {a.who} · {a.title}
                </h3>
                <p>{a.fact}</p>
                <p className="italic">🐧 {a.penguin}</p>
                <p className="text-xs font-bold text-(--accent)">{t("tools.lesson", { lesson: a.lesson })}</p>
              </article>
            ))}
          </>
        )}
      </div>
    </AeroWindow>
  );
}
