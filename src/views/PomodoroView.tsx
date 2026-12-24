import { useEffect } from "react";
import RulesWindow from "../components/pomodoro/RulesWindow";
import StatsWindow from "../components/pomodoro/StatsWindow";
import TimerWindow from "../components/pomodoro/TimerWindow";
import { load } from "../components/pomodoro/timer";

export default function PomodoroView() {
  useEffect(load, []);
  return (
    <div className="mx-auto grid max-w-6xl items-start gap-4 lg:grid-cols-2">
      <TimerWindow />
      <div className="flex min-w-0 flex-col gap-4">
        <RulesWindow />
        <StatsWindow />
      </div>
    </div>
  );
}
