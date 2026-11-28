import type { LegalDocumentExtractionStatus } from "@/types";
import type { PdfPagesExtraction } from "@/lib/crawler/document-analyzer";

export function getDocumentExtractionStatus(
  extraction: Pick<
    PdfPagesExtraction,
    "extractionError" | "pageCount" | "extractedPageCount" | "truncated" | "likelyScanned" | "hasExtractableText"
  >,
): LegalDocumentExtractionStatus {
  if (extraction.extractionError) return extraction.pageCount === 0 ? "unreadable" : "incomplete";
  if (extraction.truncated || extraction.extractedPageCount < extraction.pageCount) return "incomplete";
  if (extraction.likelyScanned) return "ocr_required";
  if (!extraction.hasExtractableText) return "unreadable";
  return "parsed";
}
