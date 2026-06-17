/**
 * MathPix Markdown → HTML, with math typeset by KaTeX.
 *
 * Used for the live preview and as the basis of the Google Docs export. We
 * isolate math spans first (so Markdown processing never mangles `\_`, `^`, `{`
 * inside equations), render the prose with markdown-it, then swap KaTeX HTML
 * back in.
 */
import MarkdownIt from "markdown-it";
import katex from "katex";
import { splitMathSpans } from "./exporters/util";

const md = new MarkdownIt({ html: false, linkify: true, breaks: false });

function renderTex(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, output: "htmlAndMathml" });
  } catch {
    return `<code class="mp-math-error">${escapeHtml(display ? `$$${tex}$$` : `$${tex}$`)}</code>`;
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Render MathPix Markdown to an HTML string with KaTeX-typeset math. */
export function renderMarkdown(markdown: string): string {
  const spans = splitMathSpans(markdown);
  const placeholders: string[] = [];
  // Replace math with opaque placeholders that markdown-it won't touch.
  let stitched = "";
  for (const span of spans) {
    if (span.type === "text") {
      stitched += span.value;
    } else {
      const html = renderTex(span.value, span.type === "display");
      const token = `MPMATHX${placeholders.length}XMPMATH`;
      placeholders.push(html);
      // Display math on its own line becomes a block; inline stays inline.
      stitched += span.type === "display" ? `\n\n${token}\n\n` : token;
    }
  }
  let html = md.render(stitched);
  html = html.replace(/MPMATHX(\d+)XMPMATH/g, (_m, i) => placeholders[Number(i)] ?? "");
  return html;
}
