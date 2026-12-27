import { useI18n } from "../../lib/i18n";
import { useState } from "react";
import { ipc, isDesktop, type TtsStatus } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import { LANGUAGES } from "./meta";
import Modal from "./Modal";
import { speak } from "./speak";

const SAMPLES: Record<string, string> = {
  "de-DE": "das Wasser",
  "en-US": "the water",
  "tr-TR": "su",
  "fr-FR": "l'eau",
  "es-ES": "el agua",
  "ja-JP": "水",
  "zh-CN": "水",
  "hi-IN": "पानी",
  "ar": "ماء",
  "pt-BR": "a água",
  "ru-RU": "вода",
  "sv-SE": "vattnet",
  "bn-BD": "পানি",
  "ur-PK": "پانی",
  "id-ID": "air",
  "vi-VN": "nước",
  "ko-KR": "물",
  "fa-IR": "آب",
  "it-IT": "l'acqua",
  "th-TH": "น้ำ",
  "pl-PL": "woda",
  "ms-MY": "air",
  "af-ZA": "die water",
  "ro-RO": "apa",
  "sr-RS": "вода",
  "he-IL": "מים",
  "hu-HU": "a víz",
  "hy-AM": "ջուր",
  "el-GR": "το νερό",
};

export default function TtsModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { data: status, error, run } = useData(() => ipc.getTtsStatus(), [], null as TtsStatus | null);
  const [lang, setLang] = useState("de-DE");
  const [text, setText] = useState(SAMPLES["de-DE"]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const importFiles = async (files: File[]) => {
    setBusy(true);
    await run(async () => {
      for (const file of files) await ipc.importTtsModel(file.name, new Uint8Array(await file.arrayBuffer()));
    });
    setBusy(false);
  };

  return (
    <Modal title={t("tts.title")} onClose={onClose}>
      <div className="flex flex-col gap-3 text-xs">
        <dl className="aero-inset grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 p-3">
          <dt className="font-bold">Piper</dt>
          <dd className="break-all">{status?.piper_path ? `✅ ${status.piper_path}` : `❌ ${t("tts.notFound")}`}</dd>
          <dt className="font-bold">espeak</dt>
          <dd className="break-all">{status?.espeak_path ? `✅ ${status.espeak_path}` : `❌ ${t("tts.notFound")}`}</dd>
          <dt className="font-bold">{t("tts.modelFolder")}</dt>
          <dd className="break-all">{status?.models_dir ? <bdi dir="ltr">{status.models_dir}</bdi> : t("tts.desktopOnly")}</dd>
        </dl>
        <section>
          <h3 className="mb-1 font-bold">{t("tts.models")}</h3>
          {status?.models.length ? (
            <ul className="aero-inset p-2">
              {status.models.map((m) => (
                <li key={m.file} className="break-all">
                  <b>{m.lang_code}</b> — {m.file} {m.has_config ? "✅" : `⚠️ ${t("tts.missingConfig")}`}
                </li>
              ))}
            </ul>
          ) : (
            <p>{t("tts.noModels")}</p>
          )}
        </section>
        <label className="flex flex-col gap-1 font-bold">
          {t("tts.import")}
          <input
            className="aero-field"
            type="file"
            multiple
            accept=".onnx,.json"
            disabled={!isDesktop || busy}
            onChange={(e) => {
              void importFiles([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        {busy && <p role="status">{t("tts.copying")}</p>}
        <div className="flex flex-wrap gap-2">
          <select
            className="aero-field"
            aria-label={t("tts.testLang")}
            value={lang}
            onChange={(e) => {
              setLang(e.target.value);
              setText(SAMPLES[e.target.value] ?? "");
            }}
          >
            {LANGUAGES.map(([code]) => (
              <option key={code}>{code}</option>
            ))}
          </select>
          <input dir="auto" className="aero-field flex-1" aria-label={t("tts.testText")} value={text} onChange={(e) => setText(e.target.value)} />
          <AeroButton className="px-3! py-1! text-xs!" disabled={!text.trim()} onClick={() => void speak(text, lang).then(setNote)}>
            {t("common.listen")}
          </AeroButton>
        </div>
        {(error || note) && (
          <p role="status" className="font-bold">
            {error || note}
          </p>
        )}
        <AeroButton variant="white" className="self-end" onClick={onClose}>
          {t("common.close")}
        </AeroButton>
      </div>
    </Modal>
  );
}
