import { useI18n } from "../../lib/i18n";
import { BarChart3 } from "lucide-react";
import { formatDay } from "../../lib/date";
import { ipc, type PomodoroSession, type PomodoroStats } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroWindow from "../aero/AeroWindow";
import DeleteButton from "../planner/DeleteButton";
import { useTimer } from "./timer";

const EMPTY: PomodoroStats = { today_minutes: 0, today_sessions: 0, week: [], focus_total: 0, streak: 0 };

export default function StatsWindow() {
  const { t, locale } = useI18n();
  const { revision } = useTimer();
  const stats = useData(() => ipc.getPomodoroStats(), [revision], EMPTY);
  const list = useData(() => ipc.listPomodoroSessions(30), [revision], [] as PomodoroSession[]);
  const { today_minutes, today_sessions, streak, focus_total, week } = stats.data;
  const max = Math.max(1, ...week.map((d) => d.minutes));
  const error = stats.error || list.error;

  const remove = async (id: number) => {
    await list.run(() => ipc.deletePomodoroSession(id));
    stats.reload();
  };

  return (
    <AeroWindow title={t("stats.title")} icon={<BarChart3 size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-3">
      <dl className="grid grid-cols-4 gap-2 text-center">
        {[
          [t("stats.todayMin"), today_minutes],
          [t("stats.todaySessions"), today_sessions],
          [t("stats.streak"), streak],
          [t("stats.focused"), focus_total],
        ].map(([name, value]) => (
          <div key={name} className="aero-inset p-2">
            <dt className="text-[11px] text-(--ink-soft)">{name}</dt>
            <dd className="text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>

      <ul aria-label={t("stats.week")} className="aero-inset flex h-40 items-end gap-2 p-2">
        {week.map((d) => (
          <li key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${formatDay(d.date)}: ${t("common.min", { n: d.minutes })}`}>
            <span className="text-[11px] font-bold">{d.minutes || ""}</span>
            <span aria-hidden className="relative w-full flex-1">
              <span
                className="fill-blue absolute inset-x-0 bottom-0 rounded-t-md shadow-[inset_0_1px_0_#fff]"
                style={{ height: `${(d.minutes / max) * 100}%` }}
              />
            </span>
            <span className="text-[11px]">{formatDay(d.date, { weekday: "short" })}</span>
            <span className="sr-only">{t("stats.minutes", { n: d.minutes })}</span>
          </li>
        ))}
      </ul>

      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {error}
        </p>
      )}
      <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
        {list.data.map((s) => (
          <li key={s.id} className="aero-inset flex items-center gap-2 px-2 py-1 text-xs">
            <span className="text-(--ink-soft)">{new Date(s.started_at).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" })}</span>
            <span dir="auto" className="min-w-0 flex-1 truncate font-bold">{s.label ?? t("stats.unlabeled")}</span>
            {s.focus_mode_used && <span title={t("stats.focusUsed")}>{t("stats.focusTag")}</span>}
            {!s.completed && <span>{t("stats.early")}</span>}
            <span className="font-bold">{t("common.min", { n: s.duration_min })}</span>
            <DeleteButton label={s.label ?? t("stats.session")} onConfirm={() => void remove(s.id)} />
          </li>
        ))}
        {!list.data.length && <li className="p-2 text-center text-xs">{t("stats.empty")}</li>}
      </ul>
    </AeroWindow>
  );
}
