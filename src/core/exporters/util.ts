/** Shared helpers for exporters: splitting MathPix Markdown into math/text spans. */

export interface Span {
  type: "text" | "inline" | "display";
  value: string;
}

/**
 * Split MathPix Markdown into a flat list of spans, isolating `$$…$$` (display)
 * and `$…$` (inline) math from surrounding prose so exporters can treat math
 * verbatim and only transform/escape the text.
 */
export function splitMathSpans(md: string): Span[] {
  const spans: Span[] = [];
  // Match display first ($$…$$), then inline ($…$). Inline excludes newlines and
  // empty `$$` openers via the display pass running first.
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md)) !== null) {
    if (m.index > last) spans.push({ type: "text", value: md.slice(last, m.index) });
    if (m[1] !== undefined) spans.push({ type: "display", value: m[1].trim() });
    else spans.push({ type: "inline", value: (m[2] ?? "").trim() });
    last = re.lastIndex;
  }
  if (last < md.length) spans.push({ type: "text", value: md.slice(last) });
  return spans;
}
