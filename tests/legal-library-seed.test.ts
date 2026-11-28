import assert from "node:assert/strict";
import { test } from "node:test";
import { importLegalLibrarySeeds } from "@/lib/documents/legal-library";
import { LEGAL_LIBRARY_SEED_DOCUMENTS, LEGAL_LIBRARY_SEED_PROVISIONS } from "@/lib/documents/legal-library-seed";
import { readLegalLibraryData } from "@/lib/crawler/storage";

test("imports the supplied laws and provisions into Legal Library without overwriting existing records", async () => {
  const before = await readLegalLibraryData();
  await importLegalLibrarySeeds();
  const stored = await readLegalLibraryData();

  for (const document of before.documents) {
    assert.deepEqual(stored.documents.find((item) => item.id === document.id), document);
  }
  for (const provision of before.provisions) {
    assert.deepEqual(stored.provisions.find((item) => item.id === provision.id), provision);
  }

  const importedDocuments = stored.documents.filter((item) =>
    LEGAL_LIBRARY_SEED_DOCUMENTS.some((seed) => seed.id === item.id),
  );
  const importedProvisions = stored.provisions.filter((item) =>
    LEGAL_LIBRARY_SEED_PROVISIONS.some((seed) => seed.id === item.id),
  );
  assert.equal(importedDocuments.length, 7);
  assert.equal(importedProvisions.length, 44);
  assert.equal(importedDocuments.filter((item) => item.verificationStatus === "verified").length, 0);
  assert.equal(importedDocuments.filter((item) => item.verificationStatus === "needs_review").length, 7);
  assert.equal(importedProvisions.filter((item) => item.verificationStatus === "verified").length, 0);
  assert.equal(importedProvisions.filter((item) => item.verificationStatus === "needs_review").length, 44);

  const civilClause = importedProvisions.find((item) => item.id === "seed-civil-code-189-3");
  assert.equal(
    civilClause?.sourceText,
    "ЗӨВШӨӨРЛИЙН ҮНДСЭН ДЭЭР БАЙГУУЛСАН ГЭРЭЭ НЬ ЭРХ БҮХИЙ БАЙГУУЛЛАГААС ЗӨВШӨӨРЛИЙГ АВСНААР ХҮЧИН ТӨГӨЛДӨР БОЛНО.",
  );
  assert.ok(importedDocuments.every((item) => item.effectiveDate === null && item.replacementDate === null && item.version === null));
  assert.ok(importedProvisions.every((item) =>
    item.sourceUrl?.startsWith("https://legalinfo.mn/") &&
    item.effectiveFrom === null &&
    item.effectiveTo === null &&
    item.version === null &&
    item.pageNumbers.length === 0,
  ));

  const auditPlaceholders = importedProvisions.filter((item) => item.legalDocumentId === "seed-state-audit-law");
  assert.deepEqual(auditPlaceholders.map((item) => item.articleNumber), ["20.1", "20.2", "20.3", "20.4", "20.5", "21.1"]);
  assert.ok(auditPlaceholders.every((item) => item.sourceText === ""));

  await importLegalLibrarySeeds();
  const importedAgain = await readLegalLibraryData();
  assert.equal(importedAgain.documents.length, stored.documents.length);
  assert.equal(importedAgain.provisions.length, stored.provisions.length);
});
