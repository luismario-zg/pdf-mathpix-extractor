/**
 * PDF.js → ParsedDocument adapter.
 *
 * This is the *only* file that knows about PDF.js. It takes an already-opened
 * PDF.js document proxy (opened by the browser entry or the Node eval harness)
 * and produces the engine-agnostic `ParsedDocument` that algorithms consume.
 *
 * Two things make TeX math recoverable and both are done here:
 *  1. We resolve the *real* embedded font name (CMMI10, CMSY10, …) via
 *     `page.commonObjs`, which requires the page's fonts to be loaded first
 *     (`getOperatorList()`), then classify it.
 *  2. We flip PDF's bottom-left origin to top-down and group tokens into
 *     baseline lines so super/subscript geometry is trivial to reason about.
 */
import type { Line, Page, ParsedDocument, Token } from "./types";
import { classifyFont, normalizeFontName } from "./fonts";

// Minimal structural typings for the slice of PDF.js we use. We avoid importing
// PDF.js types so this module stays usable from both the browser and Node.
interface PdfTextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL?: boolean;
}
interface PdfTextContent {
  items: PdfTextItem[];
}
interface PdfPageProxy {
  getViewport(opts: { scale: number }): { width: number; height: number };
  getOperatorList(): Promise<unknown>;
  getTextContent(opts?: Record<string, unknown>): Promise<PdfTextContent>;
  commonObjs: { get(name: string): { name?: string } | null };
}
export interface PdfDocumentProxy {
  numPages: number;
  getPage(n: number): Promise<PdfPageProxy>;
}

function resolveFontName(page: PdfPageProxy, internalName: string): string {
  try {
    const font = page.commonObjs.get(internalName);
    if (font && typeof font.name === "string") return font.name;
  } catch {
    // commonObjs.get throws if the font object isn't resolved yet; the caller
    // runs getOperatorList() first, so this is rare. Fall back to internal id.
  }
  return internalName;
}

function isWhitespace(s: string): boolean {
  return s.length === 0 || /^\s+$/.test(s);
}

/** Baseline of a token cluster: the median top of its full-size *body* tokens.
 *  Radicals and big operators sit on a raised baseline, so they're excluded —
 *  otherwise they drag the band up and steal the line's superscripts. */
function dominantTop(toks: Token[]): number {
  const isTall = (t: Token) => t.text.includes("√") || t.fontClass === "mathExt";
  let body = toks.filter((t) => !t.isSpace && !isTall(t));
  if (body.length === 0) body = toks.filter((t) => !t.isSpace);
  if (body.length === 0) return toks[0]?.top ?? 0;
  const maxSize = Math.max(...body.map((t) => t.fontSize));
  const full = body.filter((t) => t.fontSize >= maxSize * 0.9);
  return median(full.map((t) => t.top));
}

function makeLine(toks: Token[]): Line {
  const ordered = [...toks].sort((a, b) => a.x - b.x);
  const body = ordered.filter((t) => !t.isSpace);
  return {
    baseline: dominantTop(ordered),
    fontSize: median(body.map((t) => t.fontSize)) || body[0]?.fontSize || 10,
    x: ordered[0]?.x ?? 0,
    tokens: ordered,
  };
}

/** Group tokens sharing (approximately) one baseline into reading-order lines. */
export function groupLines(tokens: Token[]): Line[] {
  const visible = tokens.filter((t) => !t.isSpace || t.width > 0);
  if (visible.length === 0) return [];

  const sizes = visible.filter((t) => !t.isSpace).map((t) => t.fontSize);
  const medianFont = median(sizes) || 10;
  // Tokens whose baselines differ by less than this belong to the same line.
  // ~0.7×font keeps super/subscripts (offset ≈ 0.25–0.4×font) attached while
  // separating real text lines (leading ≈ 1.0–1.2×font). Tall radicals/big
  // operators (raised ≈ font) are repaired afterwards by reattachTallOperators.
  const gap = Math.max(3.5, medianFont * 0.7);

  const sorted = [...tokens].sort((a, b) => a.top - b.top || a.x - b.x);
  const clusters: Token[][] = [];
  let current: Token[] = [];
  let anchor = Number.NaN;

  for (const tok of sorted) {
    if (current.length === 0 || Math.abs(tok.top - anchor) <= gap) {
      current.push(tok);
      anchor = dominantTop(current);
    } else {
      clusters.push(current);
      current = [tok];
      anchor = tok.top;
    }
  }
  if (current.length) clusters.push(current);

  const lines = clusters.map(makeLine);
  reattachTallOperators(lines, medianFont);
  return lines.sort((a, b) => a.baseline - b.baseline);
}

