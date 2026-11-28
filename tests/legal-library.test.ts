import assert from "node:assert/strict";
import { test } from "node:test";
import { LegalDocumentInputError, sanitizeOriginalFileName, uploadLegalPdf } from "@/lib/documents/legal-library";

test("rejects non-PDF uploads before creating files or changing library records", async () => {
  await assert.rejects(
    uploadLegalPdf("not-a-pdf.pdf", new TextEncoder().encode("not a PDF"), {
      title: "Туршилтын хууль",
      documentType: "law",
      effectiveDate: null,
      replacementDate: null,
      sourceUrl: null,
    }),
    (error: unknown) => {
      assert.ok(error instanceof LegalDocumentInputError);
      assert.equal(error.status, 415);
      return true;
    },
  );
});

test("sanitizes uploaded filenames without using them as storage paths", () => {
  assert.equal(sanitizeOriginalFileName("..\\private\\law.pdf"), ".._private_law.pdf");
});
