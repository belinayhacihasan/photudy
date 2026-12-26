import { translateMessage } from "../lib/errors";
import { UI_LANGS, useI18n, type Key, type Params } from "../lib/i18n";
import { DatabaseBackup, Palette, Timer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import AeroButton from "../components/aero/AeroButton";
import AeroWindow from "../components/aero/AeroWindow";
import { load, saveSettings, useTimer } from "../components/pomodoro/timer";
import { AUTO_TTS_KEY, ipc, isDesktop, type AppPaths, type Health, type ReminderStatus } from "../lib/ipc";
import { version } from "../../package.json";
import type { Theme } from "../lib/theme";

interface Props {
  theme: Theme;
  onChooseTheme: (theme: Theme) => void;
  bubble: boolean;
  onChooseBubble: (on: boolean) => void;
}

const DURATIONS = ["work", "short", "long"] as const;

/** Metin değil anahtar saklanır: dil değişince bildirim de çevrilir. */
type Notice = { key?: Key; params?: Params; error?: string; missing?: number };

/** Süren dışa aktarma: sekme değişip geri gelinince sonucu (ve eksik dosya uyarısı) kaybolmasın. */
let exporting: Promise<Notice> | null = null;

export default function SettingsView({ theme, onChooseTheme, bubble, onChooseBubble }: Props) {
  const { t, lang, setLang } = useI18n();
  const { settings, startedAt } = useTimer();
  const studying = startedAt !== null;
  const [autoTts, setAutoTts] = useState(false);
  const [reminder, setReminder] = useState<ReminderStatus | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [paths, setPaths] = useState<AppPaths | null>(null);
  const [pending, setPending] = useState<{ name: string; source: string | File } | null>(null);
  const [busy, setBusy] = useState(false);
  /** null: yok; {}: sürüyor; key: bitti (kapatınca sayfa yenilenir). */
  const [restored, setRestore] = useState<Notice | null>(null);
  const [notice, setNotice] = useState<Notice>({});
  const fileInput = useRef<HTMLInputElement>(null);

  const fail = (e: unknown) => setNotice({ error: String(e) });

  useEffect(() => {
    load();
    ipc.getSettings().then((all) => setAutoTts(all[AUTO_TTS_KEY] === "1"), fail);
    ipc.getReminderStatus().then(setReminder, fail);
    Promise.all([ipc.healthCheck(), ipc.getAppPaths()]).then(([h, p]) => {
      setHealth(h);
      setPaths(p);
    }, fail);
    const running = exporting;
    if (running) void run(async () => setNotice(await running));
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setNotice({});
    try {
      await action();
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

  const backup = () =>
    run(async () => {
      const target = await ipc.pickBackupTarget();
      if (!target) return;
      exporting = ipc
        .exportBackup(target)
        .then(({ path, missing }): Notice => ({ key: "settings.saved", params: { path }, missing }))
        .finally(() => (exporting = null));
      setNotice(await exporting);
    });

  const pickRestore = () => {
    if (!isDesktop) return fileInput.current?.click();
    void run(async () => {
      const path = await ipc.pickBackupFile();
      setPending(path ? { name: path.slice(path.lastIndexOf("/") + 1), source: path } : null);
    });
  };

  const restore = (source: string | File) =>
    run(async () => {
      setPending(null);
      setRestore({});
      try {
        const data = typeof source === "string" ? source : new Uint8Array(await source.arrayBuffer());
        const { counts, missing } = await ipc.importBackup(data);
        const params = { books: counts.books ?? 0, cards: counts.flashcards ?? 0, tasks: counts.daily_tasks ?? 0 };
        setRestore({ key: "settings.restored", params, missing });
      } catch (e) {
        setRestore(null);
        throw e;
      }
    });

  const missingNote = (n?: number) =>
    !!n && (
      <p role="alert" className="rounded border border-amber-500 bg-amber-100 p-2 text-sm text-amber-900">
        {t("settings.missingFiles", { n })}
      </p>
    );

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-5 min-[860px]:grid-cols-2">
      <h1 className="sr-only">{t("nav.settings")}</h1>
      <div className="space-y-5">
        <AeroWindow title={t("settings.appearance")} icon={<Palette size={15} aria-hidden />} bodyClassName="flex flex-wrap gap-2 p-4">
          {(["light", "dark"] as const).map((mode) => (
            <AeroButton key={mode} variant={theme === mode ? "blue" : "white"} aria-pressed={theme === mode} onClick={() => onChooseTheme(mode)}>
              {t(`settings.${mode}`)}
            </AeroButton>
          ))}
          <label className="flex w-full items-center gap-2 text-sm font-bold">
            <input type="checkbox" checked={bubble} onChange={(e) => onChooseBubble(e.target.checked)} />
            {t("settings.bubble")}
          </label>
          <div role="group" aria-label={t("settings.language")} className="flex w-full flex-wrap items-center gap-2">
            <span className="text-sm font-bold">{t("settings.language")}</span>
            {UI_LANGS.map(({ id, name, tag }) => (
              <AeroButton key={id} lang={tag} variant={lang === id ? "blue" : "white"} aria-pressed={lang === id} onClick={() => setLang(id)}>
                {name}
              </AeroButton>
            ))}
          </div>
        </AeroWindow>

        <AeroWindow title={t("settings.study")} icon={<Timer size={15} aria-hidden />} bodyClassName="space-y-3 p-4">
          <fieldset className="grid grid-cols-3 gap-2">
            <legend className="mb-1 text-sm font-bold">{t("settings.durations")}</legend>
            {DURATIONS.map((key) => (
              <label key={key} className="text-xs font-bold">
                {t(`settings.${key}`)}
                <input
                  // Kayıtlı (sınırlanmış) değer değişince alan yeniden kurulur.
                  key={settings[key]}
                  type="number"
                  min={1}
                  max={180}
                  defaultValue={settings[key]}
                  onBlur={(e) => {
                    const value = Number(e.target.value);
                    if (value !== settings[key]) saveSettings({ [key]: value });
                  }}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  className="aero-inset mt-1 w-full px-2 py-1 text-sm"
                />
              </label>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={autoTts}
              onChange={(e) => {
                setAutoTts(e.target.checked);
                ipc.setSetting(AUTO_TTS_KEY, e.target.checked ? "1" : "0").catch(fail);
              }}
            />
            {t("settings.autoTts")}
          </label>
          <div>
            <label className="flex items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                aria-describedby="reminder-help"
                disabled={!reminder?.supported}
                checked={!!reminder?.supported && reminder.enabled}
                onChange={(e) => ipc.setRemindersEnabled(e.target.checked).then(setReminder, fail)}
              />
              {t("settings.reminders")}
            </label>
            <p id="reminder-help" className="text-xs text-(--ink-soft)">
              {t(reminder && !reminder.supported ? "settings.remindersUnsupported" : "settings.remindersHelp")}
            </p>
          </div>
        </AeroWindow>
      </div>

      <div className="space-y-5">
        <AeroWindow title={t("settings.data")} icon={<DatabaseBackup size={15} aria-hidden />} bodyClassName="space-y-3 p-4">
          <AeroButton variant="green" className="w-full" disabled={busy} onClick={() => void backup()}>
            {t("settings.backup", { ext: isDesktop ? ".zip" : ".json" })}
          </AeroButton>
          <AeroButton variant="white" className="w-full" disabled={busy || studying} onClick={pickRestore}>
            {t("settings.restore")}
          </AeroButton>
          {studying && <p className="text-xs font-bold">{t("settings.restoreBlocked")}</p>}
          <input
            ref={fileInput}
            type="file"
            accept={isDesktop ? ".zip" : ".json"}
            aria-label={t("settings.backupFile")}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setPending(file ? { name: file.name, source: file } : null);
              setNotice({});
              e.target.value = "";
            }}
          />
          {pending && (
            <div role="alertdialog" aria-label={t("settings.restoreConfirmLabel")} className="aero-inset space-y-2 p-3 text-sm">
              <p>
                {t("settings.restoreQuestion", { name: pending.name })}
              </p>
              <div className="flex gap-2">
                <AeroButton disabled={busy || studying} onClick={() => void restore(pending.source)}>{t("settings.restoreYes")}</AeroButton>
                <AeroButton variant="white" onClick={() => setPending(null)}>
                  {t("common.cancel")}
                </AeroButton>
              </div>
            </div>
          )}
          {busy && (
            <p role="status" className="text-sm font-bold">
              {t("settings.processing")}
            </p>
          )}
          {restored && (
            // Modal: eski arayüzden yeni verinin üstüne yazılmasın. Kapanınca her şey yeniden yüklenir.
            <dialog
              ref={(d) => {
                if (d && !d.open) d.showModal();
              }}
              onCancel={(e) => e.preventDefault()}
              onClose={() => window.location.reload()}
              className="aero-inset m-auto max-w-md space-y-2 p-4 text-sm font-bold backdrop:bg-black/40"
            >
              <p role="status">{restored.key ? t(restored.key, restored.params) : t("settings.processing")}</p>
              {missingNote(restored.missing)}
              {restored.key && <AeroButton onClick={() => window.location.reload()}>{t("settings.continue")}</AeroButton>}
            </dialog>
          )}
          {missingNote(notice.missing)}
          {(notice.key || notice.error) && (
            <p
              role={notice.error ? "alert" : "status"}
              className={`rounded border p-2 text-sm break-words ${notice.error ? "border-red-400 bg-red-100 text-red-900" : "border-green-500 bg-green-100 text-green-900"}`}
            >
              {notice.key ? t(notice.key, notice.params) : translateMessage(notice.error!)}
            </p>
          )}
          <p className="text-xs text-(--ink-soft)">{t("settings.privacy")}</p>
        </AeroWindow>

        <details className="aero-inset p-3 text-sm">
          <summary className="cursor-pointer font-bold">{t("settings.sysInfo")}</summary>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="font-bold">{t("settings.offline")}</dt>
            <dd>{t("settings.offlineYes")}</dd>
            <dt className="font-bold">{t("settings.database")}</dt>
            <dd>{t(!isDesktop ? "settings.dbBrowser" : !health ? "settings.dbChecking" : health.ok ? "settings.dbOk" : "settings.dbBad")}</dd>
            <dt className="font-bold">{t("settings.dataFolder")}</dt>
            <dd className="break-all">{paths?.base ? <bdi dir="ltr">{paths.base}</bdi> : t("settings.thisBrowser")}</dd>
            <dt className="font-bold">{t("settings.version")}</dt>
            <dd dir="ltr" className="rtl:text-right">Photudy v{version}</dd>
          </dl>
        </details>
      </div>
    </div>
  );
}
