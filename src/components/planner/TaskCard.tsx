import { useI18n } from "../../lib/i18n";
import { CalendarDays } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { formatStamp } from "../../lib/date";
import type { DailyTask, Priority } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import AeroProgressBar from "../aero/AeroProgressBar";
import DeleteButton from "./DeleteButton";
import { EVENT_META, PRIORITIES, PRIORITY_META } from "./meta";

const small = "px-3! py-1! text-xs!";
const QUICK = [5, 20, 50, 75, 100];

interface Props {
  task: DailyTask;
  canUp: boolean;
  canDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onToggle: (completed: boolean) => void;
  onEdit: (title: string, priority: Priority, date: string) => Promise<boolean>;
  onProgress: (pct: number, note: string) => void;
  onDelete: () => void;
}

export default function TaskCard({ task, canUp, canDown, onMove, onToggle, onEdit, onProgress, onDelete }: Props) {
  const { t } = useI18n();
  const [panel, setPanel] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [priority, setPriority] = useState(task.priority);
  const [date, setDate] = useState(task.task_date);
  const [pct, setPct] = useState(task.progress_pct);
  const [note, setNote] = useState(task.progress_note);

  useEffect(() => {
    setPct(task.progress_pct);
    setNote(task.progress_note);
  }, [task.progress_pct, task.progress_note]);

  const startEdit = () => {
    setTitle(task.title);
    setPriority(task.priority);
    setDate(task.task_date);
    setEditing(!editing);
  };

  const submitEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (await onEdit(title, priority, date)) setEditing(false);
  };

  const { badge } = PRIORITY_META[task.priority];

  return (
    <li className="aero-inset p-2">
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-green-600"
          aria-label={t("planner.completedAria", { name: task.title })}
          checked={task.completed}
          onChange={(e) => onToggle(e.target.checked)}
        />
        <div className="min-w-0 flex-1">
          <p dir="auto" className={`text-sm font-bold break-words ${task.completed ? "line-through opacity-70" : ""}`}>{task.title}</p>
          {task.event_type && (
            <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs font-bold break-words text-(--ink-soft)">
              <CalendarDays size={13} aria-hidden style={{ color: EVENT_META[task.event_type].color }} />
              {[t(`event.${task.event_type}`), task.event_time, task.event_subject].filter(Boolean).join(" · ")}
            </p>
          )}
          {task.completed_at && <p className="text-xs font-bold text-green-600">✔ {formatStamp(task.completed_at)}</p>}
          {task.progress_note && !panel && <p dir="auto" className="text-xs break-words text-(--ink-soft)">📝 {task.progress_note}</p>}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold text-white ${badge}`}>{t(`priority.${task.priority}`)}</span>
      </div>

      {!task.completed && task.progress_pct > 0 && (
        <div className="mt-1.5">
          <AeroProgressBar label={t("planner.progressAria", { name: task.title })} value={task.progress_pct} color="blue" />
        </div>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <AeroButton variant="white" className={`${small} disabled:opacity-40`} disabled={!canUp} aria-label={t("common.moveUp", { name: task.title })} onClick={() => onMove(-1)}>
          ▲
        </AeroButton>
        <AeroButton variant="white" className={`${small} disabled:opacity-40`} disabled={!canDown} aria-label={t("common.moveDown", { name: task.title })} onClick={() => onMove(1)}>
          ▼
        </AeroButton>
        <AeroButton variant={panel ? "blue" : "white"} className={small} aria-expanded={panel} onClick={() => setPanel(!panel)}>
          {t("planner.progress", { pct: task.progress_pct })}
        </AeroButton>
        <span className="ms-auto flex gap-1">
          <AeroButton variant="white" className={small} aria-expanded={editing} onClick={startEdit}>
            {t("common.edit")}
          </AeroButton>
          <DeleteButton label={task.title} onConfirm={onDelete} />
        </span>
      </div>

      {editing && (
        <form onSubmit={(e) => void submitEdit(e)} className="mt-2 flex flex-wrap gap-1.5">
          <input dir="auto" className="aero-field w-full" aria-label={t("common.title")} required value={title} onChange={(e) => setTitle(e.target.value)} />
          <select className="aero-field" aria-label={t("planner.priority")} value={priority} onChange={(e) => setPriority(Number(e.target.value) as Priority)}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {t(`priority.${p}`)}
              </option>
            ))}
          </select>
          <input className="aero-field" type="date" aria-label={t("planner.day")} required value={date} onChange={(e) => setDate(e.target.value)} />
          <AeroButton type="submit" variant="green" className={small}>
            {t("common.save")}
          </AeroButton>
        </form>
      )}

      {panel && (
        <div className="mt-2 flex flex-col gap-1.5 border-t border-(--line) pt-2">
          <AeroProgressBar label={t("planner.draft")} value={pct} color="blue" />
          <input type="range" min={0} max={100} aria-label={t("planner.percent")} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
          <div className="flex flex-wrap gap-1">
            {QUICK.map((q) => (
              <AeroButton key={q} variant={pct === q ? "blue" : "white"} className={small} onClick={() => setPct(q)}>
                {t("planner.pct", { pct: q })}
              </AeroButton>
            ))}
          </div>
          <textarea
            dir="auto"
            className="aero-field"
            rows={2}
            aria-label={t("planner.note")}
            placeholder={t("planner.notePh")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <AeroButton variant="green" className={`${small} self-end`} onClick={() => onProgress(pct, note)}>
            {t("common.save")}
          </AeroButton>
        </div>
      )}
    </li>
  );
}
