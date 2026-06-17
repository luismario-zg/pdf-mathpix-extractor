import { defineConfig } from "vite";

// PDF.js ships a web worker that Vite must treat as an asset/worker.
// We keep the config minimal: a static, fully client-side SPA.
export default defineConfig({
  // Served from https://luismario-zg.github.io/pdf-mathpix-extractor/
  base: "/pdf-mathpix-extractor/",
  build: {
    target: "es2022",
    sourcemap: true,
  },
  worker: {
    format: "es",
  },
  optimizeDeps: {
    include: ["pdfjs-dist", "katex", "markdown-it"],
  },
});
