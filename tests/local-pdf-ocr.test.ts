import assert from "node:assert/strict";
import { test } from "node:test";
import { classifyOcrResult } from "@/lib/documents/local-pdf-ocr";
import { getPageTextForAnalysis, shouldOcrPdfPage } from "@/lib/documents/pdf-page-text";

test("classifies short OCR output as failed and low-confidence text for review", () => {
  assert.equal(classifyOcrResult("богино текст", 99), "failed");
  assert.equal(classifyOcrResult("Гэрээний төлбөрийн нөхцөл 2020 оны 6 дугаар сарын 10", 64), "needs_review");
  assert.equal(classifyOcrResult("Гэрээний төлбөрийн нөхцөл 2020 оны 6 дугаар сарын 10", 65), "success");
});

test("OCRs short or repeated-header pages but skips text-rich pages", () => {
  const repeatedPages = [1, 2, 3].map((pageNumber) => ({
    pageNumber,
    text: "ЭТТ - ШИЛЭН КОМПАНИ",
  }));
  assert.equal(shouldOcrPdfPage(repeatedPages[0], repeatedPages), true);

  const textRichPage = {
    pageNumber: 1,
    text: "Гэрээний үндсэн заалт болон төлбөрийн нөхцөл. ".repeat(5),
  };
  assert.equal(shouldOcrPdfPage(textRichPage, [textRichPage]), false);
});

test("uses page-numbered OCR text for evidence and rejects failed OCR header text", () => {
  assert.equal(
    getPageTextForAnalysis({
      pageNumber: 7,
      text: "ЭТТ - ШИЛЭН КОМПАНИ",
      ocrText: "7.1 Гэрээний үнийг 60 ам.доллароор тогтооно.",
      ocrStatus: "needs_review",
    }),
    "7.1 Гэрээний үнийг 60 ам.доллароор тогтооно.",
  );
  assert.equal(
    getPageTextForAnalysis({
      pageNumber: 7,
      text: "ЭТТ - ШИЛЭН КОМПАНИ",
      ocrStatus: "failed",
    }),
    "",
  );
});
