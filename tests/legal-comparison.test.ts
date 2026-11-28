import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  LegalLibraryDocument,
  LegalProvision,
  UploadedAnalysisDocument,
} from "@/types";
import { buildLegalComparisonReport } from "@/lib/documents/legal-comparison";

function makeDocument(overrides: Partial<UploadedAnalysisDocument> = {}): UploadedAnalysisDocument {
  return {
    id: "uploaded-1",
    title: "Туршилтын гэрээ",
    category: "contract",
    originalFileName: "contract.pdf",
    storedFileName: "uploaded-1.pdf",
    fileSizeBytes: 1200,
    uploadedAt: "2026-03-15T00:00:00.000Z",
    pageCount: 2,
    extractedPageCount: 2,
    extractionStatus: "parsed",
    pages: [
      { pageNumber: 1, text: "Гэрээ байгуулсан огноо: 2026-03-15" },
      { pageNumber: 2, text: "Төлбөрийн нөхцөл: гүйцэтгэгч хүргэлтийн баталгаат төлбөр." },
    ],
    facts: [
      {
        id: "fact-date",
        type: "signing_date",
        value: "2026-03-15",
        pageNumber: 1,
        exactText: "Гэрээ байгуулсан огноо: 2026-03-15",
        confidence: "low",
      },
      {
        id: "fact-payment",
        type: "payment_condition",
        value: "гүйцэтгэгч хүргэлтийн баталгаат төлбөр",
        pageNumber: 2,
        exactText: "Төлбөрийн нөхцөл: гүйцэтгэгч хүргэлтийн баталгаат төлбөр.",
        confidence: "low",
      },
    ],
    ...overrides,
  };
}

function makeLegalDocument(overrides: Partial<LegalLibraryDocument> = {}): LegalLibraryDocument {
  return {
    id: "law-1",
    title: "Худалдан авах ажиллагааны тухай хууль",
    documentType: "хууль",
    effectiveDate: "2020-01-01",
    replacementDate: null,
    sourceUrl: "https://example.gov.mn/law.pdf",
    verificationStatus: "verified",
    verificationNote: "Албан эхтэй тулгасан",
    originalFileName: "law.pdf",
    storedFileName: "law-1.pdf",
    fileSizeBytes: 2000,
    uploadedAt: "2026-01-01T00:00:00.000Z",
    pageCount: 4,
    extractedPageCount: 4,
    extractionStatus: "parsed",
    pages: [{ pageNumber: 3, text: "Төлбөрийн нөхцөл, гүйцэтгэгч болон хүргэлтийн тухай заалт." }],
    ...overrides,
  };
}

function makeProvision(overrides: Partial<LegalProvision> = {}): LegalProvision {
  return {
    id: "provision-1",
    legalDocumentId: "law-1",
    provisionType: "article",
    articleNumber: "12",
    pageNumbers: [3],
    sourceText: "Төлбөрийн нөхцөл, гүйцэтгэгч болон хүргэлтийн тухай заалт.",
    ...overrides,
  };
}

test("emits only a cautious, evidence-linked possible risk for two shared substantive terms", () => {
  const report = buildLegalComparisonReport(
    makeDocument(),
    [makeLegalDocument()],
    [makeProvision()],
    new Date("2026-04-01T00:00:00.000Z"),
  );

  assert.equal(report.status, "possible_risk");
  assert.equal(report.findings.length, 1);
  assert.equal(report.findings[0].status, "possible_risk");
  assert.notEqual(report.findings[0].status, "potential_violation");
  assert.equal(report.findings[0].legalProvision.exactText, makeProvision().sourceText);
  assert.deepEqual(report.findings[0].legalProvision.pageNumbers, [3]);
  assert.equal(report.findings[0].documentPassage.exactText, makeDocument().facts[1].exactText);
  assert.equal(report.findings[0].documentPassage.pageNumber, 2);
  assert.equal(report.findings[0].humanLegalReviewRequired, true);
});

test("does not treat one shared word as sufficient comparison evidence", () => {
  const document = makeDocument({
    facts: [
      makeDocument().facts[0],
      {
        id: "fact-single",
        type: "obligation",
        value: "гүйцэтгэгч",
        pageNumber: 2,
        exactText: "гүйцэтгэгч",
        confidence: "low",
      },
    ],
  });
  const report = buildLegalComparisonReport(
    document,
    [makeLegalDocument()],
    [makeProvision()],
    new Date("2026-04-01T00:00:00.000Z"),
  );

  assert.equal(report.status, "insufficient_evidence");
  assert.deepEqual(report.findings, []);
});

test("requires a signing or effective date before selecting a law version", () => {
  const document = makeDocument({
    facts: makeDocument().facts.filter((fact) => fact.type !== "signing_date"),
  });
  const report = buildLegalComparisonReport(
    document,
    [makeLegalDocument()],
    [makeProvision()],
  );

  assert.equal(report.status, "unverified");
  assert.equal(report.findings.length, 0);
  assert.match(report.missingEvidence.join(" "), /огноо/iu);
});

test("requires a verified, readable legal version effective on the event date", () => {
  const fixtures = [
    makeLegalDocument({ verificationStatus: "requires_review" }),
    makeLegalDocument({ effectiveDate: null }),
    makeLegalDocument({ extractionStatus: "incomplete" }),
    makeLegalDocument({ effectiveDate: "2027-01-01" }),
    makeLegalDocument({ replacementDate: "2026-03-01" }),
  ];

  for (const legalDocument of fixtures) {
    const report = buildLegalComparisonReport(
      makeDocument(),
      [legalDocument],
      [makeProvision()],
    );
    assert.equal(report.status, "unverified");
    assert.deepEqual(report.findings, []);
  }
});

test("reports missing document extraction as unverified, not as a legal finding", () => {
  const report = buildLegalComparisonReport(
    makeDocument({ extractionStatus: "ocr_required" }),
    [makeLegalDocument()],
    [makeProvision()],
  );

  assert.equal(report.status, "unverified");
  assert.equal(report.findings.length, 0);
  assert.match(report.missingEvidence.join(" "), /OCR/iu);
});

test("does not conclude no issue when no legal provision matches the extracted facts", () => {
  const report = buildLegalComparisonReport(
    makeDocument(),
    [makeLegalDocument()],
    [makeProvision({ sourceText: "Ил тод байдлын тайлангийн бүтэц, нийтлэх хугацаа." })],
  );

  assert.equal(report.status, "insufficient_evidence");
  assert.notEqual(report.status, "no_issue_detected");
  assert.deepEqual(report.findings, []);
});
