import type { CalendarEvent, EventType, Priority } from "../../lib/ipc";

export const EVENT_META: Record<EventType, { color: string }> = {
  exam: { color: "#d9362f" },
  homework: { color: "#e8820c" },
  exam_registration: { color: "#8b3fd1" },
  study_plan: { color: "#1d7fd0" },
};
export const EVENT_TYPES = Object.keys(EVENT_META) as EventType[];

export const eventColor = (e: CalendarEvent) => e.color ?? EVENT_META[e.type].color;

export const PRIORITY_META: Record<Priority, { badge: string }> = {
  1: { badge: "bg-linear-to-b from-orange-400 to-red-600" },
  2: { badge: "bg-linear-to-b from-sky-400 to-blue-700" },
  3: { badge: "bg-linear-to-b from-lime-500 to-green-700" },
};
export const PRIORITIES: Priority[] = [1, 2, 3];
