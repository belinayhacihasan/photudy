import { useI18n } from "../lib/i18n";
import { Atom, Moon, Sun } from "lucide-react";
import type { Theme } from "../lib/theme";
import { SECTIONS } from "../sections";
import LanguageMenu from "./LanguageMenu";

interface Props {
  active: string;
  onSelect: (id: string) => void;
  theme: Theme;
  onToggleTheme: () => void;
}

export default function TopBar({ active, onSelect, theme, onToggleTheme }: Props) {
  const { t } = useI18n();
  const themeLabel = t(theme === "dark" ? "top.toLight" : "top.toDark");
  return (
    <header className="aero-bar relative z-30 flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2 min-[1140px]:flex-nowrap">
      <div className="flex shrink-0 items-center gap-1.5 text-white [text-shadow:0_0_8px_rgb(200_235_255/0.9),0_1px_2px_#062a5c]">
        <Atom size={22} aria-hidden className="drop-shadow-[0_0_6px_#bfeaff]" />
        <span lang="en" className="font-serif text-lg font-bold italic tracking-wide">PHOTUDY</span>
      </div>
      {/* Dar pencerede sekmeler ikinci satıra iner; genişte tek satır: uzun dilde önce durum hapı kısalır. */}
      <nav className="order-last flex w-full flex-wrap justify-center gap-1 min-[1140px]:order-none min-[1140px]:w-auto min-[1140px]:flex-auto min-[1140px]:flex-nowrap">
        {SECTIONS.map(({ id }) => (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            aria-current={active === id ? "page" : undefined}
            className={`gel whitespace-nowrap px-2.5 py-1 text-xs ${active === id ? "gel-white" : "gel-glass"}`}
          >
            {t(`nav.${id}`)}
          </button>
        ))}
      </nav>
      <div className="ms-auto flex min-w-0 items-center gap-1.5">
        <button type="button" onClick={() => onSelect("settings")} title={t("top.status")} className="gel gel-navy min-w-0 truncate px-3 py-1 text-[11px]">
          {t("top.offline")}
        </button>
        <LanguageMenu />
        <button type="button" onClick={onToggleTheme} aria-label={themeLabel} title={themeLabel} className="gel gel-navy shrink-0 p-1.5">
          {theme === "dark" ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}
        </button>
      </div>
    </header>
  );
}
