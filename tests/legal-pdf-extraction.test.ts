import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import PDFDocument from "pdfkit";
import { test } from "node:test";
import { extractPdfPages } from "@/lib/crawler/document-analyzer";
import { indexLegalProvisions } from "@/lib/documents/legal-provision-indexer";

const projectRequire = createRequire(path.join(process.cwd(), "package.json"));
const mongolianFont = projectRequire.resolve("@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf");

function createPdf(pageTexts: string[]): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ autoFirstPage: false, margin: 48 });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.once("error", reject);
    pdf.once("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    pdf.registerFont("Mongolian", mongolianFont);
    for (const text of pageTexts) {
      pdf.addPage();
      pdf.font("Mongolian").fontSize(12).text(text);
    }
    pdf.end();
  });
}

test("extracts Mongolian Cyrillic into page-numbered legal provisions", async () => {
  const pdf = await createPdf([
    [
      "НЭГДҮГЭЭР БҮЛЭГ. НИЙТЛЭГ ҮНДЭСЛЭЛ",
      "1 дүгээр зүйл. Хуулийн зорилт",
      "1.1. Төсвийн ил тод байдлыг хангана.",
    ].join("\n"),
    "1.2. Тайланг нийтэлнэ.",
  ]);
  const extraction = await extractPdfPages(pdf, { maxPages: 5, maxTextLength: 20_000, timeoutMs: 10_000 });

  assert.equal(extraction.extractionError, undefined);
  assert.equal(extraction.pageCount, 2);
  assert.deepEqual(extraction.pages.map((page) => page.pageNumber), [1, 2]);
  assert.match(extraction.pages[0].text, /Төсвийн ил тод байдлыг хангана/u);
  assert.match(extraction.pages[1].text, /Тайланг нийтэлнэ/u);

  const provisions = indexLegalProvisions("legal-doc-1", extraction.pages);
  const article = provisions.find((provision) => provision.provisionType === "article");
  assert.equal(article?.articleNumber, "1");
  assert.deepEqual(article?.pageNumbers, [1, 2]);
  assert.match(article?.sourceText ?? "", /1 дүгээр зүйл\. Хуулийн зорилт/u);
  assert.match(article?.sourceText ?? "", /1\.2\. Тайланг нийтэлнэ/u);
});

test("marks page-limit extraction as incomplete instead of claiming full coverage", async () => {
  const pdf = await createPdf(["Эхний хуудас.", "Хоёр дахь хуудас."]);
  const extraction = await extractPdfPages(pdf, { maxPages: 1, maxTextLength: 20_000, timeoutMs: 10_000 });

  assert.equal(extraction.pageCount, 2);
  assert.equal(extraction.extractedPageCount, 1);
  assert.equal(extraction.truncated, true);
  assert.equal(extraction.pages.length, 1);
});
