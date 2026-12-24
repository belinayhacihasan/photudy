import { useI18n } from "../../lib/i18n";

interface Props {
  value: number;
  label: string;
  color?: "green" | "blue" | "pink";
}

export default function AeroProgressBar({ value, label, color = "green" }: Props) {
  const { t } = useI18n();
  const pct = Math.round(Math.min(100, Math.max(0, value)));
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="aero-track">
      <div className={`aero-fill fill-${color}`} style={{ width: `${pct}%` }} />
      <span className="absolute inset-0 grid place-items-center text-xs font-bold text-[#06294f] [text-shadow:0_0_3px_#fff,0_0_3px_#fff]">
        {t("planner.pct", { pct })}
      </span>
    </div>
  );
}
