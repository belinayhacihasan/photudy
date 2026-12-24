import { translate, useI18n, type Key } from "../lib/i18n";
import { translateMessage } from "../lib/errors";
import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import AeroButton from "../components/aero/AeroButton";
import AeroProgressBar from "../components/aero/AeroProgressBar";
import AeroWindow from "../components/aero/AeroWindow";
import BiographyModal from "../components/photon/BiographyModal";
import ToolsWindow, { type ToolTab } from "../components/photon/ToolsWindow";
import { ANECDOTES } from "../features/photon/anecdotes";
import { DrPhotonChibi, DrPhotonPortrait } from "../features/photon/DrPhotonAvatar";
import { greeting, pickIndex, report, type Turn } from "../features/photon/engine";
import { MOODS, type MoodId } from "../features/photon/moods";
import { TACTICS } from "../features/photon/tactics";
import { ipc, type PhotonContext } from "../lib/ipc";

const mine = (key: Key): Turn => (lang) => ({ me: true, text: translate(lang, key) });

// Sekme değişince sohbet kaybolmasın (yalnızca uygulama açıkken).
let history: Turn[] = [];

export default function PhotonView() {
  const { t, lang } = useI18n();
  const [context, setContext] = useState<PhotonContext | null>(null);
  const [lines, setLines] = useState(history);
  const [talk, setTalk] = useState(0);
  const [tab, setTab] = useState<ToolTab>("mood");
  const [current, setCurrent] = useState<{ moodId: MoodId; reply: number; done: boolean; logId: number } | null>(null);
  const [error, setError] = useState("");
  const [bioOpen, setBioOpen] = useState(false);
  const log = useRef<HTMLUListElement>(null);
  const busy = useRef(false);

  const say = useCallback((...added: Turn[]) => {
    history = [...history, ...added].slice(-80);
    setLines(history);
    setTalk((n) => n + 1);
  }, []);

  const refresh = useCallback(async () => {
    const c = await ipc.getPhotonContext();
    setContext(c);
    return c;
  }, []);

  /** Çift tıklamayı yutar, hatayı gösterir. */
  const act = async (action: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await action();
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      busy.current = false;
    }
  };

  useEffect(() => {
    let stale = false;
    Promise.all([refresh(), ipc.getSchoolProfile()]).then(
      ([c, p]) => {
        if (!stale && !history.length) say(...greeting(c, p.student_name));
      },
      (e) => !stale && setError(String(e)),
    );
    return () => {
      stale = true;
    };
  }, [refresh, say]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [lines]);

  const comment = () =>
    act(async () => say(mine("photon.askReport"), ...report(await refresh())));

  const tactic = () => {
    const i = pickIndex("tactic", TACTICS.en.length);
    setTab("tactics");
    say(mine("photon.askTactic"), (l) => {
      const { title, why, steps } = TACTICS[l][i];
      return { action: translate(l, "photon.tacticAction"), text: translate(l, "photon.tacticText", { title, why, step: steps[0] }) };
    });
  };

  const story = () => {
    const i = pickIndex("story", ANECDOTES.en.length);
    setTab("stories");
    say(
      mine("photon.askStory"),
      (l) => {
        const a = ANECDOTES[l][i];
        return { action: translate(l, "photon.storyAction"), text: `${a.title} (${a.who}): ${a.fact}` };
      },
      (l) => {
        const { penguin, lesson } = ANECDOTES[l][i];
        return { action: translate(l, "photon.storyAside"), text: translate(l, "photon.storyLesson", { penguin, lesson }) };
      },
    );
  };

  const chooseMood = (moodId: MoodId) =>
    act(async () => {
      const m = MOODS.en.findIndex((x) => x.id === moodId);
      const i = pickIndex(moodId, MOODS.en[m].replies.length);
      const row = await ipc.logPhotonMood(moodId, `${moodId}-${i}`);
      setCurrent({ moodId, reply: i, done: false, logId: row.id });
      say(
        (l) => ({ me: true, text: MOODS[l][m].label }),
        (l) => {
          const { action, text, micro } = MOODS[l][m].replies[i];
          return { action, text: translate(l, "photon.moodText", { text, micro }) };
        },
      );
      await refresh();
    });

  const done = () =>
    act(async () => {
      if (!current) return;
      await ipc.markPhotonMicroActionDone(current.logId);
      setCurrent({ ...current, done: true });
      const { score } = (await refresh()).momentum;
      say(mine("photon.doneMsg"), (l) => ({ action: translate(l, "photon.doneAction"), text: translate(l, "photon.doneText", { score }) }));
    });

  const stuck = () => {
    setTab("mood");
    say(mine("photon.askStuck"), (l) => ({
      action: translate(l, "photon.stuckAction"),
      text: translate(l, "photon.stuckText", { moods: MOODS[l].map((m) => m.label).join(", ") }),
    }));
  };

  const c = context;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4 min-[1150px]:h-full min-[1150px]:min-h-[34rem]">
      <h1 className="sr-only">{t("photon.room")}</h1>
      <div className="aero-window flex-row! flex-wrap items-center gap-3 px-4! py-2!">
        <span className="text-sm font-bold whitespace-nowrap">{t("photon.momentum")}</span>
        <div className="min-w-40 flex-1">
          <AeroProgressBar label={t("photon.momentum")} value={c?.momentum.score ?? 0} color="pink" />
        </div>
        <span className="gel gel-navy px-3 py-1 text-xs">{c ? t(`band.${c.momentum.band}`) : "…"}</span>
        <span className="text-xs text-(--ink-soft)">
          {c ? t("photon.stats", { done: c.tasks.completed, total: c.tasks.total, minutes: c.focus.today_minutes, due: c.cards.due }) : t("photon.measuring")}
        </span>
      </div>
      {error && (
        <p role="alert" className="rounded border border-red-400 bg-red-100 p-2 text-sm text-red-900">
          {translateMessage(error)}
        </p>
      )}

      <div className="grid min-h-0 flex-1 gap-4 min-[800px]:grid-cols-[240px_minmax(0,1fr)] min-[1150px]:grid-cols-[260px_minmax(0,1fr)_300px] min-[1150px]:grid-rows-[minmax(0,1fr)]">
        <AeroWindow title="Dr. Photon" className="min-h-80" bodyClassName="flex flex-col overflow-hidden">
          <div className="relative min-h-0 flex-1 bg-[#e8e6e1]">
            <DrPhotonPortrait key={talk} talking={talk > 0} className="absolute inset-0 h-full w-full" />
          </div>
          <div className="relative flex items-end justify-between gap-2 p-2">
            <div className="flex flex-col items-start gap-1">
              <p className="font-serif text-lg leading-tight font-bold italic">Dr. Pengino Po Photon</p>
              <AeroButton aria-haspopup="dialog" onClick={() => setBioOpen(true)} className="px-3! py-1! text-xs!">
                {t("photon.who")}
              </AeroButton>
            </div>
            <DrPhotonChibi className="-mt-10 h-20 w-20 shrink-0" />
          </div>
        </AeroWindow>

        <AeroWindow title={t("photon.chat")} icon={<MessageCircle size={15} aria-hidden />} className="h-[30rem] min-[1150px]:h-auto" bodyClassName="flex flex-col gap-2 p-2">
          <ul ref={log} aria-live="polite" className="aero-inset min-h-0 flex-1 overflow-y-auto p-2 text-sm">
            {lines.map((turn) => turn(lang)).map((line, i) => (
              <li key={i} className={`border-b border-(--line)/30 px-2 py-2 ${line.me ? "bg-(--stripe) text-(--accent)" : ""}`}>
                <span aria-hidden className={line.me ? "text-sky-500" : "text-pink-500"}>● </span>
                <span className="sr-only">{line.me ? t("photon.you") : "Dr. Photon: "}</span>
                {line.action && <em className="text-purple-700 dark:text-purple-300">*{line.action}* </em>}
                {line.text}
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                [t("photon.askReport"), comment],
                [t("photon.askTactic"), tactic],
                [t("photon.askStory"), story],
                [t("photon.askStuck"), stuck],
              ] as const
            ).map(([label, onClick]) => (
              <AeroButton key={label} onClick={() => void onClick()} className="px-3! text-xs! whitespace-normal!">
                {label}
              </AeroButton>
            ))}
          </div>
        </AeroWindow>

        <ToolsWindow
          tab={tab}
          onTab={setTab}
          current={current}
          onMood={(m) => void chooseMood(m)}
          onDone={() => void done()}
          className="h-[28rem] min-[800px]:col-span-2 min-[1150px]:col-span-1 min-[1150px]:h-auto"
        />
      </div>
      {bioOpen && <BiographyModal onClose={() => setBioOpen(false)} />}
    </div>
  );
}
