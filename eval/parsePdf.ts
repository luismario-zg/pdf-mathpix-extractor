/**
 * Node-side PDF loader for the eval harness.
 *
 * Opens a PDF with the PDF.js legacy build and hands the document proxy to the
 * shared `buildParsedDocument`. The browser does the exact same thing with the
 * worker build — algorithms never see the difference.
 */
import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildParsedDocument, type PdfDocumentProxy } from "../src/core/parse";
import type { ParsedDocument } from "../src/core/types";

export async function parsePdfFile(path: string, pages?: number[]): Promise<ParsedDocument> {
  const data = new Uint8Array(readFileSync(path));
  const pdf = (await getDocument({ data, useSystemFonts: false }).promise) as unknown as PdfDocumentProxy;
  return buildParsedDocument(pdf, pages);
}
