import assert from "node:assert/strict";
import { test } from "node:test";
import { indexLegalProvisions } from "@/lib/documents/legal-provision-indexer";

test("indexes Mongolian chapter, article, section and clause text with exact page references", () => {
  const provisions = indexLegalProvisions("law-1", [
    {
      pageNumber: 1,
      text: [
        "НЭГДҮГЭЭР БҮЛЭГ. НИЙТЛЭГ ҮНДЭСЛЭЛ",
        "1 дүгээр зүйл. Хуулийн зорилт",
        "1.1. Төсвийн ил тод байдлыг хангана.",
        "а) Тайланг нийтэлнэ.",
      ].join("\n"),
    },
    {
      pageNumber: 2,
      text: "Энэ хуулийн хэрэгжилтийг хангана.\n1.2. Мэдээллийг нээлттэй байршуулна.",
    },
  ]);

  const chapter = provisions.find((item) => item.provisionType === "chapter");
  const article = provisions.find((item) => item.provisionType === "article");
  const section = provisions.find((item) => item.provisionType === "section");
  const clause = provisions.find((item) => item.provisionType === "clause");

  assert.equal(chapter?.chapterTitle, "НЭГДҮГЭЭР БҮЛЭГ. НИЙТЛЭГ ҮНДЭСЛЭЛ");
  assert.equal(article?.articleNumber, "1");
  assert.deepEqual(article?.pageNumbers, [1, 2]);
  assert.match(article?.sourceText ?? "", /Хуулийн зорилт/u);
  assert.match(article?.sourceText ?? "", /Энэ хуулийн хэрэгжилтийг хангана/u);
  assert.equal(section?.sectionNumber, "1.1");
  assert.deepEqual(section?.pageNumbers, [1]);
  assert.equal(clause?.clauseNumber, "а");
  assert.equal(clause?.sectionNumber, "1.1");
  assert.deepEqual(clause?.pageNumbers, [1, 2]);
  assert.match(clause?.sourceText ?? "", /^а\) Тайланг нийтэлнэ\./u);
});

test("does not invent article numbers for unnumbered text", () => {
  const provisions = indexLegalProvisions("law-2", [{
    pageNumber: 4,
    text: "Төсвийн тайланг нийтэлнэ.",
  }]);

  assert.equal(provisions.length, 1);
  assert.equal(provisions[0].provisionType, "unclassified");
  assert.equal(provisions[0].articleNumber, undefined);
  assert.equal(provisions[0].sourceText, "Төсвийн тайланг нийтэлнэ.");
});
