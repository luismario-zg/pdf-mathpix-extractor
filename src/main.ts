import "katex/dist/katex.min.css";
import "./ui/style.css";
import { ALGORITHMS, defaultAlgorithm, getAlgorithm } from "./algorithms/registry";
import { parseArrayBuffer } from "./core/parse.browser";
import { renderMarkdown } from "./core/render";
import { toLatex } from "./core/exporters/latex";
import { toGoogleDocsHtml } from "./core/exporters/gdocs";
import type { ParsedDocument } from "./core/types";
import benchmark from "./benchmark.json";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const fileInput = $<HTMLInputElement>("#file");
const dropzone = $<HTMLDivElement>("#dropzone");
const algoSelect = $<HTMLSelectElement>("#algo");
const algoDesc = $<HTMLParagraphElement>("#algo-desc");
const pagesInput = $<HTMLInputElement>("#pages");
const extractBtn = $<HTMLButtonElement>("#extract");
const statusEl = $<HTMLDivElement>("#status");
const outputEl = $<HTMLElement>("#output");
const previewEl = $<HTMLDivElement>("#preview");
const markdownEl = $<HTMLTextAreaElement>("#markdown");

let pdfBytes: ArrayBuffer | null = null;
let pdfName = "documento";
let parsed: ParsedDocument | null = null;
let parsedKey = ""; // file+pages signature so we re-parse only when needed
let currentMarkdown = "";

// ── Algorithm selector ──────────────────────────────────────────────────────
function populateAlgorithms() {
  const def = defaultAlgorithm();
  for (const algo of ALGORITHMS) {
    const opt = document.createElement("option");
    opt.value = algo.id;
    opt.textContent = algo.id === def.id ? `${algo.name}  ★ mejor en benchmark` : algo.name;
    if (algo.id === def.id) opt.selected = true;
    algoSelect.append(opt);
  }
  updateAlgoDesc();
}
function updateAlgoDesc() {
  algoDesc.textContent = getAlgorithm(algoSelect.value)?.description ?? "";
}
algoSelect.addEventListener("change", updateAlgoDesc);

