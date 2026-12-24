import { Bot, CalendarDays, GraduationCap, Layers, Library, Settings, Timer, type LucideIcon } from "lucide-react";

export interface Section {
  id: "calendar" | "bag" | "flashcard" | "pomodoro" | "photon" | "school" | "settings";
  icon: LucideIcon;
}

export const SECTIONS: Section[] = [
  {
    id: "calendar",
    icon: CalendarDays
  },
  {
    id: "bag",
    icon: Library
  },
  {
    id: "flashcard",
    icon: Layers
  },
  {
    id: "pomodoro",
    icon: Timer
  },
  {
    id: "photon",
    icon: Bot
  },
  {
    id: "school",
    icon: GraduationCap
  },
  {
    id: "settings",
    icon: Settings,
  },
];
