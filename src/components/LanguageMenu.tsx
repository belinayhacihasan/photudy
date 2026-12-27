import { useI18n, UI_LANGS, type UiLang } from "../lib/i18n";
import { Check, ChevronDown, Globe } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

/** Dil menüsü (üst bar; `field`: Ayarlar'da alan görünümü): her dil kendi adı ve bayrağıyla. Oklar ve ilk harf gezer, Enter/Boşluk seçer, Escape kapatır. */
export default function LanguageMenu({ field = false }: { field?: boolean }) {
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const current = UI_LANGS.find((l) => l.id === lang)!;
  const label = t("top.language", { name: current.name });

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
    else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Harf: adı (satırdaki son parça, önünde bayrak var) o harfle başlayan bir sonraki dil (aynı harf tekrar basılınca sıradaki).
      e.preventDefault();
      const after = [...items.slice(at + 1), ...items.slice(0, at + 1)];
      after.find((x) => x.lastChild!.textContent![0].localeCompare(e.key, "en", { sensitivity: "base" }) === 0)?.focus();
    }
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
        className={field ? "aero-field flex items-center gap-2 font-bold" : "gel gel-navy flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold uppercase"}
      >
        {field ? (
          <>
            <span aria-hidden className="text-base leading-none">{current.flag}</span>
            {current.name}
            <ChevronDown size={14} aria-hidden />
          </>
        ) : (
          <>
            <Globe size={13} aria-hidden />
            {lang}
          </>
        )}
      </button>
      {open && (
        <div role="menu" aria-label={t("settings.language")} className={`aero-window absolute ${field ? "start-0" : "end-0"} top-full mt-1.5 w-max min-w-44 p-1!`}>
          <div
            className="aero-body flex flex-col overflow-y-auto bg-[#f6fbff]! py-1 dark:bg-[#0c1e38]!"
            // Pencerenin altına kadar; gerisi kayar.
            ref={(el) => {
              if (el) el.style.maxHeight = `${window.innerHeight - el.getBoundingClientRect().top - 12}px`;
            }}
          >
            {UI_LANGS.map(({ id, name, flag, tag }) => (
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
                <span aria-hidden className="text-base leading-none">{flag}</span>
                {name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
