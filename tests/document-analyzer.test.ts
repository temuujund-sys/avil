import assert from "node:assert/strict";
import { test } from "node:test";
import { analyzeSpreadsheet } from "@/lib/crawler/document-analyzer";

test("CSV extraction preserves transparency text and only an explicit publication date", async () => {
  const csv = new TextEncoder().encode(
    "Төрөл,Мэдээлэл\nНийтэлсэн огноо,2025-03-20\nТөсвийн гүйцэтгэл,Санхүүгийн тайлан",
  );
  const analysis = await analyzeSpreadsheet(csv, "csv");

  assert.match(analysis.textSnippet, /Төсвийн гүйцэтгэл/u);
  assert.match(analysis.textSnippet, /Санхүүгийн тайлан/u);
  assert.equal(analysis.publishedAt, "2025-03-20T00:00:00.000Z");
  assert.equal(analysis.truncated, false);
});

test("spreadsheet extraction does not infer a publication date from an undated file", async () => {
  const csv = new TextEncoder().encode("Төсөв,Гүйцэтгэл\n2025,Мэдээлэл");
  const analysis = await analyzeSpreadsheet(csv, "csv");

  assert.equal(analysis.publishedAt, undefined);
  assert.match(analysis.textSnippet, /Гүйцэтгэл/u);
});
