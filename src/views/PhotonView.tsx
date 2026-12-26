import { useI18n } from "../lib/i18n";
import { translateMessage } from "../lib/errors";
import { MessageCircle } from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import AeroButton from "../components/aero/AeroButton";
import AeroProgressBar from "../components/aero/AeroProgressBar";
import AeroWindow from "../components/aero/AeroWindow";
import BiographyModal from "../components/photon/BiographyModal";
import ToolsWindow, { type ToolTab } from "../components/photon/ToolsWindow";
import { ANECDOTES } from "../features/photon/anecdotes";
import { DrPhotonChibi, DrPhotonPortrait } from "../features/photon/DrPhotonAvatar";
import { greeting, mine, pickIndex, render, report, type Draft } from "../features/photon/engine";
import { MOODS, type MoodId } from "../features/photon/moods";
import { TACTICS } from "../features/photon/tactics";
import { formatDay, today, toKey } from "../lib/date";
import { ipc, type PhotonContext, type PhotonMessage } from "../lib/ipc";

const PAGE = 50;
const toRow = ({ me, kind, payload }: Draft) => ({ me, kind, payload_json: JSON.stringify(payload) });
let localId = 0; // kaydedilemeyen satırlar: eksi kimlik, yalnız ekranda

// Selam günde bir kez; StrictMode'un çift çağrısı aynı sözü paylaşır.
let greetingNow: Promise<void> | null = null;
const greet = () =>
  (greetingNow ??= (async () => {
    if ((await ipc.getSettings()).photon_greeted === today()) return;
    const [c, p] = await Promise.all([ipc.getPhotonContext(), ipc.getSchoolProfile()]);
    await ipc.addPhotonMessages(greeting(c, p.student_name).map(toRow));
    await ipc.setSetting("photon_greeted", today());
  })().finally(() => {
    greetingNow = null;
  }));

export default function PhotonView() {
  const { t, lang } = useI18n();
  const [context, setContext] = useState<PhotonContext | null>(null);
  const [messages, setMessages] = useState<PhotonMessage[]>([]);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [talk, setTalk] = useState(0);
  const [tab, setTab] = useState<ToolTab>("mood");
  const [current, setCurrent] = useState<{ moodId: MoodId; reply: number; done: boolean; logId: number } | null>(null);
  const [error, setError] = useState("");
  const [bioOpen, setBioOpen] = useState(false);
  const log = useRef<HTMLUListElement>(null);
  const busy = useRef(false);
  /** Eskiler eklenirken alttan uzaklık; kaydırma zıplamasın. */
  const keep = useRef<number | null>(null);

  /** Kaydeder ve gösterir; kayıt hatası sohbeti durdurmaz. */
  const say = useCallback(async (...drafts: Draft[]) => {
    const rows = drafts.map(toRow);
    let added: PhotonMessage[];
    try {
      added = await ipc.addPhotonMessages(rows);
      setSaveError("");
    } catch (e) {
      setSaveError(String(e));
      added = rows.map((r) => ({ ...r, id: --localId, created_at: new Date().toISOString() }));
    }
    setMessages((m) => [...m, ...added]);
    setTalk((n) => n + 1);
  }, []);

  const earlier = () =>
    act(async () => {
      const first = messages.find((m) => m.id > 0);
      if (!first) return;
      const rows = await ipc.listPhotonMessages(first.id, PAGE + 1);
      const el = log.current;
      if (el) keep.current = el.scrollHeight - el.scrollTop;
      setHasEarlier(rows.length > PAGE);
      setMessages((m) => [...rows.slice(-PAGE), ...m]);
    });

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
    const fail = (e: unknown) => !stale && setError(String(e));
    refresh().catch(fail);
    greet()
      .catch((e) => !stale && setSaveError(String(e)))
      .then(() => ipc.listPhotonMessages(null, PAGE + 1))
      .then((rows) => {
        if (stale) return;
        setHasEarlier(rows.length > PAGE);
        // Yükleme bitmeden söylenenler kaybolmasın.
        setMessages((m) => [...rows.slice(-PAGE), ...m.filter((x) => !rows.some((r) => r.id === x.id))]);
      }, fail);
    return () => {
      stale = true;
    };
  }, [refresh]);

  useLayoutEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = keep.current === null ? el.scrollHeight : el.scrollHeight - keep.current;
    keep.current = null;
  }, [messages]);

  const ask = (key: string) => mine("ask", { key });

  const comment = () =>
    act(async () => say(ask("photon.askReport"), ...report(await refresh())));

  const tactic = () => {
    const { id } = TACTICS.en[pickIndex("tactic", TACTICS.en.length)];
    setTab("tactics");
    void say(ask("photon.askTactic"), { me: false, kind: "tactic", payload: { id } });
  };

  const story = () => {
    const { id } = ANECDOTES.en[pickIndex("story", ANECDOTES.en.length)];
    setTab("stories");
    void say(ask("photon.askStory"), { me: false, kind: "story", payload: { id } }, { me: false, kind: "lesson", payload: { id } });
  };

  const chooseMood = (moodId: MoodId) =>
    act(async () => {
      const m = MOODS.en.findIndex((x) => x.id === moodId);
      const i = pickIndex(moodId, MOODS.en[m].replies.length);
      const row = await ipc.logPhotonMood(moodId, `${moodId}-${i}`);
      setCurrent({ moodId, reply: i, done: false, logId: row.id });
      await say(mine("askMood", { mood: moodId }), { me: false, kind: "mood", payload: { mood: moodId, reply: `${moodId}-${i}` } });
      await refresh();
    });

  const done = () =>
    act(async () => {
      if (!current) return;
      await ipc.markPhotonMicroActionDone(current.logId);
      setCurrent({ ...current, done: true });
      const { score } = (await refresh()).momentum;
      await say(ask("photon.doneMsg"), { me: false, kind: "done", payload: { score } });
    });

  const stuck = () => {
    setTab("mood");
    void say(ask("photon.askStuck"), { me: false, kind: "stuck", payload: {} });
  };

  const c = context;
  const lines = messages.flatMap((m) => {
    const line = render(m, lang);
    return line ? [{ ...line, id: m.id, day: toKey(new Date(m.created_at)) }] : [];
  });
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
      {(error || saveError) && (
        <p role="alert" className="rounded border border-red-400 bg-red-100 p-2 text-sm text-red-900">
          {error ? translateMessage(error) : t("photon.saveFailed", { error: translateMessage(saveError) })}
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
            {hasEarlier && (
              <li className="pb-2 text-center">
                <AeroButton variant="white" className="px-3! py-1! text-xs!" onClick={() => void earlier()}>
                  {t("photon.earlier")}
                </AeroButton>
              </li>
            )}
            {lines.map((line, i) => (
              <Fragment key={line.id}>
                {line.day !== lines[i - 1]?.day && <li className="py-1 text-center text-xs text-(--ink-soft)">{formatDay(line.day)}</li>}
                <li className={`border-b border-(--line)/30 px-2 py-2 ${line.me ? "bg-(--stripe) text-(--accent)" : ""}`}>
                  <span aria-hidden className={line.me ? "text-sky-500" : "text-pink-500"}>● </span>
                  <span className="sr-only">{line.me ? t("photon.you") : "Dr. Photon: "}</span>
                  {line.action && <em className="text-purple-700 dark:text-purple-300">*{line.action}* </em>}
                  {line.text}
                </li>
              </Fragment>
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
