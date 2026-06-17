/**
 * Algorithm 3 — Structural (font-aware, recursive).
 *
 * Builds on the geometric segmentation but parses each math run with a
 * recursive descent that understands *nesting*, not just baseline shifts:
 *
 *  - Atomizes PDF.js' merged runs ("1296 = 36") into individual symbols so a
 *    radical can grab exactly its radicand and stop at the next relation.
 *  - Recursively reconstructs superscripts/subscripts, including simultaneous
 *    sub+superscript and nested scripts.
 *  - Groups radicands into `\sqrt{…}` (heuristic: radicand = the run after √ up
 *    to the next top-level relation; full vinculum geometry is a future upgrade).
 *  - Detects function names (sin, log, …) and translates symbols via the shared
 *    glyph map.
 *  - Promotes isolated, math-dominated lines to display math `$$…$$`.
 *
 * On the TZALOA benchmark this is the most faithful of the three, especially on
 * radicals, exponents and subscripts — the constructs Linear destroys.
 */
import type { ExtractionAlgorithm, ParsedDocument, ExtractionResult, Line, Page, Token } from "../core/types";
import { emitText, segmentLine } from "../core/reconstruct";
import { FUNCTION_NAMES, glyphToLatex, isKnownMathSymbol } from "../core/glyphmap";

const RELATIONS = new Set(["=", "<", ">", "≤", "≥", "≠", "≈", "≡", "→", "←", "↔", "⇒", "⇔", ":", "∈", "≃", "≅"]);

/** Split PDF.js' merged runs into atomic symbols with proportional x positions. */
function atomize(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (const tok of tokens) {
    if (tok.isSpace || tok.text.length <= 1) {
      out.push(tok);
      continue;
    }
    const pieces = tok.text.match(/[A-Za-zÀ-ÿ]+|[0-9]+|\s+|[^\sA-Za-zÀ-ÿ0-9]/g);
    if (!pieces || pieces.length <= 1) {
      out.push(tok);
      continue;
    }
    const per = tok.width / tok.text.length;
    let cx = tok.x;
    for (const p of pieces) {
      const w = per * p.length;
      out.push({ ...tok, text: p, x: cx, width: w, isSpace: /^\s+$/.test(p) });
      cx += w;
    }
  }
  return out;
}

const isRadical = (t: Token) => t.text.includes("√");
const isRelation = (t: Token) => [...t.text].some((c) => RELATIONS.has(c));

interface Ctx {
  baseline: number;
  size: number;
}

/** Render a flat run of tokens (already at one conceptual level) into LaTeX. */
function renderRun(tokens: Token[], ctx: Ctx): string {
  const toks = tokens.filter((t) => !t.isSpace);
  let out = "";
  let i = 0;
  let letterBuf: Token[] = [];

  const flushLetters = () => {
    if (!letterBuf.length) return;
    const word = letterBuf.map((t) => t.text).join("");
    if (FUNCTION_NAMES.has(word.toLowerCase())) out += `\\${word.toLowerCase()} `;
    else for (const t of letterBuf) out += glyphToLatex(t.text);
    letterBuf = [];
  };

  while (i < toks.length) {
    const tok = toks[i];

    // ── Radical: \sqrt{ radicand } ──────────────────────────────────────────
    if (isRadical(tok)) {
      flushLetters();
      let j = i + 1;
      const radicand: Token[] = [];
      while (j < toks.length) {
        const t = toks[j];
        // Stop at a top-level relation (= < > …) that lives on the radical's
        // own baseline — that's the end of the radicand.
        if (isRelation(t) && Math.abs(t.top - ctx.baseline) <= Math.max(1.2, ctx.size * 0.18)) break;
        radicand.push(t);
        j++;
      }
      out += `\\sqrt{${renderRun(radicand, ctx)}}`;
      i = j;
      continue;
    }

    // ── Script (super/subscript) groups ─────────────────────────────────────
    const dtop = tok.top - ctx.baseline;
    const smaller = tok.fontSize < ctx.size * 0.94;
    const thr = smaller ? 0.5 : ctx.size * 0.35;
    if (smaller && Math.abs(dtop) > thr) {
      flushLetters();
      const kind = dtop < 0 ? "^" : "_";
      const span: Token[] = [];
      const scriptTop = tok.top;
      let j = i;
      while (j < toks.length) {
        const t = toks[j];
        // Keep collecting while we stay near the script baseline and small.
        if (Math.abs(t.top - scriptTop) <= Math.max(1.2, ctx.size * 0.22) && t.fontSize < ctx.size * 0.98) {
          span.push(t);
          j++;
        } else break;
      }
      out += `${kind}{${renderRun(span, { baseline: scriptTop, size: span[0].fontSize })}}`;
      i = j;
      continue;
    }

    // ── Blackboard-bold letters (AMS MSBM): ℝ, ℕ, ℤ … decode as plain A–Z ────
    if (tok.fontClass === "amsSymbol" && /^[A-Z]$/.test(tok.text) && !isKnownMathSymbol(tok.text)) {
      flushLetters();
      out += `\\mathbb{${tok.text}}`;
      i++;
      continue;
    }

    // ── Plain body atom ─────────────────────────────────────────────────────
    if (/^[A-Za-zÀ-ÿ]$/.test(tok.text)) {
      letterBuf.push(tok);
    } else {
      flushLetters();
      out += glyphToLatex(tok.text);
    }
    i++;
  }
  flushLetters();
  return out;
}