// ── Benchmark table ─────────────────────────────────────────────────────────
function renderBenchmark() {
  const rows = benchmark.algorithms
    .map((a) => {
      const win = a.id === benchmark.winner;
      return `<tr>
        <td class="${win ? "win" : ""}">${a.name}${win ? " ★" : ""}</td>
        <td>${a.mathPassed}/${a.mathTotal}</td>
        <td><strong>${a.mathRate}%</strong></td>
        <td style="width:40%"><div class="bar" style="width:${a.mathRate}%"></div></td>
      </tr>`;
    })
    .join("");
  $<HTMLDivElement>("#benchmark").innerHTML = `
    <p style="margin:0 0 .5rem">Resultados sobre <code>${benchmark.source}</code> — ${benchmark.mathTotal} ecuaciones de referencia
    (tasa de extracción <em>sin fallos</em>):</p>
    <table><thead><tr><th>Algoritmo</th><th>Aciertos</th><th>Tasa</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}

// ── File handling ───────────────────────────────────────────────────────────
async function loadFile(file: File) {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    setStatus("Por favor selecciona un archivo PDF.", true);
    return;
  }
  pdfBytes = await file.arrayBuffer();
  pdfName = file.name.replace(/\.pdf$/i, "");
  parsed = null;
  parsedKey = "";
  extractBtn.disabled = false;
  setStatus(`Cargado: <strong>${file.name}</strong> · listo para extraer.`);
  $<HTMLElement>("#dz-hint").textContent = file.name;
}

dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") fileInput.click();
});
fileInput.addEventListener("change", () => {
  if (fileInput.files?.[0]) void loadFile(fileInput.files[0]);
});
["dragover", "dragenter"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropzone.classList.add("drag");
  }),
);
["dragleave", "drop"].forEach((ev) =>
  dropzone.addEventListener(ev, (e) => {
    e.preventDefault();
    dropzone.classList.remove("drag");
  }),
);
dropzone.addEventListener("drop", (e) => {
  const file = (e as DragEvent).dataTransfer?.files?.[0];
  if (file) void loadFile(file);
});

// ── Page range parsing ──────────────────────────────────────────────────────
function parsePageRange(input: string, max: number): number[] | undefined {
  const text = input.trim();
  if (!text) return undefined;
  const pages = new Set<number>();
  for (const part of text.split(",")) {
    const range = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const a = Math.max(1, +range[1]);
      const b = Math.min(max, +range[2]);
      for (let i = a; i <= b; i++) pages.add(i);
    } else if (/^\d+$/.test(part.trim())) {
      const n = +part.trim();
      if (n >= 1 && n <= max) pages.add(n);
    }
  }
  return pages.size ? [...pages].sort((a, b) => a - b) : undefined;
}

// ── Extraction ──────────────────────────────────────────────────────────────
async function extract() {
  if (!pdfBytes) return;
  extractBtn.disabled = true;
  const pagesText = pagesInput.value;
  const key = `${pdfName}::${pagesText}`;

  try {
    if (!parsed || parsedKey !== key) {
      setProgress("Analizando PDF…", 0);
      // PDF.js consumes the buffer; clone so re-runs keep working.
      const buf = pdfBytes.slice(0);
      const probe = await parseArrayBuffer(buf.slice(0), [1]); // cheap: page count via first page parse
      const max = probe.numPages;
      const pages = parsePageRange(pagesText, max);
      parsed = await parseArrayBuffer(pdfBytes.slice(0), pages, (done, total) => setProgress(`Analizando página ${done}/${total}…`, done / total));
      parsedKey = key;
    }
    const algo = getAlgorithm(algoSelect.value) ?? defaultAlgorithm();
    setStatus(`Extrayendo con <strong>${algo.name}</strong>…`);
    const result = algo.extract(parsed);
    currentMarkdown = result.markdown;
    showResult(currentMarkdown);
    setStatus(`Listo · ${parsed.pages.length} página(s) · algoritmo <strong>${algo.name}</strong>.`);
  } catch (err) {
    console.error(err);
    setStatus(`Error al procesar el PDF: ${(err as Error).message}`, true);
  } finally {
    extractBtn.disabled = false;
  }
}
extractBtn.addEventListener("click", () => void extract());

function showResult(markdown: string) {
  outputEl.hidden = false;
  markdownEl.value = markdown;
  previewEl.innerHTML = renderMarkdown(markdown);
  outputEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// Re-render preview when the user edits the markdown by hand.
markdownEl.addEventListener("input", () => {
  currentMarkdown = markdownEl.value;
  previewEl.innerHTML = renderMarkdown(currentMarkdown);
});

// ── Tabs ────────────────────────────────────────────────────────────────────
document.querySelectorAll<HTMLButtonElement>(".tab").forEach((tab) =>
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    $<HTMLDivElement>(`#tab-${tab.dataset.tab}`).classList.add("active");
  }),
);

// ── Exports ─────────────────────────────────────────────────────────────────
function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

document.querySelectorAll<HTMLButtonElement>("[data-export]").forEach((btn) =>
  btn.addEventListener("click", async () => {
    if (!currentMarkdown) return;
    const kind = btn.dataset.export;
    if (kind === "copy") {
      await navigator.clipboard.writeText(currentMarkdown);
      const prev = btn.textContent;
      btn.textContent = "¡Copiado!";
      setTimeout(() => (btn.textContent = prev), 1200);
    } else if (kind === "md") {
      download(`${pdfName}.md`, currentMarkdown, "text/markdown");
    } else if (kind === "tex") {
      download(`${pdfName}.tex`, toLatex(currentMarkdown, { title: pdfName }), "application/x-tex");
    } else if (kind === "gdoc") {
      download(`${pdfName}.gdoc.html`, toGoogleDocsHtml(currentMarkdown, { title: pdfName }), "text/html");
    }
  }),
);

// ── Status helpers ──────────────────────────────────────────────────────────
function setStatus(html: string, error = false) {
  statusEl.hidden = false;
  statusEl.classList.toggle("error", error);
  statusEl.innerHTML = html;
}
function setProgress(label: string, frac: number) {
  statusEl.hidden = false;
  statusEl.classList.remove("error");
  statusEl.innerHTML = `${label}<div class="progress"><div style="width:${Math.round(frac * 100)}%"></div></div>`;
}

// smooth-scroll for the "contribute" link
document.querySelectorAll<HTMLAnchorElement>("[data-scroll]").forEach((a) =>
  a.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelector(a.getAttribute("href")!)?.scrollIntoView({ behavior: "smooth" });
  }),
);

populateAlgorithms();
renderBenchmark();
