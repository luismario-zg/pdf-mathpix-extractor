/**
 * Normalized document model.
 *
 * This is the single representation that every extraction algorithm receives.
 * It is produced by `core/parse.ts` from PDF.js text content, and it is
 * deliberately decoupled from PDF.js so that algorithms (and the eval harness)
 * never touch PDF.js APIs directly.
 *
 * Coordinate system: we flip PDF's bottom-left origin to a top-down origin so
 * that "smaller `top`" means "higher on the page". This makes superscript /
 * subscript reasoning read naturally (a superscript has a *smaller* top).
 */

/** Coarse semantic class of the font a glyph run was drawn with. */
export type FontClass =
  | "roman" // CMR / Nimbus regular — ordinary upright text or numbers
  | "mathItalic" // CMMI — math variables (italic letters in equations)
  | "mathSymbol" // CMSY — relational/binary operators, ∈, √, ∞, set symbols
  | "mathExt" // CMEX / Yhcmex — big delimiters, large radicals, ∑ ∫ ∏ displays
  | "amsSymbol" // MSAM / MSBM — AMS symbols, blackboard bold (ℝ, ℕ, …)
  | "bold" // CMBX — bold (often section headings or emphasized math)
  | "italic" // CMTI / Nimbus italic — emphasized prose
  | "mono" // CMTT / Nimbus mono — code / typewriter
  | "sansText" // Nimbus sans / generic sans prose
  | "text"; // generic serif prose (Nimbus Roman, Times-like)

/**
 * An atomic positioned run of glyphs sharing a single baseline and font.
 * PDF.js already merges consecutive same-style glyphs, so within a token there
 * is never a baseline shift — all super/subscript information lives *between*
 * tokens. That makes token-level granularity sufficient for math reconstruction.
 */
export interface Token {
  /** Decoded Unicode text (PDF.js does glyph→Unicode mapping for us). */
  text: string;
  /** Left edge, in PDF points. */
  x: number;
  /** Baseline position, top-down (0 = top of page). */
  top: number;
  /** Advance width, in PDF points. */
  width: number;
  /** Glyph box height, in PDF points. */
  height: number;
  /** Effective font size (the transform scale), in PDF points. */
  fontSize: number;
  /** Real PostScript font name with subset tag stripped, e.g. "CMMI10". */
  font: string;
  /** Coarse semantic class derived from `font`. */
  fontClass: FontClass;
  /** True if this token is purely whitespace (PDF.js emits gap spacers). */
  isSpace: boolean;
}

/** A geometric text line: tokens sharing (approximately) one baseline. */
export interface Line {
  /** The dominant baseline of the line, top-down. */
  baseline: number;
  /** Median font size of the full-size tokens on this line. */
  fontSize: number;
  /** Left edge of the first token. */
  x: number;
  /** Tokens in left-to-right reading order. */
  tokens: Token[];
}

export interface Page {
  index: number; // 1-based page number
  width: number;
  height: number;
  /** Raw tokens in PDF.js order (pre-line-grouping). */
  tokens: Token[];
  /** Tokens grouped into baseline lines, top-to-bottom. */
  lines: Line[];
}

export interface ParsedDocument {
  numPages: number;
  pages: Page[];
}

/** Result returned by every extraction algorithm. */
export interface ExtractionResult {
  /** MathPix Markdown (Markdown + `$...$` / `$$...$$` math). */
  markdown: string;
  /** Optional per-page markdown for granular UI/diagnostics. */
  pages?: string[];
  /** Optional free-form diagnostics for debugging / the UI inspector. */
  notes?: string[];
}

export interface AlgorithmOptions {
  /** Restrict extraction to these 1-based pages (undefined = all). */
  pages?: number[];
  /** Emit display math (`$$`) for standalone equation lines. */
  displayMath?: boolean;
}

/**
 * The contract every contributed algorithm implements. Keeping this tiny is the
 * whole point: a community contributor writes one pure function over
 * `ParsedDocument` and registers it. No PDF parsing, no UI, no exports.
 */
export interface ExtractionAlgorithm {
  /** Stable unique id, kebab-case, used in URLs and the registry. */
  id: string;
  /** Human-readable name shown in the UI selector. */
  name: string;
  /** One-line description of the strategy and its trade-offs. */
  description: string;
  /** Author/attribution shown in the UI (optional). */
  author?: string;
  extract(doc: ParsedDocument, options?: AlgorithmOptions): ExtractionResult;
}