function cleanMath(latex: string): string {
  return latex
    .replace(/\\cdot(\s*\\cdot)+/g, "\\cdots")
    .replace(/\.\s*\.(\s*\.)+/g, "\\ldots ")
    .replace(/\s+/g, " ")
    .replace(/\{\s+/g, "{")
    .replace(/\s+\}/g, "}")
    .replace(/\s*([+\-=])\s*/g, " $1 ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** A line is display math if a single math segment dominates it, it is set apart
 *  from the left text margin (TeX indents display equations), and it actually
 *  contains a relation/operator (so stray figure labels like "BDC" stay inline). */
function isDisplayMath(line: Line, segs: { kind: string; tokens: Token[] }[], leftMargin: number, latex: string): boolean {
  const math = segs.filter((s) => s.kind === "math");
  if (math.length === 0) return false;
  const mathWidth = math.reduce((w, s) => w + segWidth(s.tokens), 0);
  const total = segWidth(line.tokens) || 1;
  const indented = line.x > leftMargin + 18;
  const hasOperator = /[=<>+]|\\(geq|leq|neq|to|pm|sqrt|sum|int|frac|cdot|times)/.test(latex);
  return mathWidth / total > 0.7 && indented && hasOperator;
}

function segWidth(tokens: Token[]): number {
  if (!tokens.length) return 0;
  const xs = tokens.map((t) => t.x);
  const right = Math.max(...tokens.map((t) => t.x + t.width));
  return right - Math.min(...xs);
}

function renderLine(line: Line, leftMargin: number): string {
  const segments = segmentLine(line.tokens);
  const parts: { kind: "text" | "math"; str: string }[] = [];
  for (const seg of segments) {
    if (seg.kind === "text") {
      parts.push({ kind: "text", str: emitText(seg.tokens) });
    } else {
      const atoms = atomize(seg.tokens);
      const latex = cleanMath(renderRun(atoms, { baseline: line.baseline, size: line.fontSize }));
      if (!latex) continue;
      // Lone trailing punctuation (a TeX italic-corrected period) is not math.
      if (/^[.,;:!?]+$/.test(latex)) {
        parts.push({ kind: "text", str: latex });
        continue;
      }
      const display = isDisplayMath(line, segments, leftMargin, latex) && segments.length === 1;
      parts.push({ kind: "math", str: display ? `\n$$${latex}$$\n` : `$${latex}$` });
    }
  }
  return joinParts(parts).replace(/[ \t]{2,}/g, " ").trimEnd();
}

/** Join text/math fragments, inserting a space at a boundary that the source PDF
 *  dropped (e.g. "60" immediately followed by "cm" → "$…60$ cm"). */
function joinParts(parts: { kind: string; str: string }[]): string {
  let out = "";
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) {
      const prev = out.slice(-1);
      const next = parts[i].str.slice(0, 1);
      const boundary = parts[i - 1].kind !== parts[i].kind;
      if (boundary && prev && !/\s/.test(prev) && !/\s/.test(next) && next !== "\n") out += " ";
    }
    out += parts[i].str;
  }
  return out;
}

function leftMarginOf(page: Page): number {
  const xs = page.lines.map((l) => l.x).filter((x) => x > 0);
  if (!xs.length) return 0;
  xs.sort((a, b) => a - b);
  return xs[Math.floor(xs.length * 0.2)]; // robust lower quantile
}

function renderPage(page: Page): string {
  const margin = leftMarginOf(page);
  const lines = page.lines.map((l) => renderLine(l, margin)).filter((l) => l.length > 0);
  let text = lines.join("\n");
  text = text.replace(/([A-Za-zÀ-ÿ])-\n([a-zà-ÿ])/g, "$1$2");
  return text;
}

export const structuralAlgorithm: ExtractionAlgorithm = {
  id: "structural",
  name: "Structural (font-aware)",
  description:
    "Descenso recursivo consciente de fuentes: atomiza símbolos, anida super/subíndices, agrupa radicandos en \\sqrt{…}, detecta funciones y promueve ecuaciones a display $$…$$. El más fiel en raíces y exponentes.",
  author: "core",
  extract(doc: ParsedDocument): ExtractionResult {
    const pages = doc.pages.map(renderPage);
    return {
      markdown: pages.join("\n\n---\n\n"),
      pages,
      notes: ["Radicando por heurística (hasta la próxima relación). La geometría del vínculo es una mejora futura."],
    };
  },
};
