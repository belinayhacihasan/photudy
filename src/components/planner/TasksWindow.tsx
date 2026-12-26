import { useI18n } from "../../lib/i18n";
import { ListChecks } from "lucide-react";
import { useState, type FormEvent } from "react";
import { addDays, formatDay, today } from "../../lib/date";
import { ipc, type DailyTask, type Priority } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroProgressBar from "../aero/AeroProgressBar";
import AeroWindow from "../aero/AeroWindow";
import { PRIORITIES } from "./meta";
import TaskCard from "./TaskCard";

interface Props {
  date: string;
  onDate: (date: string) => void;
  calendarRev: number;
}

/** Yukarı/aşağı yalnızca aynı öncelik ve durum grubunda anlamlı. */
const sameGroup = (a: DailyTask, b?: DailyTask) => !!b && a.priority === b.priority && a.completed === b.completed;

export default function TasksWindow({ date, onDate, calendarRev }: Props) {
  const { t } = useI18n();
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<Priority>(2);
  const { data, error, run } = useData(() => ipc.listDailyTasks(date), [date, calendarRev], [] as DailyTask[]);
  // Gün değişirken önceki günün listesi görünmesin.
  const tasks = data.filter((t) => t.task_date === date);
  const done = tasks.filter((t) => t.completed).length;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => ipc.createDailyTask(date, title, priority))) setTitle("");
  };

  const move = (index: number, dir: -1 | 1) => {
    const ids = tasks.map((t) => t.id);
    [ids[index], ids[index + dir]] = [ids[index + dir], ids[index]];
    void run(() => ipc.reorderTasks(date, ids));
  };

  return (
    <AeroWindow title={t("planner.tasks")} icon={<ListChecks size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <AeroButton variant="white" className="px-3! py-1! text-xs!" aria-label={t("planner.prevDay")} onClick={() => onDate(addDays(date, -1))}>
          ‹
        </AeroButton>
        <AeroButton variant="white" className="px-3! py-1! text-xs!" onClick={() => onDate(today())}>
          {t("common.today")}
        </AeroButton>
        <AeroButton variant="white" className="px-3! py-1! text-xs!" aria-label={t("planner.nextDay")} onClick={() => onDate(addDays(date, 1))}>
          ›
        </AeroButton>
        <input type="date" className="aero-field ms-auto" aria-label={t("planner.taskDay")} value={date} onChange={(e) => e.target.value && onDate(e.target.value)} />
      </div>
      <h3 className="text-sm font-bold">{formatDay(date)}</h3>

      <form onSubmit={(e) => void add(e)} className="flex flex-wrap gap-1.5">
        <input dir="auto" className="aero-field flex-1 basis-40" aria-label={t("planner.newTask")} placeholder={t("planner.newTaskPh")} required value={title} onChange={(e) => setTitle(e.target.value)} />
        <select className="aero-field" aria-label={t("planner.priority")} value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {t(`priority.${p}`)}
            </option>
          ))}
        </select>
        <AeroButton type="submit" variant="green">
          {t("common.add")}
        </AeroButton>
      </form>

      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {error}
        </p>
      )}

      {tasks.length === 0 ? (
        <p className="aero-inset p-3 text-sm text-(--ink-soft)">{t("planner.noTasks")}</p>
      ) : (
        <>
          <AeroProgressBar label={t("planner.dayProgress", { done, total: tasks.length })} value={(done / tasks.length) * 100} />
          <ul className="space-y-2">
            {tasks.map((task, i) => (
              <TaskCard
                key={task.id}
                task={task}
                canUp={sameGroup(task, tasks[i - 1])}
                canDown={sameGroup(task, tasks[i + 1])}
                onMove={(dir) => move(i, dir)}
                onToggle={(completed) => void run(() => ipc.toggleTaskComplete(task.id, completed))}
                onEdit={(t, p, d) => run(() => ipc.updateDailyTask(task.id, t, p, d))}
                onProgress={(pct, note) => void run(() => ipc.updateTaskProgress(task.id, pct, note))}
                onDelete={() => void run(() => ipc.deleteDailyTask(task.id))}
              />
            ))}
          </ul>
        </>
      )}
    </AeroWindow>
  );
}
