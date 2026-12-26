import { useI18n } from "../../lib/i18n";
import { useState, type FormEvent } from "react";
import { ipc, type CardInput, type Deck, type Flashcard } from "../../lib/ipc";
import { useData } from "../../lib/useData";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import DeleteButton from "../planner/DeleteButton";
import { LANGUAGES, parseBulk, statusText } from "./meta";
import { speak } from "./speak";
import { fold } from "../../lib/text";

const EMPTY: CardInput = { front: "", back: "", frontLang: null, backLang: null };

export default function CardsView({ deck, onBack }: { deck: Deck; onBack: () => void }) {
  const { t } = useI18n();
  const { data: cards, error, run } = useData(() => ipc.listCards(deck.id), [deck.id], [] as Flashcard[]);
  const [form, setForm] = useState<CardInput>(EMPTY);
  const [editing, setEditing] = useState<number | null>(null);
  const [bulk, setBulk] = useState("");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");

  const reset = () => {
    setForm(EMPTY);
    setEditing(null);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => (editing === null ? ipc.createCard(deck.id, form) : ipc.updateCard(editing, form)))) reset();
  };
  const addBulk = async () => {
    const { items, bad } = parseBulk(bulk);
    if (bad.length) return setNote(t("cards.badLines", { lines: bad.join(", ") }));
    if (await run(() => ipc.bulkCreateCards(deck.id, items))) {
      setBulk("");
      setNote(t("cards.added", { n: items.length }));
    }
  };
  const shown = cards.filter((c) => fold(`${c.front} ${c.back}`).includes(fold(query.trim())));

  const langSelect = (key: "frontLang" | "backLang", label: string) => (
    <select className="aero-field" aria-label={label} value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value || null })}>
      <option value="">{key === "frontLang" ? t("cards.deckLang", { code: deck.language_code ?? t("deck.customBadge") }) : t("cards.auto")}</option>
      {LANGUAGES.map(([code]) => (
        <option key={code}>{code}</option>
      ))}
      {form[key] && !LANGUAGES.some(([c]) => c === form[key]) && <option>{form[key]}</option>}
    </select>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <AeroButton variant="white" onClick={onBack}>
        {t("cards.back")}
      </AeroButton>
      <div className="grid gap-4 md:grid-cols-2">
        <AeroWindow title={t(editing === null ? "cards.addCard" : "cards.editCard")}>
          <form onSubmit={(e) => void save(e)} className="flex flex-col gap-2">
            <textarea dir="auto" className="aero-field" aria-label={t("cards.front")} placeholder={t("cards.front")} required rows={2} value={form.front} onChange={(e) => setForm({ ...form, front: e.target.value })} />
            <textarea dir="auto" className="aero-field" aria-label={t("cards.backSide")} placeholder={t("cards.backSide")} required rows={2} value={form.back} onChange={(e) => setForm({ ...form, back: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              {langSelect("frontLang", t("cards.frontLang"))}
              {langSelect("backLang", t("cards.backLang"))}
            </div>
            <div className="flex justify-end gap-2">
              {editing !== null && (
                <AeroButton variant="white" onClick={reset}>
                  {t("common.cancel")}
                </AeroButton>
              )}
              <AeroButton type="submit" variant="green">
                {t(editing === null ? "common.add" : "common.save")}
              </AeroButton>
            </div>
          </form>
        </AeroWindow>
        <AeroWindow title={t("cards.bulkTitle")} bodyClassName="flex flex-col gap-2 p-4">
          <textarea dir="auto" className="aero-field flex-1" aria-label={t("cards.bulkLines")} placeholder={t("cards.bulkPh")} rows={5} value={bulk} onChange={(e) => setBulk(e.target.value)} />
          <AeroButton variant="green" className="self-end" disabled={!bulk.trim()} onClick={() => void addBulk()}>
            {t("cards.bulkAdd")}
          </AeroButton>
        </AeroWindow>
      </div>
      {(error || note) && (
        <p role="status" className="aero-inset p-2 text-xs font-bold">
          {error || note}
        </p>
      )}
      <AeroWindow title={t("cards.heading", { name: deck.name, count: cards.length })} bodyClassName="flex flex-col gap-2 p-3">
        <input dir="auto" className="aero-field w-60 self-end" type="search" aria-label={t("cards.search")} placeholder={t("cards.searchPh")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <ul className="flex flex-col gap-1.5">
          {shown.map((c) => (
            <li key={c.id} className="aero-inset flex flex-wrap items-center gap-2 p-2 text-sm">
              <button type="button" aria-label={t("cards.listenNamed", { name: c.front })} onClick={() => void speak(c.front, c.front_lang ?? deck.language_code).then(setNote)}>
                🔊
              </button>
              <b dir="auto" className="min-w-0 flex-1 break-words">{c.front}</b>
              <span dir="auto" className="min-w-0 flex-1 break-words">{c.back}</span>
              <span className="text-xs text-(--ink-soft)">{statusText(c.fsrs, c.due_at)}</span>
              <AeroButton
                variant="white"
                className="px-3! py-1! text-xs!"
                aria-label={t("common.editNamed", { name: c.front })}
                onClick={() => {
                  setEditing(c.id);
                  setForm({ front: c.front, back: c.back, frontLang: c.front_lang, backLang: c.back_lang });
                }}
              >
                {t("common.edit")}
              </AeroButton>
              <DeleteButton
                label={c.front}
                onConfirm={() => {
                  if (editing === c.id) reset();
                  void run(() => ipc.deleteCard(c.id));
                }}
              />
            </li>
          ))}
        </ul>
        {!shown.length && <p className="text-center text-sm">{t(cards.length ? "cards.noMatch" : "cards.emptyDeck")}</p>}
      </AeroWindow>
    </div>
  );
}
