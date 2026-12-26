import { translateMessage } from "../../lib/errors";
import { useI18n } from "../../lib/i18n";
import { useState, type FormEvent } from "react";
import type { Deck, DeckInput } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import { LANGUAGES, languageName, THEMES } from "./meta";
import Modal from "./Modal";

interface Props {
  deck?: Deck;
  onSave: (input: DeckInput) => Promise<unknown>;
  onClose: () => void;
}

export default function DeckModal({ deck, onSave, onClose }: Props) {
  const { t } = useI18n();
  const initialLang = deck ? (deck.language_code ?? "") : "de-DE";
  const [input, setInput] = useState<DeckInput>({
    name: deck?.name ?? "",
    description: deck?.description ?? "",
    languageCode: initialLang,
    cardTheme: deck?.card_theme ?? "classic-cream",
  });
  const [custom, setCustom] = useState(!LANGUAGES.some(([c]) => c === initialLang));
  const [error, setError] = useState("");
  const set = (patch: Partial<DeckInput>) => setInput((i) => ({ ...i, ...patch }));
  const label = "flex flex-col gap-1 text-xs font-bold";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await onSave({ ...input, languageCode: input.languageCode?.trim() || null });
      onClose();
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <Modal title={t(deck ? "deck.edit" : "deck.new")} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
        <label className={label}>
          {t("deck.name")}
          <input dir="auto" className="aero-field" required value={input.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className={label}>
          {t("deck.description")}
          <input dir="auto" className="aero-field" value={input.description} onChange={(e) => set({ description: e.target.value })} />
        </label>
        <label className={label}>
          {t("deck.language")}
          <select
            className="aero-field"
            value={custom ? "custom" : (input.languageCode ?? "")}
            onChange={(e) => {
              setCustom(e.target.value === "custom");
              set({ languageCode: e.target.value === "custom" ? "" : e.target.value });
            }}
          >
            {LANGUAGES.map(([code, flag]) => (
              <option key={code} value={code}>
                {flag} {languageName(code)} ({code})
              </option>
            ))}
            <option value="custom">{t("deck.custom")}</option>
          </select>
        </label>
        {custom && (
          <label className={label}>
            {t("deck.customCode")}
            <input dir="ltr" className="aero-field" placeholder="it-IT" pattern="[A-Za-z0-9\-]{0,20}" value={input.languageCode ?? ""} onChange={(e) => set({ languageCode: e.target.value })} />
          </label>
        )}
        <fieldset className="text-xs font-bold">
          <legend className="mb-1">{t("deck.theme")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {THEMES.map((id) => (
              <label key={id} className="cursor-pointer">
                <input type="radio" name="theme" className="peer sr-only" checked={input.cardTheme === id} onChange={() => set({ cardTheme: id })} />
                <span className={`paper paper-${id} flex h-16 items-center justify-center peer-checked:ring-4 peer-checked:ring-amber-400 peer-focus-visible:outline-2`}>{t(`theme.${id}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="text-xs font-bold text-red-600">
            {translateMessage(error)}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <AeroButton variant="white" onClick={onClose}>
            {t("common.cancel")}
          </AeroButton>
          <AeroButton type="submit" variant="green">
            {t("common.save")}
          </AeroButton>
        </div>
      </form>
    </Modal>
  );
}
