/**
 * Shared reconstruction primitives used by the layout-aware algorithms.
 *
 * These are deliberately small, pure helpers so contributors can compose them:
 *  - `segmentLine`      splits a baseline line into alternating text / math runs
 *  - `reconstructScripts` turns a positioned math run into LaTeX with ^{}/_{}
 *  - `emitText`         joins prose tokens and fixes split accents
 */
import type { Token } from "./types";
import { isMathFont } from "./fonts";
import { recomposeAccents } from "./fonts";
import { FUNCTION_NAMES, glyphToLatex, isKnownMathSymbol } from "./glyphmap";

export type Mathiness = "strong" | "neutral" | "text" | "space";

/** Operators/punctuation that are happy to live inside a math run. */
const NEUTRAL_MATH = /^[0-9=+\-−*/().,:;!|<>[\]'`^_°&%]+$/;

/** Classify a token's affinity for math vs prose. */
export function mathiness(tok: Token): Mathiness {
  if (tok.isSpace) return "space";
  if (isMathFont(tok.fontClass)) return "strong";
  // A token that is (or contains) a known math symbol is strong evidence.
  if ([...tok.text].some(isKnownMathSymbol)) return "strong";

  const t = tok.text.trim();
  // Compare ignoring internal spaces: PDF.js merges runs like "= 60" / "+ 4".
  const compact = t.replace(/\s+/g, "");
  // Prose words (multi-letter in a body font) are text.
  if (compact.length > 1 && /[A-Za-zÀ-ÿ]{2,}/.test(compact) && (tok.fontClass === "text" || tok.fontClass === "italic" || tok.fontClass === "bold" || tok.fontClass === "sansText" || tok.fontClass === "mono")) {
    return "text";
  }
  // Digits / operators (possibly space-separated) are neutral: context decides.
  if (NEUTRAL_MATH.test(compact)) return "neutral";
  // A lone letter: in a math/roman font it may be a variable (neutral); in a body
  // font it is almost always a word (Spanish "y", "o", "a") → keep it as text so
  // it doesn't get glued into an equation ("$OBD$ y $ODC$", not "$OBDyODC$").
  if (compact.length === 1 && /[A-Za-z]/.test(compact)) {
    const bodyFont = tok.fontClass === "text" || tok.fontClass === "italic" || tok.fontClass === "bold" || tok.fontClass === "sansText" || tok.fontClass === "mono";
    return bodyFont ? "text" : "neutral";
  }
  return "text";
}

export interface Segment {
  kind: "text" | "math";
  tokens: Token[];
}

/**
 * Split a line into text/math segments. Strong-math tokens seed math runs;
 * neutral tokens (numbers, operators) are absorbed into a math run when they
 * sit between/adjacent to strong tokens, so "BO = CO = 60 cm" yields a math run
 * "BO = CO = 60" and a text run "cm".
 */
export function segmentLine(tokens: Token[]): Segment[] {
  const n = tokens.length;
  const marks = tokens.map(mathiness);
  const isMath = marks.map((m) => m === "strong");

  // Grow math over neutral tokens adjacent (skipping spaces) to a math token.
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < n; i++) {
      if (isMath[i] || marks[i] !== "neutral") continue;
      const left = prevNonSpace(marks, isMath, i);
      const right = nextNonSpace(marks, isMath, i);
      if ((left >= 0 && isMath[left]) || (right >= 0 && isMath[right])) {
        isMath[i] = true;
        changed = true;
      }
    }
  }

  // Emit contiguous segments. Spaces inherit the side they bridge.
  const segs: Segment[] = [];
  let i = 0;
  while (i < n) {
    if (marks[i] === "space") {
      // Attach the space to the previous segment if same kind continues.
      const seg = segs[segs.length - 1];
      if (seg) seg.tokens.push(tokens[i]);
      i++;
      continue;
    }
    const kind: Segment["kind"] = isMath[i] ? "math" : "text";
    const start = i;
    i++;
    while (i < n) {
      if (marks[i] === "space") {
        // Look past the space: continue only if next token shares kind.
        const j = nextNonSpace(marks, isMath, i);
        if (j >= 0 && (isMath[j] ? "math" : "text") === kind) {
          i++;
          continue;
        }
        break;
      }
      if ((isMath[i] ? "math" : "text") !== kind) break;
      i++;
    }
    segs.push({ kind, tokens: tokens.slice(start, i) });
  }
  return mergeAdjacent(segs);
}

