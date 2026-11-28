import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DOCUMENT_ANALYSIS_PDF_MAX_BYTES,
} from "@/lib/documents/document-analysis-limits";
import {
  UploadedDocumentInputError,
  validateAnalysisPdfSize,
} from "@/lib/documents/document-analysis";

test("accepts a 30 MiB PDF size and the exact 50 MiB maximum", () => {
  assert.doesNotThrow(() => validateAnalysisPdfSize(30 * 1024 * 1024));
  assert.doesNotThrow(() => validateAnalysisPdfSize(DOCUMENT_ANALYSIS_PDF_MAX_BYTES));
});

test("rejects a PDF larger than 50 MiB with HTTP 413", () => {
  assert.throws(
    () => validateAnalysisPdfSize(DOCUMENT_ANALYSIS_PDF_MAX_BYTES + 1),
    (error: unknown) => error instanceof UploadedDocumentInputError && error.status === 413,
  );
});
