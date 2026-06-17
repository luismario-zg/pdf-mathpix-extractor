/**
 * PLANTILLA de algoritmo de extracción.
 *
 * Copia este archivo, renómbralo, impleméntalo y regístralo en registry.ts.
 * Recibes un `ParsedDocument` (glifos con posición + fuente real) y devuelves
 * MathPix Markdown. No toques PDF.js, la UI ni los exportadores.
 *
 * Helpers disponibles (todos puros):
 *   segmentLine(tokens)                    → divide una línea en runs text/math
 *   reconstructScripts(tokens, base, size) → super/subíndices via pila de baselines
 *   emitText(tokens)                       → une prosa y recompone acentos
 *   glyphToLatex(text)                     → Unicode → LaTeX (símbolos, griego)
 *   classifyFont / fontClass del token     → mathItalic | mathSymbol | mathExt | …
 */
import type { ExtractionAlgorithm, ParsedDocument, ExtractionResult } from "../core/types";
import { emitText, reconstructScripts, segmentLine } from "../core/reconstruct";

export const templateAlgorithm: ExtractionAlgorithm = {
  id: "template", // ← cámbialo por un id único en kebab-case
  name: "Mi algoritmo",
  description: "Describe la estrategia y sus trade-offs en una línea.",
  author: "tu-usuario",

  extract(doc: ParsedDocument): ExtractionResult {
    const pages = doc.pages.map((page) => {
      const lines = page.lines.map((line) => {
        let out = "";
        for (const seg of segmentLine(line.tokens)) {
          if (seg.kind === "text") {
            out += emitText(seg.tokens);
          } else {
            const latex = reconstructScripts(seg.tokens, line.baseline, line.fontSize).replace(/\s+/g, " ").trim();
            if (latex) out += `$${latex}$`;
          }
        }
        return out.trimEnd();
      });
      return lines.filter((l) => l.length > 0).join("\n");
    });

    return { markdown: pages.join("\n\n---\n\n"), pages };
  },
};
