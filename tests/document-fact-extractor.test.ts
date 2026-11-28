import assert from "node:assert/strict";
import { test } from "node:test";
import { extractDocumentFacts } from "@/lib/documents/fact-extractor";

test("extracts Mongolian contract facts with exact source lines and page references", () => {
  const facts = extractDocumentFacts([{
    pageNumber: 7,
    text: [
      "Гэрээний дугаар: ХХ-2026/03",
      "Захиалагч: Монгол Улсын байгууллага",
      "Гэрээ байгуулсан огноо: 2026-03-15",
      "Хүчин төгөлдөр болох огноо: 2026-03-20",
      "Гэрээ дуусах огноо: 2027-03-15",
      "Гэрээний нийт үнийн дүн: 3,500,000 төгрөг",
      "Гүйцэтгэгч нь тайлан хүргэх үүрэг хүлээнэ.",
      "Төлбөрийн нөхцөл: урьдчилгаа төлбөр 20 хувь.",
      "Барааг 2026-04-15-ны дотор хүлээлгэн өгнө.",
      "Нэмэлт өөрчлөлт: 2026-05-01",
    ].join("\n"),
  }]);

  const fact = (type: string) => facts.find((item) => item.type === type);
  assert.equal(fact("contract_number")?.value, "ХХ-2026/03");
  assert.equal(fact("party")?.value, "Монгол Улсын байгууллага");
  assert.equal(fact("signing_date")?.value, "2026-03-15");
  assert.equal(fact("effective_date")?.value, "2026-03-20");
  assert.equal(fact("expiry_date")?.value, "2027-03-15");
  assert.equal(fact("amount")?.value, "3,500,000 төгрөг");
  assert.equal(fact("delivery_schedule")?.pageNumber, 7);
  assert.equal(fact("amendment")?.exactText, "Нэмэлт өөрчлөлт: 2026-05-01");
  assert.ok(facts.every((item) => item.confidence === "low" && item.pageNumber === 7));
});

test("does not invent missing parties, dates, amounts, or obligations", () => {
  const facts = extractDocumentFacts([{
    pageNumber: 2,
    text: "Төсөв 2026 онд батлагдсан. Дүн болон талуудын нэр энэ хуудсанд байхгүй.",
  }]);

  assert.deepEqual(facts, []);
});

test("extracts registration, duration, penalty, liability, termination, extension, and approval evidence", () => {
  const facts = extractDocumentFacts([{
    pageNumber: 4,
    text: [
      "Регистрийн дугаар: 1234567",
      "Гэрээний хүчинтэй хугацаа: 24 сар",
      "Хугацаа хэтэрсэн хоног тутамд алданги төлнө.",
      "Талууд учирсан хохирлыг нөхөн төлөх хариуцлага хүлээнэ.",
      "Талууд гэрээг цуцлах эрхтэй.",
      "Гэрээний хугацааг бичгээр тохиролцон сунгана.",
      "Эрх бүхий байгууллагын зөвшөөрөл авна.",
      "Нэхэмжлэхийг хавсралтаар ирүүлнэ.",
    ].join("\n"),
  }]);

  const byType = (type: string) => facts.find((fact) => fact.type === type);
  assert.equal(byType("registration_number")?.exactText, "Регистрийн дугаар: 1234567");
  assert.equal(byType("contract_duration")?.exactText, "Гэрээний хүчинтэй хугацаа: 24 сар");
  assert.equal(byType("penalty")?.pageNumber, 4);
  assert.equal(byType("liability")?.pageNumber, 4);
  assert.equal(byType("termination")?.pageNumber, 4);
  assert.equal(byType("extension")?.pageNumber, 4);
  assert.equal(byType("approval")?.pageNumber, 4);
  assert.equal(byType("supporting_document")?.exactText, "Нэхэмжлэхийг хавсралтаар ирүүлнэ.");
});
