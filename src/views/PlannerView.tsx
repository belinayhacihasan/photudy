import { useI18n } from "../lib/i18n";
import { useState } from "react";
import AeroButton from "../components/aero/AeroButton";
import CalendarWindow from "../components/planner/CalendarWindow";
import HistoryWindow from "../components/planner/HistoryWindow";
import TasksWindow from "../components/planner/TasksWindow";
import { useFollowToday } from "../lib/useData";

export default function PlannerView() {
  const { t } = useI18n();
  const [tab, setTab] = useState<"plan" | "history">("plan");
  const [taskDate, setTaskDate] = useFollowToday();
  /** Takvim değişince bağlı görevler yeniden okunur. */
  const [calendarRev, setCalendarRev] = useState(0);

  const openDay = (day: string) => {
    setTaskDate(day);
    setTab("plan");
  };

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <h1 className="sr-only">{t("planner.title")}</h1>
      <div className="flex justify-center gap-2">
        {(["plan", "history"] as const).map((id) => (
          <AeroButton key={id} variant={tab === id ? "blue" : "white"} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t(id === "plan" ? "planner.tabPlan" : "planner.tabHistory")}
          </AeroButton>
        ))}
      </div>
      {/* Takvim seçimi sekme değişince korunsun diye gizlenir, sökülmez. */}
      <div hidden={tab !== "plan"}>
        <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <CalendarWindow onShowTasks={setTaskDate} onChange={() => setCalendarRev((r) => r + 1)} />
          <TasksWindow date={taskDate} onDate={setTaskDate} calendarRev={calendarRev} />
        </div>
      </div>
      {tab === "history" && <HistoryWindow onOpenDay={openDay} />}
    </div>
  );
}
