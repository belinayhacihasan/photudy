import { useI18n } from "../../lib/i18n";
import { History } from "lucide-react";
import { useState } from "react";
import { formatDay, formatStamp } from "../../lib/date";
import { ipc, type DailyTask } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";

export default function HistoryWindow({ onOpenDay }: { onOpenDay: (day: string) => void }) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const { data, error } = useData(() => ipc.listCompletedHistory(query), [query], [] as DailyTask[]);

  return (
    <AeroWindow title={t("planner.history")} icon={<History size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-3">
      <input type="search" dir="auto" className="aero-field" aria-label={t("planner.searchHistory")} placeholder={t("planner.searchHistoryPh")} value={query} onChange={(e) => setQuery(e.target.value)} />
      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {error}
        </p>
      )}
      {data.length === 0 ? (
        <p className="aero-inset p-3 text-sm text-(--ink-soft)">{t(query ? "planner.noMatch" : "planner.noDone")}</p>
      ) : (
        <ul className="space-y-2">
          {data.map((task) => (
            <li key={task.id} className="aero-inset flex items-start gap-2 p-2">
              <div className="min-w-0 flex-1">
                <p dir="auto" className="text-sm font-bold break-words">{task.title}</p>
                <p className="text-xs font-bold text-green-600">✔ {formatStamp(task.completed_at!)}</p>
                <p className="text-xs text-(--ink-soft)">
                  {t("planner.taskDayOf", { day: formatDay(task.task_date, { day: "numeric", month: "long", year: "numeric" }) })} · {t(`priority.${task.priority}`)}
                </p>
                {task.progress_note && <p dir="auto" className="text-xs break-words whitespace-pre-wrap">📝 {task.progress_note}</p>}
              </div>
              <AeroButton variant="white" className="px-3! py-1! text-xs!" onClick={() => onOpenDay(task.task_date)}>
                {t("planner.goToDay")}
              </AeroButton>
            </li>
          ))}
        </ul>
      )}
    </AeroWindow>
  );
}
