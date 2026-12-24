import { getLang, translate } from "../../lib/i18n";
import { mergeAttributes, Node } from "@tiptap/core";
import katex from "katex";
import "katex/dist/katex.min.css"; // fontlar Vite ile lokal paketlenir

/** MathLive boş yuvaları KaTeX'te kutu olarak görünür. */
export function renderMath(el: HTMLElement, latex: string, displayMode: boolean) {
  katex.render(latex, el, { displayMode, throwOnError: false, macros: { "\\placeholder": "{\\square}" } });
}

export interface MathOptions {
  onEdit: (getPos: () => number | undefined, latex: string, block: boolean) => void;
}

function mathNode(name: "inlineMath" | "blockMath") {
  const block = name === "blockMath";
  const tag = block ? "div" : "span";
  return Node.create<MathOptions>({
    name,
    group: block ? "block" : "inline",
    inline: !block,
    atom: true,
    addOptions: () => ({ onEdit: () => {} }),
    addAttributes: () => ({
      latex: {
        default: "",
        parseHTML: (el: HTMLElement) => el.getAttribute("data-latex"),
        renderHTML: (attrs: Record<string, unknown>) => ({ "data-latex": attrs.latex }),
      },
    }),
    parseHTML: () => [{ tag: `${tag}[data-type="${name}"]` }],
    renderHTML: ({ HTMLAttributes }) => [tag, mergeAttributes(HTMLAttributes, { "data-type": name })],
    renderText: ({ node }) => (block ? `$$${node.attrs.latex}$$` : `$${node.attrs.latex}$`),
    addNodeView() {
      return ({ node, getPos }) => {
        let latex: string = node.attrs.latex;
        const dom = document.createElement(tag);
        dom.className = "math-node";
        dom.title = translate(getLang(), "notes.editFormulaTitle");
        renderMath(dom, latex, block);
        dom.addEventListener("click", () => this.options.onEdit(getPos, latex, block));
        return {
          dom,
          // Tıklamayı ProseMirror'a bırakma: düğümü seçip `click` olayını yutuyor.
          stopEvent: () => true,
          update: (next) => {
            if (next.type.name !== name) return false;
            latex = next.attrs.latex;
            renderMath(dom, latex, block);
            return true;
          },
        };
      };
    },
  });
}

export const InlineMath = mathNode("inlineMath");
export const BlockMath = mathNode("blockMath");
