/** [palette'de görünen, eklenen LaTeX]. `#?` = MathLive boş yuvası. */
type Item = [label: string, insert: string];

const same = (list: string): Item[] => list.split(" ").map((s) => [s, s]);

export const SYMBOL_GROUPS: { name: "calculus" | "algebra" | "greek" | "sets" | "vector"; items: Item[] }[] = [
  {
    name: "calculus",
    items: [
      ["\\int", "\\int"],
      ["\\int_a^b", "\\int_{#?}^{#?}"],
      ...same("\\iint \\iiint \\oint"),
      ["\\lim_{x\\to\\infty}", "\\lim_{x\\to\\infty}"],
      ["\\frac{d}{dx}", "\\frac{d}{dx}"],
      ["\\frac{\\partial}{\\partial x}", "\\frac{\\partial}{\\partial x}"],
      ["\\nabla", "\\nabla"],
      ["\\sum_{i=1}^n", "\\sum_{i=1}^{n}"],
      ["\\prod_{i=1}^n", "\\prod_{i=1}^{n}"],
      ["\\infty", "\\infty"],
    ],
  },
  {
    name: "algebra",
    items: [
      ["\\frac{a}{b}", "\\frac{#?}{#?}"],
      ["\\sqrt{x}", "\\sqrt{#?}"],
      ["\\sqrt[n]{x}", "\\sqrt[#?]{#?}"],
      ["x^n", "#@^{#?}"],
      ["x_i", "#@_{#?}"],
      ["\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}", "\\begin{pmatrix}#?&#?\\\\#?&#?\\end{pmatrix}"],
      ["3\\times3", "\\begin{pmatrix}#?&#?&#?\\\\#?&#?&#?\\\\#?&#?&#?\\end{pmatrix}"],
      ["\\det", "\\det"],
      ["\\begin{cases}x\\\\y\\end{cases}", "\\begin{cases}#?&#?\\\\#?&#?\\end{cases}"],
      ["|x|", "\\left|#?\\right|"],
    ],
  },
  {
    name: "greek",
    items: same(
      "\\alpha \\beta \\gamma \\delta \\varepsilon \\theta \\lambda \\mu \\pi \\rho \\sigma \\tau \\phi \\psi \\omega \\Delta \\Sigma \\Omega \\Pi \\Phi \\Psi",
    ),
  },
  {
    name: "sets",
    items: same(
      "\\forall \\exists \\in \\notin \\subset \\subseteq \\cup \\cap \\emptyset \\mathbb{R} \\mathbb{N} \\mathbb{Z} \\mathbb{C} \\Rightarrow \\Leftrightarrow \\land \\lor \\neg \\approx \\neq \\leq \\geq \\equiv",
    ),
  },
  {
    name: "vector",
    items: [["\\vec{v}", "\\vec{#?}"], ["\\hat{i}", "\\hat{#?}"], ...same("\\cdot \\times \\hbar \\rightarrow \\leftarrow \\leftrightarrow")],
  },
];
