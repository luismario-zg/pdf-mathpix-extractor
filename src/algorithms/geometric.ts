/**
 * Algorithm 2 — Geometric (layout-aware).
 *
 * Splits each baseline line into prose and math segments, then reconstructs the
 * 2-D structure of the math segments from glyph geometry: superscripts and
 * subscripts from baseline shifts, spacing from x-gaps, and Unicode→LaTeX
 * symbol translation. Inline math is wrapped in `$…$`. It does *not* group
 * radicands or build fractions — radicals and operators pass through as symbols.
 *
 * This is the sweet spot for most inline math and a big jump over Linear, at the
 * cost of mishandling stacked constructs (√ over a group, fractions).
 */
import type { ExtractionAlgorithm, ParsedDocument, ExtractionResult, Line, Page } from "../core/types";
import { emitText, reconstructScripts, segmentLine } from "../core/reconstruct";

function cleanMath(latex: string): string {
  return latex
    .replace(/\\cdot(\s*\\cdot)+/g, "\\cdots")
    .replace(/\.\s*\.(\s*\.)+/g, "\\ldots ")
    .replace(/\s+/g, " ")
    .replace(/\{\s+/g, "{")
    .replace(/\s+\}/g, "}")
    .replace(/\s+/g, " ")
    .trim();
}

function renderLine(line: Line): string {
  const segments = segmentLine(line.tokens);
  const parts: { kind: string; str: string }[] = [];
  for (const seg of segments) {
    if (seg.kind === "text") {
      parts.push({ kind: "text", str: emitText(seg.tokens) });
    } else {
      const latex = cleanMath(reconstructScripts(seg.tokens, line.baseline, line.fontSize));
      if (!latex) continue;
      if (/^[.,;:!?]+$/.test(latex)) parts.push({ kind: "text", str: latex });
      else parts.push({ kind: "math", str: `$${latex}$` });
    }
  }
  // Insert a space at text/math boundaries the source PDF dropped.
  let out = "";
  for (let i = 0; i < parts.length; i++) {
    if (i > 0 && parts[i - 1].kind !== parts[i].kind) {
      const prev = out.slice(-1);
      const next = parts[i].str.slice(0, 1);
      if (prev && !/\s/.test(prev) && !/\s/.test(next)) out += " ";
    }
    out += parts[i].str;
  }
  return out.replace(/[ \t]{2,}/g, " ").trimEnd();
}

function renderPage(page: Page): string {
  const lines = page.lines.map(renderLine).filter((l) => l.length > 0);
  let text = lines.join("\n");
  text = text.replace(/([A-Za-zÀ-ÿ])-\n([a-zà-ÿ])/g, "$1$2");
  return text;
}

export const geometricAlgorithm: ExtractionAlgorithm = {
  id: "geometric",
  name: "Geometric (layout-aware)",
  description:
    "Segmenta cada línea en prosa y matemáticas, y reconstruye super/subíndices y símbolos desde la geometría de los glifos. Gran salto en matemáticas en línea; no agrupa radicandos ni fracciones.",
  author: "core",
  extract(doc: ParsedDocument): ExtractionResult {
    const pages = doc.pages.map(renderPage);
    return { markdown: pages.join("\n\n---\n\n"), pages };
  },
};
