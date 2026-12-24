import { translateMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { useEffect } from "react";
import { isDesktop } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import AeroChip from "../aero/AeroChip";
import { refreshFocus, saveSettings, startFocus, stopFocus, useTimer, type Settings } from "./timer";

const OPTIONS = ["dnd", "proxy", "systemProxy", "guard"] as const;

export default function FocusBox() {
  const { t } = useI18n();
  const { settings, focus, error } = useTimer();
  const active = focus?.active ?? false;

  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => void refreshFocus(), 2000);
    return () => clearInterval(id);
  }, [active]);

  const toggle = (key: keyof Settings, label: string, disabled = false) => (
    <label key={key} className={`flex items-center gap-2 ${disabled ? "opacity-50" : ""}`}>
      <input type="checkbox" checked={Boolean(settings[key])} disabled={disabled} onChange={(e) => saveSettings({ [key]: e.target.checked })} />
      {label}
    </label>
  );

  return (
    <section aria-label={t("focus.label")} className="aero-inset flex flex-col gap-2 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-bold">{t("focus.title")}</h3>
        <AeroChip>{t(active ? "focus.on" : "focus.off")}</AeroChip>
      </div>
      {!isDesktop && (
        <p className="rounded border border-amber-500 bg-amber-100 p-2 font-bold text-amber-900">
          {t("focus.simulated")}
        </p>
      )}
      <div className="font-bold">{toggle("focus", t("focus.withSession"))}</div>
      <div className="grid gap-1 sm:grid-cols-2">{OPTIONS.map((key) => toggle(key, t(`focus.${key}`), active || (key === "systemProxy" && !settings.proxy)))}</div>

      {active && focus && (
        <ul role="status" className="flex flex-col gap-1 font-bold">
          <li>{t("focus.dndLine", { state: focus.dnd_active ? t("focus.activeWith", { detail: translateMessage(focus.dnd_engine ?? "") }) : t("focus.off") })}</li>
          <li>
            Proxy: {focus.proxy_address ? t("focus.blocked", { address: translateMessage(focus.proxy_address), count: focus.blocked_count }) : t("focus.off")}
            {focus.proxy_address && !focus.system_proxy_applied && t("focus.notApplied")}
          </li>
          <li>{t("focus.guardLine", { state: focus.app_guard ? t("focus.activeWith", { detail: t(focus.app_policy === "pause" ? "focus.pauseShort" : "focus.warnShort") }) : t("focus.off") })}</li>
          {focus.protection_mode === "none" && <li className="text-amber-600">{t("focus.noRules")}</li>}
          {focus.violations.map((v) => (
            <li key={v.pid} className="text-red-600">
              ⚠️ {v.name} {t(v.paused ? "focus.paused" : "focus.open")}
            </li>
          ))}
          {focus.warnings.map((w) => (
            <li key={w} className="text-amber-600">
              {translateMessage(w)}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="font-bold text-red-600">
          {translateMessage(error)}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {active ? (
          <AeroButton variant="white" className="text-red-700!" onClick={() => void stopFocus()}>
            {t("focus.emergency")}
          </AeroButton>
        ) : (
          <>
            <AeroButton onClick={() => void startFocus()}>{t("focus.startNow")}</AeroButton>
            {error && (
              <AeroButton variant="white" onClick={() => void stopFocus()}>
                {t("focus.restore")}
              </AeroButton>
            )}
          </>
        )}
      </div>

      <details>
        <summary className="cursor-pointer font-bold">{t("focus.hintTitle")}</summary>
        <p className="mt-1 text-(--ink-soft)">{t("focus.hint", { port: focus?.proxy_address?.split(":")[1]?.split(" ")[0] ?? "18420" })}</p>
      </details>
    </section>
  );
}
