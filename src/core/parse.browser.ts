/**
 * Browser-side PDF loader. Configures the PDF.js worker (via a Vite `?url`
 * import) and hands the document to the shared `buildParsedDocument`.
 */
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { buildParsedDocument, type PdfDocumentProxy } from "./parse";
import type { ParsedDocument } from "./types";

GlobalWorkerOptions.workerSrc = workerUrl;

export async function parseArrayBuffer(buf: ArrayBuffer, pages?: number[], onProgress?: (done: number, total: number) => void): Promise<ParsedDocument> {
  const pdf = (await getDocument({ data: new Uint8Array(buf), useSystemFonts: false }).promise) as unknown as PdfDocumentProxy;
  return buildParsedDocument(pdf, pages, onProgress);
}
