import { translateMessage } from "../../lib/errors";
import { getLang, translate, useI18n, type Key } from "../../lib/i18n";
import { NodeSelection, Selection } from "@tiptap/pm/state";
import Highlight from "@tiptap/extension-highlight";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Highlighter, List, ListOrdered, NotebookPen, Table, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ipc, type NotebookPage } from "../../lib/ipc";
import AeroButton from "../aero/AeroButton";
import AeroWindow from "../aero/AeroWindow";
import FormulaPanel, { type Formula } from "./FormulaPanel";
import { BlockMath, InlineMath, type MathOptions } from "./math";

const chain = (e: Editor) => e.chain().focus();

type Label = Key | { text: string };
/** [etiket, açıklama, komut, etkin mi] */
const TOOLS: [Label, Key, (e: Editor) => void, ((e: Editor) => boolean)?, number?][] = [
  ...([1, 2, 3] as const).map(
    (level): (typeof TOOLS)[number] => [
      { text: `H${level}` },
      "tool.h",
      (e) => chain(e).toggleHeading({ level }).run(),
      (e) => e.isActive("heading", { level }),
      level,
    ],
  ),
  ["tool.boldIcon", "tool.bold", (e) => chain(e).toggleBold().run(), (e) => e.isActive("bold")],
  ["tool.italicIcon", "tool.italic", (e) => chain(e).toggleItalic().run(), (e) => e.isActive("italic")],
  [{ text: "A̲" }, "tool.underline", (e) => chain(e).toggleUnderline().run(), (e) => e.isActive("underline")],
  ["tool.highlightIcon", "tool.highlight", (e) => chain(e).toggleHighlight().run(), (e) => e.isActive("highlight")],
  ["tool.bulletIcon", "tool.bullet", (e) => chain(e).toggleBulletList().run(), (e) => e.isActive("bulletList")],
  ["tool.orderedIcon", "tool.ordered", (e) => chain(e).toggleOrderedList().run(), (e) => e.isActive("orderedList")],
  [{ text: "❝" }, "tool.quote", (e) => chain(e).toggleBlockquote().run(), (e) => e.isActive("blockquote")],
  [{ text: "</>" }, "tool.code", (e) => chain(e).toggleCodeBlock().run(), (e) => e.isActive("codeBlock")],
  ["tool.tableIcon", "tool.table", (e) => chain(e).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()],
  [{ text: "↶" }, "tool.undo", (e) => chain(e).undo().run()],
  [{ text: "↷" }, "tool.redo", (e) => chain(e).redo().run()],
];

/** Dar yerleşimde uzun etiketlerin yerine; araç çubuğu tek satıra sığsın. */
const ICONS: Partial<Record<Key, LucideIcon>> = { "tool.highlight": Highlighter, "tool.bullet": List, "tool.ordered": ListOrdered, "tool.table": Table };

const TABLE_TOOLS: [Key, (e: Editor) => void][] = [
  ["tool.addRow", (e) => chain(e).addRowAfter().run()],
  ["tool.addCol", (e) => chain(e).addColumnAfter().run()],
  ["tool.delRow", (e) => chain(e).deleteRow().run()],
  ["tool.delCol", (e) => chain(e).deleteColumn().run()],
  ["tool.delTable", (e) => chain(e).deleteTable().run()],
];

function parseDoc(json: string): JSONContent | undefined {
  const doc = JSON.parse(json);
  return doc.type ? doc : undefined; // '{}' = boş sayfa
}

const small = "px-2.5! py-1! text-xs!";
const STATUS = { saved: "notes.saved", saving: "notes.saving", error: "notes.saveError" } as const;

interface Props {
  page: NotebookPage;
  onSaved: () => void;
  /** Kitabın yanında: pencere çerçevesi yok, sembol paleti isteğe bağlı, yazı alanı kendi içinde kayar. */
  compact?: boolean;
}