/**
 * Repair pass: a radical sign / big operator sits on a *raised* baseline (≈ a
 * full font size above its radicand), so plain baseline clustering strands it on
 * the line above. Detect such a stray glyph and move it to the line just below
 * whose content begins immediately to its right.
 */
function reattachTallOperators(lines: Line[], medianFont: number): void {
  const isTall = (t: Token) => t.text.includes("√") || t.fontClass === "mathExt";
  for (const line of lines) {
    const others = line.tokens.filter((t) => !t.isSpace);
    const strays = line.tokens.filter((t) => isTall(t) && isStray(t, others));
    if (strays.length === 0) continue;
    for (const s of strays) {
      const host = findHostBelow(s, lines, medianFont);
      if (!host || host === line) continue;
      line.tokens = line.tokens.filter((t) => t !== s);
      host.tokens.push(s);
      host.tokens.sort((a, b) => a.x - b.x);
      host.baseline = dominantTop(host.tokens);
    }
  }
}

function isStray(t: Token, lineTokens: Token[]): boolean {
  // Stray = horizontally isolated: nearest neighbor on the line is far away.
  let nearest = Infinity;
  for (const o of lineTokens) {
    if (o === t) continue;
    const gap = o.x >= t.x ? o.x - (t.x + t.width) : t.x - (o.x + o.width);
    nearest = Math.min(nearest, Math.abs(gap));
  }
  return nearest > t.fontSize * 1.5;
}

function findHostBelow(s: Token, lines: Line[], medianFont: number): Line | undefined {
  let best: Line | undefined;
  let bestDist = Infinity;
  for (const l of lines) {
    const dist = l.baseline - s.top;
    if (dist <= 0.5 || dist > medianFont * 1.6) continue; // must be just below
    const hasRightNeighbor = l.tokens.some((t) => !t.isSpace && t.x >= s.x + s.width * 0.3 && t.x <= s.x + s.width + medianFont * 1.2);
    if (hasRightNeighbor && dist < bestDist) {
      best = l;
      bestDist = dist;
    }
  }
  return best;
}

export async function buildParsedDocument(
  pdf: PdfDocumentProxy,
  pageNumbers?: number[],
  onProgress?: (done: number, total: number) => void,
): Promise<ParsedDocument> {
  const pages: Page[] = [];
  const wanted = pageNumbers ?? range(1, pdf.numPages);

  let done = 0;
  for (const n of wanted) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    // Load fonts so commonObjs can resolve real PostScript names.
    await page.getOperatorList();
    const content = await page.getTextContent({ includeMarkedContent: false });

    const tokens: Token[] = [];
    for (const item of content.items) {
      if (item.str === undefined) continue;
      const t = item.transform;
      const fontSize = Math.hypot(t[0], t[1]) || item.height || 10;
      const rawFont = resolveFontName(page, item.fontName);
      const font = normalizeFontName(rawFont);
      tokens.push({
        text: item.str,
        x: t[4],
        top: viewport.height - t[5], // flip to top-down baseline
        width: item.width,
        height: item.height,
        fontSize,
        font,
        fontClass: classifyFont(font),
        isSpace: isWhitespace(item.str),
      });
    }

    pages.push({
      index: n,
      width: viewport.width,
      height: viewport.height,
      tokens,
      lines: groupLines(tokens),
    });
    onProgress?.(++done, wanted.length);
  }

  return { numPages: pdf.numPages, pages };
}

// ── small numeric helpers ───────────────────────────────────────────────────
function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function range(a: number, b: number): number[] {
  const out: number[] = [];
  for (let i = a; i <= b; i++) out.push(i);
  return out;
}
