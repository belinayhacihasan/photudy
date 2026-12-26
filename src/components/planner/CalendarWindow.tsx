import { useI18n } from "../../lib/i18n";
import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { addDays, addMonths, daysBetween, formatDay, weekStart } from "../../lib/date";
import { ipc, type CalendarEvent, type EventInput, type EventType } from "../../lib/ipc";
import { useData, useFollowToday } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroChip from "../aero/AeroChip";
import AeroWindow from "../aero/AeroWindow";
import EventModal from "./EventModal";
import { eventColor, EVENT_META, EVENT_TYPES } from "./meta";

const small = "px-3! py-1! text-xs!";

const covers = (e: CalendarEvent, day: string) => e.start_at.slice(0, 10) <= day && (e.end_at ?? e.start_at).slice(0, 10) >= day;

interface Props {
  onShowTasks: (day: string) => void;
  onChange: () => void;
}

export default function CalendarWindow({ onShowTasks, onChange }: Props) {
  const { t } = useI18n();
  const [view, setView] = useState<"month" | "week">("month");
  const [selected, setSelected, now] = useFollowToday();
  const [filter, setFilter] = useState<EventType | undefined>();
  const [editing, setEditing] = useState<CalendarEvent | "new" | null>(null);

  const monthFirst = `${selected.slice(0, 7)}-01`;
  const first = weekStart(view === "month" ? monthFirst : selected);
  const days = Array.from({ length: view === "month" ? 42 : 7 }, (_, i) => addDays(first, i));

  const { data, error, run } = useData(
    async () => {
      const [visible, future] = await Promise.all([
        ipc.listCalendarEvents({ from: first, to: days[days.length - 1], eventType: filter }),
        ipc.listCalendarEvents({ from: now }),
      ]);
      return { visible, upcoming: future.filter((e) => e.type !== "study_plan").slice(0, 6) };
    },
    [first, view, filter, now],
    { visible: [] as CalendarEvent[], upcoming: [] as CalendarEvent[] },
  );

  // Ekrandaki ilk hafta Pazartesi başlar; kısa gün adları yerel ayardan.
  const weekdays = days.slice(0, 7).map((d) => formatDay(d, { weekday: "short" }));

  const step = (n: number) => setSelected(view === "month" ? addMonths(selected, n) : addDays(selected, 7 * n));
  const dayEvents = data.visible.filter((e) => covers(e, selected));
  const heading =
    view === "month"
      ? formatDay(monthFirst, { month: "long", year: "numeric" })
      : `${formatDay(first, { day: "numeric", month: "short" })} – ${formatDay(days[6], { day: "numeric", month: "short", year: "numeric" })}`;

  const save = async (input: EventInput) => {
    const ok = await run(() =>
      editing === "new" || !editing ? ipc.createCalendarEvent(input) : ipc.updateCalendarEvent(editing.id, input),
    );
    if (ok) {
      onChange();
      setEditing(null);
      setSelected(input.start_at.slice(0, 10));
    }
  };

  const remove = async (id: number) => {
    if (await run(() => ipc.deleteCalendarEvent(id))) {
      onChange();
      setEditing(null);
    }
  };

  return (
    <AeroWindow title={t("planner.calendar")} icon={<CalendarDays size={15} aria-hidden />} bodyClassName="flex flex-col gap-3 p-3">
      <section aria-label={t("planner.upcoming")} className="aero-inset p-2">
        <h3 className="mb-1 text-xs font-bold text-(--accent)">{t("planner.upcoming")}</h3>
        {data.upcoming.length === 0 ? (
          <p className="text-xs text-(--ink-soft)">{t("planner.noUpcoming")}</p>
        ) : (
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {data.upcoming.map((e) => {
              const left = daysBetween(now, e.start_at.slice(0, 10));
              return (
                <li key={e.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelected(left < 0 ? now : e.start_at.slice(0, 10))}
                    className="aero-inset max-w-44 border-s-4! px-2 py-1 text-start text-xs"
                    style={{ borderInlineStartColor: eventColor(e) }}
                  >
                    <span className="block font-bold">
                      {left < 0 ? t("planner.ongoing") : left === 0 ? t("planner.todayCaps") : left === 1 ? t("planner.tomorrow") : t("planner.daysLeft", { n: left })}
                    </span>
                    <span dir="auto" className="block truncate">{e.title}</span>
                    <span className="block text-(--ink-soft)">
                      {t(`event.${e.type}`)} · {formatDay(e.start_at.slice(0, 10), { day: "numeric", month: "short" })}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-1.5">
        <AeroButton variant="white" className={small} aria-label={t("planner.prev")} onClick={() => step(-1)}>
          ‹
        </AeroButton>
        <AeroButton variant="white" className={small} onClick={() => setSelected(now)}>
          {t("common.today")}
        </AeroButton>
        <AeroButton variant="white" className={small} aria-label={t("planner.next")} onClick={() => step(1)}>
          ›
        </AeroButton>
        <h3 className="mx-1 text-sm font-bold first-letter:uppercase">{heading}</h3>
        <span className="ms-auto flex gap-1">
          {(["month", "week"] as const).map((v) => (
            <AeroButton key={v} variant={view === v ? "blue" : "white"} aria-pressed={view === v} className={small} onClick={() => setView(v)}>
              {t(v === "month" ? "planner.month" : "planner.week")}
            </AeroButton>
          ))}
        </span>
      </div>

      <div role="group" aria-label={t("planner.filter")} className="flex flex-wrap gap-1.5">
        {[undefined, ...EVENT_TYPES].map((type) => (
          <button
            key={type ?? "all"}
            type="button"
            aria-pressed={filter === type}
            onClick={() => setFilter(type)}
            className={`rounded-full ${filter === type ? "ring-2 ring-amber-400" : "opacity-70"}`}
          >
            <AeroChip>
              {type && <span aria-hidden className="me-1 inline-block size-2 rounded-full" style={{ background: EVENT_META[type].color }} />}
              {type ? t(`event.${type}`) : t("common.all")}
            </AeroChip>
          </button>
        ))}
      </div>

      {error && !editing && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {error}
        </p>
      )}

      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((d) => (
          <span key={d} aria-hidden className="text-center text-[11px] font-bold text-(--ink-soft)">
            {d}
          </span>
        ))}
        {days.map((day) => {
          const events = data.visible.filter((e) => covers(e, day));
          const max = view === "month" ? 2 : events.length;
          const outside = view === "month" && day.slice(0, 7) !== selected.slice(0, 7);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={day === selected}
              aria-label={t("planner.dayLabel", { day: formatDay(day), count: events.length })}
              onClick={() => setSelected(day)}
              className={`aero-inset flex min-w-0 flex-col gap-0.5 p-1 text-start ${view === "month" ? "min-h-16" : "min-h-40"} ${outside ? "opacity-45" : ""} ${day === selected ? "ring-2 ring-sky-500" : ""}`}
            >
              <span className={`self-start rounded-full px-1.5 text-xs font-bold ${day === now ? "bg-sky-600 text-white" : ""}`}>
                {Number(day.slice(8))}
              </span>
              {events.slice(0, max).map((e) => (
                <span key={e.id} dir="auto" className="truncate rounded px-1 text-[10px] font-bold text-white" style={{ background: eventColor(e) }}>
                  {e.title}
                </span>
              ))}
              {events.length > max && <span className="text-[10px] text-(--ink-soft)">+{events.length - max}</span>}
            </button>
          );
        })}
      </div>

      <section aria-label={t("planner.selectedDay")} className="aero-inset p-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <h3 className="me-auto text-sm font-bold">{formatDay(selected)}</h3>
          <AeroButton variant="white" className={small} onClick={() => onShowTasks(selected)}>
            {t("planner.showTasks")}
          </AeroButton>
          <AeroButton variant="green" className={small} onClick={() => setEditing("new")}>
            {t("planner.addEvent")}
          </AeroButton>
        </div>
        {dayEvents.length === 0 ? (
          <p className="mt-2 text-xs text-(--ink-soft)">{t("planner.noEvents")}</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {dayEvents.map((e) => (
              <li key={e.id} className="flex items-start gap-2 border-s-4 ps-2 text-sm" style={{ borderInlineStartColor: eventColor(e) }}>
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="font-bold break-words">{e.title}</p>
                  <p className="text-xs text-(--ink-soft)">
                    {[
                      t(`event.${e.type}`),
                      e.subject,
                      e.start_at.slice(11),
                      e.end_at && t("planner.ends", { when: [e.end_at.slice(0, 10) !== e.start_at.slice(0, 10) && formatDay(e.end_at.slice(0, 10), { day: "numeric", month: "short", year: "numeric" }), e.end_at.slice(11)].filter(Boolean).join(" ") }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {e.notes && <p dir="auto" className="text-xs break-words whitespace-pre-wrap">{e.notes}</p>}
                </div>
                <AeroButton variant="white" className={small} aria-label={t("common.editNamed", { name: e.title })} onClick={() => setEditing(e)}>
                  {t("common.edit")}
                </AeroButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      {editing && (
        <EventModal
          event={editing === "new" ? null : editing}
          day={selected}
          error={error}
          onSave={(input) => void save(input)}
          onDelete={() => editing !== "new" && void remove(editing.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </AeroWindow>
  );
}