export default function NoteEditor({ page, onSaved, compact = false }: Props) {
  const { t } = useI18n();
  const [title, setTitle] = useState(page.title);
  const [status, setStatus] = useState<keyof typeof STATUS>("saved");
  const [error, setError] = useState("");
  const [formula, setFormula] = useState<Formula | null>(null);
  const [symbols, setSymbols] = useState(false);
  const formulaKey = useRef(0);

  // Editör yok edilse de son hali yazılabilsin diye ref'te tutulur.
  const draft = useRef({ title: page.title, content: page.content_json, version: 0, saved: 0 });
  const timer = useRef<number>(undefined);
  const saved = useRef(onSaved);
  saved.current = onSaved;

  const flush = async () => {
    clearTimeout(timer.current);
    const { title, content, version, saved: done } = draft.current;
    if (version === done) return;
    try {
      await ipc.updateNotebookPage(page.id, title.trim() || translate(getLang(), "notes.untitled"), content);
      draft.current.saved = Math.max(draft.current.saved, version);
      if (draft.current.version === version) setStatus("saved");
      setError("");
      saved.current();
    } catch (e) {
      setStatus("error");
      setError(String(e));
    }
  };

  const touch = (change: { title?: string; content?: string }) => {
    Object.assign(draft.current, change, { version: draft.current.version + 1 });
    setStatus("saving");
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 600);
  };

  // Sayfa/sekme değişirken bekleyen kayıt yazılır.
  useEffect(() => () => void flush(), []);

  const onEdit: MathOptions["onEdit"] = (getPos, latex, block) => setFormula({ key: ++formulaKey.current, block, latex, getPos });
  const start = (block: boolean, seed?: string) => setFormula({ key: ++formulaKey.current, block, latex: "", seed });

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false }), // not içi dış bağlantı yok (çevrimdışı)
      Highlight,
      TableKit,
      Placeholder.configure({ placeholder: () => translate(getLang(), "notes.placeholder") }),
      InlineMath.configure({ onEdit }),
      BlockMath.configure({ onEdit }),
    ],
    content: parseDoc(page.content_json),
    injectCSS: false, // CSP; gerekli ProseMirror stilleri index.css içinde
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { "aria-label": t("notes.content"), dir: "auto" } },
    onUpdate: ({ editor }) => touch({ content: JSON.stringify(editor.getJSON()) }),
  });

  const apply = (latex: string) => {
    if (!editor || !formula) return;
    const value = latex.trim();
    const type = formula.block ? "blockMath" : "inlineMath";
    if (formula.getPos) {
      const pos = formula.getPos();
      const node = pos === undefined ? null : editor.state.doc.nodeAt(pos);
      if (pos !== undefined && node?.type.name === type) {
        editor.commands.command(({ tr }) => {
          if (value) {
            tr.setNodeMarkup(pos, undefined, { latex: value });
            // Düğüm seçili kalırsa yazılan ilk harf formülü ezer: imleci arkasına al.
            tr.setSelection(Selection.near(tr.doc.resolve(pos + node.nodeSize), 1));
          } else tr.delete(pos, pos + node.nodeSize);
          return true;
        });
      }
    } else if (value) {
      const node = { type, attrs: { latex: value } };
      // Blok formülden sonra boş paragraf: imleç oraya gider, sonraki komut formülü ezmez.
      const content = formula.block ? [node, { type: "paragraph" }] : node;
      const { selection } = editor.state;
      // Seçili bir formülün üstüne yazma; arkasına ekle.
      if (selection instanceof NodeSelection) chain(editor).insertContentAt(selection.to, content).run();
      else chain(editor).insertContent(content).run();
    }
    setFormula(null);
    editor.commands.focus();
  };

  const button = compact ? "px-2! py-0.5! text-xs!" : small;
  const body = (
    <>
      <div className="flex items-center gap-2">
        <input
          dir="auto"
          className={`aero-field flex-1 font-bold ${compact ? "py-0.5! text-sm!" : "text-lg!"}`}
          aria-label={t("notes.pageTitle")}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            touch({ title: e.target.value });
          }}
        />
        <span role="status" className={`text-xs font-bold ${status === "error" ? "text-red-600" : "text-(--ink-soft)"}`}>
          {t(STATUS[status])}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-xs font-bold text-red-600">
          {translateMessage(error)}
        </p>
      )}
      {editor && (
        <>
          <div role="toolbar" aria-label={t("notes.formatting")} className="flex flex-wrap gap-1">
            {TOOLS.map(([icon, key, command, active, level]) => {
              const Icon = compact && ICONS[key];
              return (
                <AeroButton
                  key={level ?? key}
                  title={t(key, { level: level ?? 0 })}
                  aria-label={t(key, { level: level ?? 0 })}
                  aria-pressed={active?.(editor)}
                  variant={active?.(editor) ? "blue" : "white"}
                  className={button}
                  onClick={() => command(editor)}
                >
                  {Icon ? <Icon size={14} aria-hidden /> : typeof icon === "string" ? t(icon) : icon.text}
                </AeroButton>
              );
            })}
            <AeroButton variant="green" className={button} title={t("notes.inlineFormula")} aria-label={t("notes.inlineFormula")} onClick={() => start(false)}>
              {compact ? "$x$" : t("notes.inlineFormula")}
            </AeroButton>
            <AeroButton variant="green" className={button} title={t("notes.blockFormula")} aria-label={t("notes.blockFormula")} onClick={() => start(true)}>
              {compact ? "$$x$$" : t("notes.blockFormula")}
            </AeroButton>
            {compact && (
              <AeroButton variant={symbols ? "blue" : "white"} aria-pressed={symbols} className={button} title={t("notes.symbols")} aria-label={t("notes.symbols")} onClick={() => setSymbols(!symbols)}>
                ∑
              </AeroButton>
            )}
          </div>
          {editor.isActive("table") && (
            <div role="toolbar" aria-label={t("notes.table")} className="flex flex-wrap gap-1">
              {TABLE_TOOLS.map(([text, command]) => (
                <AeroButton key={text} variant="white" className={button} onClick={() => command(editor)}>
                  {t(text)}
                </AeroButton>
              ))}
            </div>
          )}
          {(!compact || symbols || formula) && (
            <div className={compact ? "max-h-3/5 shrink-0 overflow-y-auto" : undefined}>
              <FormulaPanel formula={formula} onStart={(seed) => start(false, seed)} onApply={apply} onCancel={() => setFormula(null)} />
            </div>
          )}
          <EditorContent editor={editor} className={`note-doc aero-inset ${compact ? "note-doc-fill px-3 py-1" : "p-4"}`} />
        </>
      )}
    </>
  );

  return compact ? (
    body
  ) : (
    <AeroWindow title={t("notes.editor")} icon={<NotebookPen size={15} aria-hidden />} bodyClassName="flex flex-col gap-2 p-3">
      {body}
    </AeroWindow>
  );
}
