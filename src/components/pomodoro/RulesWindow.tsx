import { useI18n } from "../../lib/i18n";
import { translateMessage } from "../../lib/errors";
import { ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ipc, type FocusRule, type RuleMode, type RuleType, type RunningApp } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import DeleteButton from "../planner/DeleteButton";
import { saveSettings, useTimer } from "./timer";

const QUICK = ["wikipedia.org", "arxiv.org", "wolframalpha.com"];
const small = "px-3! py-1! text-xs!";

export default function RulesWindow() {
  const { t } = useI18n();
  const [tab, setTab] = useState<RuleType>("site");
  const [value, setValue] = useState("");
  const [mode, setMode] = useState<RuleMode>("allow");
  const [running, setRunning] = useState<RunningApp[] | null>(null);
  const { settings } = useTimer();
  const { data: rules, error, run } = useData(() => ipc.listFocusRules(), [], [] as FocusRule[]);
  const shown = rules.filter((r) => r.rule_type === tab);

  const add = (v: string, m: RuleMode = mode) => run(() => ipc.createFocusRule(tab, v, m));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await add(value)) setValue("");
  };
  const listApps = () => run(async () => setRunning(await ipc.listRunningUserApps()));

  return (
    <AeroWindow title={t("rules.title")} icon={<ShieldCheck size={15} aria-hidden />} bodyClassName="flex flex-col gap-2 p-3">
      <div role="tablist" className="flex gap-2">
        {(["site", "app"] as const).map((type) => (
          <AeroButton
            key={type}
            role="tab"
            aria-selected={tab === type}
            variant={tab === type ? "green" : "white"}
            className={small}
            onClick={() => {
              setTab(type);
              setValue("");
            }}
          >
            {t(type === "site" ? "rules.sites" : "rules.apps")}
          </AeroButton>
        ))}
      </div>
      <p className="text-xs text-(--ink-soft)">
        {t("rules.explain")}
      </p>

      <form onSubmit={(e) => void submit(e)} className="flex flex-wrap gap-2">
        <input
          dir="auto"
          className="aero-field flex-1"
          required
          aria-label={t(tab === "site" ? "rules.domain" : "rules.appName")}
          placeholder={tab === "site" ? t("rules.domainPh") : "okular"}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <select className="aero-field" aria-label={t("rules.mode")} value={mode} onChange={(e) => setMode(e.target.value as RuleMode)}>
          <option value="allow">{t("rules.allow")}</option>
          <option value="block">{t("rules.block")}</option>
        </select>
        <AeroButton type="submit" variant="green" className={small}>
          {t("common.add")}
        </AeroButton>
      </form>

      {tab === "site" ? (
        <div className="flex flex-wrap gap-1.5">
          {QUICK.filter((q) => !shown.some((r) => r.value === q)).map((q) => (
            <AeroButton key={q} variant="white" className={small} onClick={() => void add(q, "allow")}>
              + {q}
            </AeroButton>
          ))}
        </div>
      ) : (
        <div className="aero-inset flex flex-col gap-2 p-2 text-xs">
          <label className="flex flex-wrap items-center gap-2 font-bold">
            {t("rules.onViolation")}
            <select className="aero-field" value={settings.policy} onChange={(e) => saveSettings({ policy: e.target.value === "pause" ? "pause" : "warn" })}>
              <option value="warn">{t("rules.warn")}</option>
              <option value="pause">{t("rules.pause")}</option>
            </select>
          </label>
          {settings.policy === "pause" && (
            <p className="font-bold text-amber-600">
              {t("rules.pauseWarning")}
            </p>
          )}
          <AeroButton className={`${small} self-start`} onClick={() => void listApps()}>
            {t("rules.list")}
          </AeroButton>
          {running && !running.length && <p>{t("rules.noApps")}</p>}
          <ul className="flex flex-wrap gap-1.5">
            {running?.map((a) => (
              <li key={a.name}>
                <AeroButton
                  variant="white"
                  className={small}
                  disabled={shown.some((r) => r.value === a.name && r.mode === "allow" && r.enabled)}
                  onClick={() => void add(a.name, "allow")}
                >
                  {shown.some((r) => r.value === a.name && r.mode === "allow" && r.enabled) ? "✓ " : t("rules.addAllowed")}
                  {a.name}
                </AeroButton>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {translateMessage(error)}
        </p>
      )}
      <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
        {shown.map((r) => (
          <li key={r.id} className="aero-inset flex items-center gap-2 px-2 py-1 text-sm">
            <input type="checkbox" aria-label={t("rules.enabledAria", { name: r.value })} checked={r.enabled} onChange={(e) => void run(() => ipc.toggleFocusRule(r.id, e.target.checked))} />
            <span className={`min-w-0 flex-1 truncate font-bold ${r.enabled ? "" : "line-through opacity-60"}`}>{r.value}</span>
            <AeroButton
              variant={r.mode === "allow" ? "green" : "white"}
              className={small}
              title={t("rules.toggle")}
              onClick={() => void add(r.value, r.mode === "allow" ? "block" : "allow")}
            >
              {t(r.mode === "allow" ? "rules.allowed" : "rules.blocked")}
            </AeroButton>
            <DeleteButton label={r.value} onConfirm={() => void run(() => ipc.deleteFocusRule(r.id))} />
          </li>
        ))}
        {!shown.length && <li className="p-2 text-center text-xs">{t("rules.empty")}</li>}
      </ul>
    </AeroWindow>
  );
}
