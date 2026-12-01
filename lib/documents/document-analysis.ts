import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  UploadedAnalysisDocument,
  UploadedAnalysisDocumentSummary,
  UploadedDocumentCategory,
} from "@/types";
import { extractPdfPages } from "@/lib/crawler/document-analyzer";
import { readUploadedAnalysisDocuments, persistUploadedAnalysisDocument } from "@/lib/crawler/storage";
import { extractDocumentFacts } from "@/lib/documents/fact-extractor";
import { getDocumentExtractionStatus } from "@/lib/documents/pdf-status";
import { getPageTextForAnalysis, shouldOcrPdfPage } from "@/lib/documents/pdf-page-text";
import { DOCUMENT_ANALYSIS_PDF_MAX_BYTES } from "@/lib/documents/document-analysis-limits";
import { sanitizeOriginalFileName } from "@/lib/documents/legal-library";

const PDF_UPLOAD_DIRECTORY = path.join(process.cwd(), "data", "uploads");
const DOCUMENT_CATEGORIES: readonly UploadedDocumentCategory[] = [
  "contract",
  "audit_report",
  "procurement",
  "financial",
  "amendment",
  "appendix",
  "other",
];

export class UploadedDocumentInputError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "UploadedDocumentInputError";
    this.status = status;
  }
}

export function isUploadedDocumentCategory(value: string): value is UploadedDocumentCategory {
  return DOCUMENT_CATEGORIES.some((category) => category === value);
}

export function validateAnalysisPdfSize(size: number): void {
  if (!Number.isSafeInteger(size) || size <= 0 || size > DOCUMENT_ANALYSIS_PDF_MAX_BYTES) {
    throw new UploadedDocumentInputError("PDF файл хоосон эсвэл 50 MiB хэмжээнээс их байна.", 413);
  }
}

export function summarizeUploadedDocument(
  document: UploadedAnalysisDocument,
): UploadedAnalysisDocumentSummary {
  const { pages, ...summary } = document;
  return {
    ...summary,
    textPreview: pages
      .map((page) => getPageTextForAnalysis(page) || page.text.trim())
      .join("\n")
      .slice(0, 320),
    ocrPages: pages.map((page) => ({
      pageNumber: page.pageNumber,
      textLength: Math.max(page.text.length, page.ocrText?.length ?? 0),
      ocrStatus: page.ocrStatus ?? (shouldOcrPdfPage(page, pages) ? "pending" : "skipped"),
      ...(page.ocrText ? { ocrText: page.ocrText } : {}),
      ...(page.ocrConfidence === undefined ? {} : { ocrConfidence: page.ocrConfidence }),
      ...(page.ocrError ? { ocrError: page.ocrError } : {}),
    })),
  };
}

export async function listUploadedDocuments(): Promise<UploadedAnalysisDocumentSummary[]> {
  const documents = await readUploadedAnalysisDocuments();
  return documents.map(summarizeUploadedDocument);
}

export async function uploadAnalysisPdf(
  originalFileName: string,
  category: UploadedDocumentCategory,
  bytes: Uint8Array,
): Promise<UploadedAnalysisDocument> {
  if (!isUploadedDocumentCategory(category)) {
    throw new UploadedDocumentInputError("Баримтын төрөл буруу байна.");
  }
  validateAnalysisPdfSize(bytes.byteLength);
  if (Buffer.from(bytes.subarray(0, 5)).toString("ascii") !== "%PDF-") {
    throw new UploadedDocumentInputError("Оруулсан файл PDF форматтай биш байна.", 415);
  }

  const id = randomUUID();
  const storedFileName = `${id}.pdf`;
  const storedFilePath = path.join(PDF_UPLOAD_DIRECTORY, storedFileName);
  const extraction = await extractPdfPages(bytes, {
    maxPages: 100,
    maxTextLength: 1_000_000,
    timeoutMs: 20_000,
  });
  const document: UploadedAnalysisDocument = {
    id,
    title: extraction.title?.slice(0, 200) || sanitizeOriginalFileName(originalFileName).replace(/\.pdf$/iu, ""),
    category,
    originalFileName: sanitizeOriginalFileName(originalFileName),
    storedFileName,
    fileSizeBytes: bytes.byteLength,
    uploadedAt: new Date().toISOString(),
    pageCount: extraction.pageCount,
    extractedPageCount: extraction.extractedPageCount,
    extractionStatus: getDocumentExtractionStatus(extraction),
    ...(extraction.extractionError ? { extractionError: extraction.extractionError } : {}),
    pages: extraction.pages,
    facts: extractDocumentFacts(extraction.pages),
  };

  await mkdir(PDF_UPLOAD_DIRECTORY, { recursive: true });
  await writeFile(storedFilePath, bytes, { flag: "wx" });
  try {
    await persistUploadedAnalysisDocument(document);
  } catch (error) {
    try {
      await rm(storedFilePath, { force: true });
    } catch (cleanupError) {
      console.error("Failed to clean up an unregistered uploaded document.", cleanupError);
    }
    throw error;
  }
  return document;
}
