/**
 * MathPix Markdown → Google-Docs-importable HTML.
 *
 * Practical reality: Google Docs has no native LaTeX. The robust path is a
 * self-contained HTML file with KaTeX-typeset math (HTML + MathML) and inlined
 * KaTeX CSS. Two supported workflows, surfaced in the UI:
 *   1. Open the .html in a browser and copy-paste into Google Docs, or
 *   2. Upload it to Google Drive → "Open with Google Docs".
 * Equations render as styled text/MathML; the document text is fully preserved.
 * Users who want *editable* equations can instead take the LaTeX export into the
 * "Auto-LaTeX Equations" Docs add-on.
 */
import katexCss from "katex/dist/katex.min.css?inline";
import { renderMarkdown } from "../render";

export interface GdocsOptions {
  title?: string;
}

export function toGoogleDocsHtml(markdown: string, opts: GdocsOptions = {}): string {
  const title = opts.title ?? "Documento extraído";
  const body = renderMarkdown(markdown);
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
${katexCss}
body { font-family: Georgia, "Times New Roman", serif; line-height: 1.5; max-width: 46rem; margin: 2rem auto; padding: 0 1rem; color: #111; }
.katex-display { margin: 0.6em 0; }
hr { border: none; border-top: 1px solid #ccc; margin: 1.5rem 0; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
