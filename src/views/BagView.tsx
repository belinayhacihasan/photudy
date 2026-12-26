import { useI18n } from "../lib/i18n";
import { useState } from "react";
import AeroButton from "../components/aero/AeroButton";
import BooksSection from "../components/bag/BooksSection";
import NotebooksSection from "../components/bag/NotebooksSection";

const TABS = [
  ["books", "bag.tabBooks"],
  ["notebooks", "bag.tabNotebooks"],
] as const;

export default function BagView({ reading, onReading }: { reading: boolean; onReading: (on: boolean) => void }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("books");
  return (
    <div className={reading ? "h-full" : "mx-auto max-w-7xl space-y-4"}>
      <h1 className="sr-only">{t("bag.title")}</h1>
      {!reading && (
        <div role="tablist" aria-label={t("bag.sections")} className="flex justify-center gap-3">
          {TABS.map(([id, label]) => (
            <AeroButton key={id} role="tab" aria-selected={tab === id} variant={tab === id ? "blue" : "white"} className="px-10! py-3! text-lg!" onClick={() => setTab(id)}>
              {t(label)}
            </AeroButton>
          ))}
        </div>
      )}
      {tab === "books" ? <BooksSection onReading={onReading} /> : <NotebooksSection />}
    </div>
  );
}
