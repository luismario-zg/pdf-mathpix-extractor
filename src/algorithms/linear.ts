/**
 * Algorithm 1 — Linear (baseline / control).
 *
 * Reading-order concatenation, the way classic extractors (pdftotext) work:
 * walk tokens top-to-bottom, left-to-right, join them, and flatten the page to
 * plain text. It fixes split accents and joins hyphenated line breaks, but it
 * makes *no* attempt at math — superscripts, subscripts, radicals and symbols
 * collapse onto the baseline. This is the control we measure the others against
 * and the honest answer to "what do you get without layout analysis?".
 */
import type { ExtractionAlgorithm, ParsedDocument, ExtractionResult, Page } from "../core/types";
import { recomposeAccents } from "../core/fonts";

function renderPage(page: Page): string {
  const lines: string[] = [];
  for (const line of page.lines) {
    let s = "";
    for (const tok of line.tokens) s += tok.text;
    s = recomposeAccents(s).replace(/[ \t]{2,}/g, " ").trimEnd();
    if (s.length) lines.push(s);
  }
  // Join lines, de-hyphenating words split across line breaks ("ap-\nendice").
  let text = lines.join("\n");
  text = text.replace(/([A-Za-zÀ-ÿ])-\n([a-zà-ÿ])/g, "$1$2");
  return text;
}

export const linearAlgorithm: ExtractionAlgorithm = {
  id: "linear",
  name: "Linear (baseline)",
  description:
    "Concatenación en orden de lectura, sin análisis de layout. Rápido y robusto para prosa; pierde toda la estructura matemática (super/subíndices, raíces, fracciones). Sirve de control.",
  author: "core",
  extract(doc: ParsedDocument): ExtractionResult {
    const pages = doc.pages.map(renderPage);
    return {
      markdown: pages.join("\n\n---\n\n"),
      pages,
      notes: ["Algoritmo de control: no reconstruye matemáticas."],
    };
  },
};
