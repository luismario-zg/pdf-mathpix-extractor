/**
 * MathPix Markdown → standalone LaTeX document.
 *
 * The math spans are already LaTeX (that is the point of MathPix Markdown), so
 * we pass them through verbatim and only transform the prose: escape LaTeX
 * specials, map a few Markdown constructs, and turn page separators into rules.
 */
import { splitMathSpans } from "./util";

export interface LatexOptions {
  title?: string;
  /** Babel language for hyphenation; the TZALOA corpus is Spanish. */
  language?: string;
}

const PREAMBLE = (title: string, language: string) => `\\documentclass[11pt]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[T1]{fontenc}
\\usepackage[${language}]{babel}
\\usepackage{amsmath,amssymb,amsfonts}
\\usepackage[margin=1in]{geometry}
\\title{${escapeText(title)}}
\\date{}
\\begin{document}
\\maketitle
`;

function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\textbackslash{}")
    .replace(/([&%#_])/g, "\\$1")
    .replace(/([{}])/g, "\\$1")
    .replace(/~/g, "\\textasciitilde{}")
    .replace(/\^/g, "\\textasciicircum{}");
}

function transformProse(text: string): string {
  // Map the few Markdown constructs our pipeline can emit, escaping prose but not
  // the LaTeX commands we synthesize for headings/rules.
  return text
    .split("\n")
    .map((line) => {
      const t = line.trim();
      if (t === "---" || t === "***") return "\n\\begin{center}\\rule{0.5\\linewidth}{0.4pt}\\end{center}\n";
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        const cmd = heading[1].length <= 2 ? "section*" : "subsection*";
        return `\\${cmd}{${escapeText(heading[2])}}`;
      }
      return escapeText(line);
    })
    .join("\n");
}

export function toLatex(markdown: string, opts: LatexOptions = {}): string {
  const title = opts.title ?? "Documento extraído";
  const language = opts.language ?? "spanish";
  let body = "";
  for (const span of splitMathSpans(markdown)) {
    if (span.type === "text") body += transformProse(span.value);
    else if (span.type === "inline") body += `$${span.value}$`;
    else body += `\n\\[\n${span.value}\n\\]\n`;
  }
  // Collapse 3+ newlines to a paragraph break.
  body = body.replace(/\n{3,}/g, "\n\n");
  return PREAMBLE(title, language) + body + "\n\\end{document}\n";
}
