import { useI18n, UI_LANGS, type UiLang } from "../lib/i18n";
import { Check, Globe } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

/** Üst bardaki dil menüsü: her dil kendi adıyla. Oklar gezer, Enter/Boşluk seçer, Escape kapatır. */
export default function LanguageMenu() {
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const label = t("top.language", { name: UI_LANGS.find((l) => l.id === lang)!.name });

  useEffect(() => {
    if (!open) return;
    box.current!.querySelector<HTMLElement>("[aria-checked=true]")!.focus();
    const outside = (e: PointerEvent) => !box.current!.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current!.focus();
  };
  const choose = (id: UiLang) => {
    setLang(id);
    close();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key !== "ArrowDown") return;
      e.preventDefault();
      return setOpen(true);
    }
    e.stopPropagation(); // kart/kitap kısayolları menüdeyken çalışmasın
    const items = [...box.current!.querySelectorAll<HTMLElement>("[role=menuitemradio]")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[e.key];
    if (next !== undefined) {
      e.preventDefault();
      items.at(next % items.length)!.focus();
    } else if (e.key === "Escape") close();
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div ref={box} className="relative shrink-0" onKeyDown={onKeyDown} onKeyUp={(e) => open && e.stopPropagation()}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen(!open)}
        className="gel gel-navy flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold uppercase"
      >
        <Globe size={13} aria-hidden />
        {lang}
      </button>
      {open && (
        <div role="menu" aria-label={t("settings.language")} className="aero-window absolute end-0 top-full mt-1.5 w-max min-w-44 p-1!">
          <div className="aero-body flex flex-col py-1">
            {UI_LANGS.map(({ id, name, tag }) => (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={id === lang}
                lang={tag}
                tabIndex={-1}
                onClick={() => choose(id)}
                className="flex items-center gap-2 px-3 py-1 text-start text-sm font-bold -outline-offset-2! hover:bg-(--stripe) focus:bg-(--stripe) aria-checked:text-(--accent)"
              >
                <Check size={14} aria-hidden className={id === lang ? "" : "invisible"} />
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
