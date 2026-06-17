/**
 * Benchmark runner.
 *
 *   pnpm eval                  → benchmark every algorithm on the GT pages
 *   pnpm eval --write          → also patch DEFAULT_ALGORITHM_ID to the winner
 *   pnpm eval --pdf other.pdf  → benchmark a different PDF (GT must match)
 *
 * Prints a per-item pass/fail matrix and a summary table, then (with --write)
 * rewrites the BENCHMARK DEFAULT block in src/algorithms/registry.ts so the web
 * app boots with the best-scoring algorithm preselected.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { parsePdfFile } from "./parsePdf";
import { scoreOutput, type AlgoScore } from "./score";
import { ALGORITHMS } from "../src/algorithms/registry";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

interface Gt {
  math: { id: string; page: number; desc: string; accept: string[] }[];
  prose: { id: string; page: number; accept: string[] }[];
}

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const C = {
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  bold: (s: string) => `\x1b[1m${s}\x1b[0m`,
  dim: (s: string) => `\x1b[2m${s}\x1b[0m`,
  cyan: (s: string) => `\x1b[36m${s}\x1b[0m`,
};

async function main() {
  const pdfPath = resolve(ROOT, arg("--pdf") ?? "cesar.pdf");
  const gt = JSON.parse(readFileSync(resolve(__dirname, "ground-truth.json"), "utf8")) as Gt;
  const write = process.argv.includes("--write");

  const pages = [...new Set([...gt.math.map((m) => m.page), ...gt.prose.map((p) => p.page)])].sort((a, b) => a - b);
  process.stdout.write(C.dim(`Parsing ${pdfPath} (pages ${pages.join(", ")})…\n`));
  const doc = await parsePdfFile(pdfPath, pages);

  const scores: { id: string; name: string; score: AlgoScore }[] = [];
  for (const algo of ALGORITHMS) {
    const result = algo.extract(doc);
    const score = scoreOutput(result.markdown, gt.math, gt.prose);
    scores.push({ id: algo.id, name: algo.name, score });
  }

  // ── Per-item matrix ─────────────────────────────────────────────────────
  console.log("\n" + C.bold("Matriz de aciertos por ecuación") + C.dim("  (✓ recuperada sin fallos · ✗ fallo)"));
  const idW = Math.max(...gt.math.map((m) => m.id.length), 12);
  const head = "EQUATION".padEnd(idW) + "  " + scores.map((s) => s.id.padEnd(12)).join("");
  console.log(C.dim(head));
  for (const m of gt.math) {
    const cells = scores
      .map((s) => {
        const r = s.score.items.find((i) => i.id === m.id);
        return (r?.passed ? C.green("✓") : C.red("✗")).padEnd(12 + 9); // +9 for ansi
      })
      .join("");
    console.log(m.id.padEnd(idW) + "  " + cells);
  }

  // ── Summary ─────────────────────────────────────────────────────────────
  console.log("\n" + C.bold("Resumen"));
  console.log(C.dim("ALGORITHM".padEnd(26) + "MATH (sin fallos)".padEnd(22) + "PROSE".padEnd(14) + "SCORE"));
  const ranked = [...scores].sort((a, b) => b.score.mathRate - a.score.mathRate || b.score.proseRate - a.score.proseRate);
  for (const s of ranked) {
    const math = `${s.score.mathPassed}/${s.score.mathTotal}  (${(s.score.mathRate * 100).toFixed(0)}%)`;
    const prose = `${s.score.prosePassed}/${s.score.proseTotal}`;
    const line = s.name.padEnd(26) + math.padEnd(22) + prose.padEnd(14) + (s.score.mathRate * 100).toFixed(1) + "%";
    console.log(s.id === ranked[0].id ? C.green(line) : line);
  }

  const winner = ranked[0];
  console.log("\n" + C.cyan("→ Mejor algoritmo: ") + C.bold(winner.name) + C.dim(` (id: ${winner.id})`));

  if (write) {
    patchDefault(winner.id);
    writeBenchmark(ranked, gt, pdfPath);
    console.log(C.green(`✓ DEFAULT_ALGORITHM_ID actualizado a "${winner.id}" en src/algorithms/registry.ts`));
    console.log(C.green(`✓ Resultados escritos en src/benchmark.json`));
  } else {
    console.log(C.dim("  (usa `pnpm eval --write` para fijarlo como predeterminado en la app)"));
  }
}

function patchDefault(id: string) {
  const file = resolve(ROOT, "src/algorithms/registry.ts");
  let src = readFileSync(file, "utf8");
  src = src.replace(/(export const DEFAULT_ALGORITHM_ID = )"[^"]*";/, `$1"${id}";`);
  writeFileSync(file, src);
}

function writeBenchmark(ranked: { id: string; name: string; score: AlgoScore }[], gt: Gt, pdfPath: string) {
  const data = {
    generatedAt: new Date().toISOString(),
    source: pdfPath.split("/").pop(),
    mathTotal: gt.math.length,
    winner: ranked[0].id,
    algorithms: ranked.map((r) => ({
      id: r.id,
      name: r.name,
      mathPassed: r.score.mathPassed,
      mathTotal: r.score.mathTotal,
      mathRate: Math.round(r.score.mathRate * 1000) / 10,
    })),
  };
  writeFileSync(resolve(ROOT, "src/benchmark.json"), JSON.stringify(data, null, 2) + "\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
