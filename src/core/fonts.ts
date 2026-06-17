/**
 * Font classification and text normalization for TeX-produced PDFs.
 *
 * TeX/dvips PDFs embed Computer Modern (CM) and AMS font subsets whose
 * PostScript names encode their *role*: CMMI = math italic, CMSY = math
 * symbols, CMEX = math extensions (big operators/delimiters), MSAM/MSBM = AMS
 * symbols and blackboard bold, CMR = roman, CMBX = bold, CMTI = text italic,
 * CMTT = typewriter. The numeric suffix is the design size (10, 7, 6, 5, 8, 9,
 * 12) — smaller sizes are used for scripts/subscripts.
 *
 * Knowing the role is what lets the "structural" algorithm decide that a CMMI
 * letter is a variable (italic, `$x$`), a CMSY glyph is an operator, and a CMR
 * digit is just a number.
 */
import type { FontClass } from "./types";

/** Strip the 6-char subset tag dvips prepends, e.g. "VYGXYB+CMMI10" → "CMMI10". */
export function normalizeFontName(name: string | undefined | null): string {
  if (!name) return "";
  const plus = name.indexOf("+");
  return plus >= 0 ? name.slice(plus + 1) : name;
}

/** Map a normalized font name to a coarse semantic class. */
export function classifyFont(rawName: string): FontClass {
  const n = normalizeFontName(rawName).toUpperCase();

  // Computer Modern / AMS families (TeX).
  if (/CMMI/.test(n)) return "mathItalic";
  if (/CMSY/.test(n)) return "mathSymbol";
  if (/(CMEX|YHCMEX|YCMEX)/.test(n)) return "mathExt";
  if (/(MSAM|MSBM|EUFM|BBOLD|DSROM)/.test(n)) return "amsSymbol";
  if (/CMBX|CMB\b|CMBSY|BOLD|-BOLD|-MEDI|BX/.test(n)) return "bold";
  if (/CMTI|CMSL|CMITT|ITAL|-ITAL/.test(n)) return "italic";
  if (/CMTT|MONO|TYPEWRITER|COURIER|NIMBUSMON/.test(n)) return "mono";
  if (/CMR|CMMIB|CMSS\b|CMSSI/.test(n)) {
    // CMSS is sans, but in OMM/TZALOA articles CMR carries ordinary numerals
    // and upright text inside math. Treat CMSS as sans, CMR as roman.
    if (/CMSS/.test(n)) return "sansText";
    return "roman";
  }

  // Nimbus / generic body fonts produced by Ghostscript for the prose.
  if (/NIMBUSROM|TIMES|SERIF|ROMAN/.test(n)) {
    if (/ITAL/.test(n)) return "italic";
    if (/MEDI|BOLD/.test(n)) return "bold";
    return "text";
  }
  if (/NIMBUSSAN|HELVET|ARIAL|SANS/.test(n)) return "sansText";

  return "text";
}

/** True for fonts that should bias a run toward math interpretation. */
export function isMathFont(fontClass: FontClass): boolean {
  return (
    fontClass === "mathItalic" ||
    fontClass === "mathSymbol" ||
    fontClass === "mathExt" ||
    fontClass === "amsSymbol"
  );
}

/**
 * Recompose split accents. dvips/CM frequently emits the accent and its base
 * letter as separate glyphs ("pr´" + "actica" → "práctica", "Pit´agoras"). We
 * fold a trailing spacing-accent + following letter into the precomposed form.
 */
const ACCENT_MAP: Record<string, Record<string, string>> = {
  "´": { a: "á", e: "é", i: "í", o: "ó", u: "ú", n: "ń", y: "ý", c: "ć", s: "ś", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú", N: "Ń" }, // acute ´
  "́": { a: "á", e: "é", i: "í", o: "ó", u: "ú", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú" }, // combining acute
  "`": { a: "à", e: "è", i: "ì", o: "ò", u: "ù", A: "À", E: "È", I: "Ì", O: "Ò", U: "Ù" },
  "̀": { a: "à", e: "è", i: "ì", o: "ò", u: "ù" },
  "˜": { n: "ñ", a: "ã", o: "õ", N: "Ñ", A: "Ã", O: "Õ" }, // tilde ˜
  "~": { n: "ñ", a: "ã", o: "õ", N: "Ñ", A: "Ã", O: "Õ" },
  "̃": { n: "ñ", a: "ã", o: "õ", N: "Ñ" },
  "¨": { a: "ä", e: "ë", i: "ï", o: "ö", u: "ü", A: "Ä", E: "Ë", I: "Ï", O: "Ö", U: "Ü" }, // diaeresis ¨
  "̈": { a: "ä", e: "ë", i: "ï", o: "ö", u: "ü", A: "Ä", E: "Ë", I: "Ï", O: "Ö", U: "Ü" },
  "^": { a: "â", e: "ê", i: "î", o: "ô", u: "û", A: "Â", E: "Ê", I: "Î", O: "Ô", U: "Û" },
  "̂": { a: "â", e: "ê", i: "î", o: "ô", u: "û" },
  "¸": { c: "ç", C: "Ç" }, // cedilla ¸
  "̧": { c: "ç", C: "Ç" },
};

const ACCENT_CHARS = new Set(Object.keys(ACCENT_MAP));

/**
 * Apply accent recomposition to a whole string: whenever an accent char is
 * immediately followed by a base letter it can combine with, replace both with
 * the precomposed glyph.
 */
export function recomposeAccents(text: string): string {
  if (!text) return text;
  let out = "";
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];
    if (next && ACCENT_CHARS.has(ch)) {
      const combined = ACCENT_MAP[ch][next];
      if (combined) {
        out += combined;
        i++; // consume the base letter
        continue;
      }
    }
    out += ch;
  }
  return out;
}