function mergeAdjacent(segs: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && last.kind === s.kind) last.tokens.push(...s.tokens);
    else out.push({ kind: s.kind, tokens: [...s.tokens] });
  }
  return out;
}

function prevNonSpace(marks: Mathiness[], _isMath: boolean[], i: number): number {
  for (let j = i - 1; j >= 0; j--) if (marks[j] !== "space") return j;
  return -1;
}
function nextNonSpace(marks: Mathiness[], _isMath: boolean[], i: number): number {
  for (let j = i + 1; j < marks.length; j++) if (marks[j] !== "space") return j;
  return -1;
}

/** Join prose tokens into a string, honoring spaces and fixing split accents. */
export function emitText(tokens: Token[]): string {
  let s = "";
  for (const tok of tokens) s += tok.text;
  return recomposeAccents(s).replace(/[ \t]{2,}/g, " ");
}

export interface ScriptOptions {
  /** Hook to render the body of a token run (used by the structural algorithm
   *  to inject \sqrt{…}, function names, etc). Defaults to plain glyph mapping. */
  renderBody?: (tokens: Token[]) => string;
}

interface Frame {
  baseline: number;
  size: number;
}

/**
 * Reconstruct super/subscripts from a positioned math run using a baseline
 * stack. A token that is both raised/lowered *and* smaller than its context
 * opens a `^{}` / `_{}` group; when a later token returns toward an ancestor
 * baseline the group closes. Handles nesting and simultaneous sub+superscripts.
 */
export function reconstructScripts(tokens: Token[], baseline: number, fontSize: number, opts: ScriptOptions = {}): string {
  const render = opts.renderBody ?? defaultRenderBody;
  const visible = tokens.filter((t) => !t.isSpace);
  if (visible.length === 0) return "";

  const stack: Frame[] = [{ baseline, size: fontSize }];
  let out = "";
  // Buffer same-level body tokens so renderBody sees runs (needed for function
  // names like "sin" and multi-digit radicands).
  let buffer: Token[] = [];
  const flush = () => {
    if (buffer.length) {
      out += render(buffer);
      buffer = [];
    }
  };

  for (const tok of visible) {
    // Close script frames we've returned from.
    while (stack.length > 1) {
      const parent = stack[stack.length - 2];
      const distParent = Math.abs(tok.top - parent.baseline);
      const distCur = Math.abs(tok.top - stack[stack.length - 1].baseline);
      if (distParent <= distCur + 0.5) {
        flush();
        out += "}";
        stack.pop();
      } else break;
    }

    const top = stack[stack.length - 1];
    const dtop = tok.top - top.baseline;
    // A smaller font is the primary script signal; TeX lowers subscripts (~1.4pt)
    // far less than it raises superscripts (~2.8pt), so a small positional
    // threshold suffices once we know the glyph is shrunk.
    const smaller = tok.fontSize < top.size * 0.94;
    const thr = smaller ? 0.5 : top.size * 0.35;

    if (smaller && dtop < -thr) {
      flush();
      out += "^{";
      stack.push({ baseline: tok.top, size: tok.fontSize });
    } else if (smaller && dtop > thr) {
      flush();
      out += "_{";
      stack.push({ baseline: tok.top, size: tok.fontSize });
    }
    buffer.push(tok);
  }
  flush();
  while (stack.length > 1) {
    out += "}";
    stack.pop();
  }
  return out;
}

/** Default body renderer: glyph→LaTeX with function-name detection. */
export function defaultRenderBody(tokens: Token[]): string {
  // Detect runs of single letters that spell a known function name.
  const text = tokens.map((t) => t.text).join("");
  const compact = text.replace(/\s+/g, "");
  if (FUNCTION_NAMES.has(compact.toLowerCase())) {
    return `\\${compact.toLowerCase()} `;
  }
  let out = "";
  for (const tok of tokens) out += glyphToLatex(tok.text);
  return out;
}
