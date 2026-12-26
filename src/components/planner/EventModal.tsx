import { useI18n } from "../../lib/i18n";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ipc, type CalendarEvent, type EventInput, type EventType } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import DeleteButton from "./DeleteButton";
import { EVENT_META, EVENT_TYPES } from "./meta";

interface Props {
  /** null = yeni etkinlik */
  event: CalendarEvent | null;
  day: string;
  error: string;
  onSave: (input: EventInput) => void;
  onDelete: () => void;
  onClose: () => void;
}

const split = (value: string | null | undefined) => ({ date: value?.slice(0, 10) ?? "", time: value?.slice(11, 16) ?? "" });
const join = (date: string, time: string) => (time ? `${date}T${time}` : date);

export default function EventModal({ event, day, error, onSave, onDelete, onClose }: Props) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(event?.title ?? "");
  const [type, setType] = useState<EventType>(event?.type ?? "study_plan");
  const [subject, setSubject] = useState(event?.subject ?? "");
  const [start, setStart] = useState(event ? split(event.start_at) : { date: day, time: "" });
  const [end, setEnd] = useState(split(event?.end_at));
  const [color, setColor] = useState(event?.color ?? null);
  const [notes, setNotes] = useState(event?.notes ?? "");

  const [reminding, setReminding] = useState(false);

  useEffect(() => {
    ipc.getReminderStatus().then((r) => setReminding(r.supported && r.enabled), console.error);
  }, []);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Yalnız bitiş saati girildiyse aynı güne ait say.
    const endDate = end.date || (end.time ? start.date : "");
    onSave({ title, type, subject, color, notes, start_at: join(start.date, start.time), end_at: endDate ? join(endDate, end.time) : null });
  };

  const label = "flex flex-col gap-1 text-xs font-bold";

  return (
    <dialog ref={dialog} className="aero-modal" onClose={onClose} aria-label={t(event ? "eventModal.editLabel" : "eventModal.newLabel")}>
      <AeroWindow title={t(event ? "eventModal.editTitle" : "eventModal.newTitle")}>
        <form onSubmit={submit} className="flex flex-col gap-3">
          <label className={label}>
            {t("common.title")}
            <input dir="auto" className="aero-field" required autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={label}>
              {t("eventModal.type")}
              <select className="aero-field" value={type} onChange={(e) => setType(e.target.value as EventType)}>
                {EVENT_TYPES.map((id) => (
                  <option key={id} value={id}>
                    {t(`event.${id}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className={label}>
              {t("eventModal.subject")}
              <input dir="auto" className="aero-field" value={subject} onChange={(e) => setSubject(e.target.value)} />
            </label>
            <label className={label}>
              {t("eventModal.start")}
              <input className="aero-field" type="date" required value={start.date} onChange={(e) => setStart({ ...start, date: e.target.value })} />
            </label>
            <label className={label}>
              {t("eventModal.time")}
              <input className="aero-field" type="time" value={start.time} onChange={(e) => setStart({ ...start, time: e.target.value })} />
            </label>
            <label className={label}>
              {t("eventModal.end")}
              <input className="aero-field" type="date" min={start.date} value={end.date} onChange={(e) => setEnd({ ...end, date: e.target.value })} />
            </label>
            <label className={label}>
              {t("eventModal.endTime")}
              <input className="aero-field" type="time" value={end.time} onChange={(e) => setEnd({ ...end, time: e.target.value })} />
            </label>
          </div>
          <div className="flex items-center gap-2 text-xs font-bold">
            <label className="flex items-center gap-2">
              {t("eventModal.color")}
              <input type="color" value={color ?? EVENT_META[type].color} onChange={(e) => setColor(e.target.value)} />
            </label>
            {color && (
              <button type="button" className="underline" onClick={() => setColor(null)}>
                {t("eventModal.resetColor")}
              </button>
            )}
          </div>
          <label className={label}>
            {t("eventModal.note")}
            <textarea dir="auto" className="aero-field" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
          <p className="text-xs text-(--ink-soft)">
            {t("eventModal.todoInfo")}
            {reminding && ` ${t("eventModal.remindInfo")}`}
          </p>
          {error && (
            <p role="alert" className="text-xs font-bold text-red-600">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            {event && <DeleteButton label={event.title} onConfirm={onDelete} />}
            <AeroButton variant="white" className="ms-auto" onClick={onClose}>
              {t("common.cancel")}
            </AeroButton>
            <AeroButton type="submit" variant="green">
              {t("common.save")}
            </AeroButton>
          </div>
        </form>
      </AeroWindow>
    </dialog>
  );
}
