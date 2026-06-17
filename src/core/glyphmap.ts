/**
 * Unicode → LaTeX glyph map.
 *
 * PDF.js decodes most CM/AMS glyphs to Unicode (√, −, ∈, α, ≤, …). To produce
 * MathPix-Markdown / LaTeX we translate those code points back to the LaTeX
 * command that renders them. Letters and digits pass through unchanged (in math
 * mode a CMMI "x" is simply `x`).
 *
 * Contributors can extend this table; it is the single source of truth for
 * symbol translation shared by every algorithm.
 */

/** Math-mode symbol translations (used inside `$...$`). */
export const UNICODE_TO_LATEX: Record<string, string> = {
  // Operators & relations
  "−": "-", // U+2212 minus
  "–": "-",
  "—": "-",
  "×": "\\times",
  "·": "\\cdot",
  "∙": "\\cdot",
  "÷": "\\div",
  "±": "\\pm",
  "∓": "\\mp",
  "∗": "\\ast",
  "⋆": "\\star",
  "∘": "\\circ",
  "≤": "\\leq",
  "≥": "\\geq",
  "≠": "\\neq",
  "≈": "\\approx",
  "≅": "\\cong",
  "≡": "\\equiv",
  "∼": "\\sim",
  "≃": "\\simeq",
  "∝": "\\propto",
  "≪": "\\ll",
  "≫": "\\gg",
  "≐": "\\doteq",
  "⩽": "\\leqslant",
  "⩾": "\\geqslant",
  // Arrows
  "→": "\\to",
  "←": "\\leftarrow",
  "↔": "\\leftrightarrow",
  "⇒": "\\Rightarrow",
  "⇐": "\\Leftarrow",
  "⇔": "\\Leftrightarrow",
  "↦": "\\mapsto",
  "⟶": "\\longrightarrow",
  // Set theory & logic
  "∈": "\\in",
  "∉": "\\notin",
  "∋": "\\ni",
  "⊂": "\\subset",
  "⊆": "\\subseteq",
  "⊃": "\\supset",
  "⊇": "\\supseteq",
  "∪": "\\cup",
  "∩": "\\cap",
  "∅": "\\emptyset",
  "∖": "\\setminus",
  "∀": "\\forall",
  "∃": "\\exists",
  "∄": "\\nexists",
  "¬": "\\neg",
  "∧": "\\wedge",
  "∨": "\\vee",
  "⊕": "\\oplus",
  "⊗": "\\otimes",
  "∣": "\\mid",
  "|": "\\mid",
  "∥": "\\parallel",
  "{": "\\{",
  "}": "\\}",
  "⟦": "\\llbracket",
  "⟧": "\\rrbracket",
  // Big operators & calculus
  "∑": "\\sum",
  "∏": "\\prod",
  "∐": "\\coprod",
  "∫": "\\int",
  "∬": "\\iint",
  "∮": "\\oint",
  "√": "\\sqrt",
  "∂": "\\partial",
  "∇": "\\nabla",
  "∞": "\\infty",
  "∆": "\\Delta",
  "⋃": "\\bigcup",
  "⋂": "\\bigcap",
  // Dots & misc
  "…": "\\ldots",
  "⋯": "\\cdots",
  "⋮": "\\vdots",
  "⋱": "\\ddots",
  "′": "'",
  "″": "''",
  "∠": "\\angle",
  "△": "\\triangle",
  "□": "\\square",
  "◦": "\\circ",
  "°": "^{\\circ}",
  "‰": "\\permil",
  "ℵ": "\\aleph",
  "ℓ": "\\ell",
  "ħ": "\\hbar",
  "∴": "\\therefore",
  "∵": "\\because",
  "⊥": "\\perp",
  "⌊": "\\lfloor",
  "⌋": "\\rfloor",
  "⌈": "\\lceil",
  "⌉": "\\rceil",
  "〈": "\\langle",
  "〉": "\\rangle",
  "⟨": "\\langle",
  "⟩": "\\rangle",
  // Blackboard / common sets (AMS)
  "ℝ": "\\mathbb{R}",
  "ℕ": "\\mathbb{N}",
  "ℤ": "\\mathbb{Z}",
  "ℚ": "\\mathbb{Q}",
  "ℂ": "\\mathbb{C}",
  "ℙ": "\\mathbb{P}",
  "ℍ": "\\mathbb{H}",
  // Greek lowercase
  "α": "\\alpha",
  "β": "\\beta",
  "γ": "\\gamma",
  "δ": "\\delta",
  "ε": "\\varepsilon",
  "ϵ": "\\epsilon",
  "ζ": "\\zeta",
  "η": "\\eta",
  "θ": "\\theta",
  "ϑ": "\\vartheta",
  "ι": "\\iota",
  "κ": "\\kappa",
  "λ": "\\lambda",
  "μ": "\\mu",
  "ν": "\\nu",
  "ξ": "\\xi",
  "π": "\\pi",
  "ϖ": "\\varpi",
  "ρ": "\\rho",
  "ϱ": "\\varrho",
  "σ": "\\sigma",
  "ς": "\\varsigma",
  "τ": "\\tau",
  "υ": "\\upsilon",
  "φ": "\\varphi",
  "ϕ": "\\phi",
  "χ": "\\chi",
  "ψ": "\\psi",
  "ω": "\\omega",
  // Greek uppercase
  "Γ": "\\Gamma",
  "Δ": "\\Delta",
  "Θ": "\\Theta",
  "Λ": "\\Lambda",
  "Ξ": "\\Xi",
  "Π": "\\Pi",
  "Σ": "\\Sigma",
  "Υ": "\\Upsilon",
  "Φ": "\\Phi",
  "Ψ": "\\Psi",
  "Ω": "\\Omega",
};

/** Characters that must be escaped when emitted as literal text in math mode. */
const MATH_ESCAPE: Record<string, string> = {
  "%": "\\%",
  "&": "\\&",
  "#": "\\#",
  $: "\\$",
  _: "\\_",
};

/**
 * Translate a single decoded glyph string (one PDF.js token) into LaTeX-safe
 * math content. Multi-character tokens (PDF.js merges runs like "1296") are
 * translated char-by-char.
 */
export function glyphToLatex(text: string): string {
  let out = "";
  for (const ch of text) {
    if (UNICODE_TO_LATEX[ch] !== undefined) {
      const tex = UNICODE_TO_LATEX[ch];
      // Add a trailing space after control words so "\alpha x" doesn't glue.
      out += /\\[a-zA-Z]+$/.test(tex) ? tex + " " : tex;
    } else if (MATH_ESCAPE[ch] !== undefined) {
      out += MATH_ESCAPE[ch];
    } else {
      out += ch;
    }
  }
  return out;
}

/** True if a glyph is a math symbol we recognize (drives math-region detection). */
export function isKnownMathSymbol(ch: string): boolean {
  return UNICODE_TO_LATEX[ch] !== undefined;
}

/** Detect the most common named functions so we emit `\sin` not `s i n`. */
export const FUNCTION_NAMES = new Set([
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "log",
  "ln",
  "exp",
  "lim",
  "max",
  "min",
  "sup",
  "inf",
  "gcd",
  "det",
  "dim",
  "ker",
  "deg",
  "arg",
  "mod",
]);
