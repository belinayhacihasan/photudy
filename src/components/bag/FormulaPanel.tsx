import { useI18n } from "../../lib/i18n";
import { MathfieldElement } from "mathlive";
import { useEffect, useRef, useState } from "react";
import AeroButton from "../aero/AeroButton";
import { renderMath } from "./math";
import { SYMBOL_GROUPS } from "./symbols";

// Fontlar KaTeX CSS'inden gelir; MathLive'ın çalışma anında dosya/ses indirmesi kapalı.
MathfieldElement.fontsDirectory = null;
MathfieldElement.soundsDirectory = null;

export interface Formula {
  /** Yeni kutu = yeni anahtar. */
  key: number;
  block: boolean;
  latex: string;
  /** Yeni formülde paletten gelen ilk sembol. */
  seed?: string;
  /** Var olan düğümü düzenlerken. */
  getPos?: () => number | undefined;
}

interface Props {
  formula: Formula | null;
  onStart: (seed: string) => void;
  onApply: (latex: string) => void;
  onCancel: () => void;
}

const small = "px-3! py-1! text-xs!";

function Tex({ latex, block = false }: { latex: string; block?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (ref.current) renderMath(ref.current, latex, block);
  }, [latex, block]);
  return <span ref={ref} />;
}

export default function FormulaPanel({ formula, onStart, onApply, onCancel }: Props) {
  const { t } = useI18n();
  const [group, setGroup] = useState(0);
  const [latex, setLatex] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const field = useRef<MathfieldElement | null>(null);
  // Enter dinleyicisi güncel `latex`/`onApply` görsün.
  const apply = useRef(() => {});
  apply.current = () => onApply(latex);

  useEffect(() => {
    if (!formula) return;
    const mf = new MathfieldElement();
    mf.setAttribute("aria-label", t("formula.box"));
    host.current!.replaceChildren(mf);
    mf.mathVirtualKeyboardPolicy = "manual";
    mf.menuItems = [];
    mf.value = formula.latex;
    if (formula.seed) mf.insert(formula.seed);
    const sync = () => setLatex(mf.getValue("latex-expanded"));
    mf.addEventListener("input", sync);
    mf.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        apply.current();
      }
      if (e.key === "Escape") onCancel();
    });
    sync();
    field.current = mf;
    mf.focus();
    return () => {
      field.current = null;
      mf.remove();
    };
  }, [formula?.key]);

  const pick = (insert: string) => {
    const mf = field.current;
    if (!mf) return onStart(insert);
    mf.insert(insert);
    setLatex(mf.getValue("latex-expanded"));
    mf.focus();
  };

  return (
    <div className="aero-inset space-y-2 p-2">
      <div role="tablist" aria-label={t("formula.categories")} className="flex flex-wrap gap-1">
        {SYMBOL_GROUPS.map((g, i) => (
          <AeroButton key={g.name} role="tab" aria-selected={group === i} variant={group === i ? "blue" : "white"} className={small} onClick={() => setGroup(i)}>
            {t(`symbols.${g.name}`)}
          </AeroButton>
        ))}
      </div>
      <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
        {SYMBOL_GROUPS[group].items.map(([label, insert]) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={label}
            className="gel gel-white grid min-h-9 min-w-10 place-items-center rounded-md! px-2 py-1 text-sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(insert)}
          >
            <Tex latex={label} />
          </button>
        ))}
      </div>

      {formula && (
        <div className="space-y-2 border-t border-(--line) pt-2">
          <p className="text-xs font-bold text-(--accent)">
            {t(formula.getPos ? "formula.edit" : "formula.new")} · {t(formula.block ? "formula.block" : "formula.inline")}
          </p>
          <div ref={host} />
          <textarea
            dir="ltr"
            className="aero-field w-full font-mono"
            rows={2}
            aria-label={t("formula.source")}
            placeholder="LaTeX"
            value={latex}
            onChange={(e) => {
              setLatex(e.target.value);
              field.current?.setValue(e.target.value, { silenceNotifications: true });
            }}
          />
          <div aria-label={t("formula.preview")} className="aero-inset min-h-12 overflow-x-auto p-2 text-center">
            <Tex latex={latex} block={formula.block} />
          </div>
          <div className="flex justify-end gap-2">
            <AeroButton variant="white" className={small} onClick={onCancel}>
              {t("common.cancel")}
            </AeroButton>
            {/* Boş bırakılan var olan formül silinir. */}
            <AeroButton variant="green" className={small} onClick={() => onApply(latex)}>
              {t(formula.getPos ? "formula.update" : "formula.insert")}
            </AeroButton>
          </div>
        </div>
      )}
    </div>
  );
}
