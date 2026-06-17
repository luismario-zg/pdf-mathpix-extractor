/**
 * Scoring for the benchmark.
 *
 * "Tasa de precisión de extracción sin fallos" = fraction of ground-truth
 * equations recovered. We canonicalize both the expected LaTeX and the
 * algorithm output so that cosmetically-different-but-equivalent renderings
 * count as a match (brace style, `\cdot` vs `·`, `−` vs `-`, thin spaces, …),
 * then test whether the expected fragment appears in the output.
 */

// Sentinels to protect literal set braces / "such that" bar from the
// structural-brace removal step. Plain ASCII tokens that never occur in LaTeX.
const L_BRACE = "@LB@";
const R_BRACE = "@RB@";
const BAR = "@BAR@";

/** Normalize LaTeX/MathPix to a comparison-stable form. */
export function canon(input: string): string {
  let s = input;
  // Protect literal set braces and bar.  \{ \} \mid | → sentinels.
  s = s.replace(/\\\{/g, L_BRACE).replace(/\\\}/g, R_BRACE);
  s = s.replace(/\\mid/g, BAR).replace(/\\\|/g, BAR).replace(/\|/g, BAR);
  // Strip math delimiters, sizing and spacing commands.
  s = s.replace(/\$+/g, "");
  s = s.replace(/\\left|\\right/g, "");
  s = s.replace(/\\[,;!:](?![a-zA-Z])/g, "").replace(/\\ /g, "");
  // Ellipsis unification.
  s = s.replace(/\\cdots|\\ldots|⋯|…/g, "...").replace(/·\s*·(\s*·)+/g, "...");
  // Operator/relation unification.
  s = s.replace(/\\cdot|\\times|·|×/g, "*");
  s = s.replace(/[−–—]/g, "-");
  s = s.replace(/\\geqslant|\\geq|≥/g, ">=").replace(/\\leqslant|\\leq|≤/g, "<=").replace(/\\neq|≠/g, "!=");
  s = s.replace(/\\to|→/g, "->").replace(/\\circ/g, "circ");
  // Remove structural grouping braces (protected literals are sentinels now).
  s = s.replace(/[{}]/g, "");
  // Restore literals.
  s = s.split(L_BRACE).join("{").split(R_BRACE).join("}").split(BAR).join("|");
  // Drop whitespace entirely.
  s = s.replace(/\s+/g, "");
  return s;
}

export interface ItemResult {
  id: string;
  passed: boolean;
}

export interface AlgoScore {
  mathPassed: number;
  mathTotal: number;
  mathRate: number;
  prosePassed: number;
  proseTotal: number;
  proseRate: number;
  items: ItemResult[];
}

interface GtItem {
  id: string;
  accept: string[];
}

export function scoreOutput(output: string, math: GtItem[], prose: GtItem[]): AlgoScore {
  const hay = canon(output);
  const items: ItemResult[] = [];

  let mathPassed = 0;
  for (const it of math) {
    const ok = it.accept.some((a) => hay.includes(canon(a)));
    if (ok) mathPassed++;
    items.push({ id: it.id, passed: ok });
  }
  let prosePassed = 0;
  const proseHay = output.replace(/\s+/g, " ").toLowerCase();
  for (const it of prose) {
    const ok = it.accept.some((a) => proseHay.includes(a.replace(/\s+/g, " ").toLowerCase()));
    if (ok) prosePassed++;
    items.push({ id: it.id, passed: ok });
  }

  return {
    mathPassed,
    mathTotal: math.length,
    mathRate: math.length ? mathPassed / math.length : 0,
    prosePassed,
    proseTotal: prose.length,
    proseRate: prose.length ? prosePassed / prose.length : 0,
    items,
  };
}
