import assert from "node:assert/strict";
import { test } from "node:test";
import {
  executeAndPersistContractAnalysis,
  validateContractLegalAnalysisResponse,
} from "@/lib/ai/contract-analyzer";
import { AiProviderError } from "@/lib/ai/provider";
import {
  buildPreflightContractAnalysisReport,
  prepareContractLegalAnalysis,
} from "@/lib/documents/contract-analysis";
import { extractDocumentFacts } from "@/lib/documents/fact-extractor";
import { importLegalLibrarySeeds } from "@/lib/documents/legal-library";
import { readLegalLibraryData } from "@/lib/crawler/storage";
import type {
  ContractLegalAnalysisInput,
  ContractLegalAnalysisModelResponse,
  ContractLegalAnalysisReport,
  LegalLibraryDocument,
  LegalProvision,
  UploadedAnalysisDocument,
} from "@/types";
import { UploadedDocumentInputError, uploadAnalysisPdf } from "@/lib/documents/document-analysis";

const contractPageText = [
  "Гэрээ байгуулсан огноо: 2025-03-15",
  "Хүчин төгөлдөр болох огноо: 2026-03-20",
  "Төлбөрийн нөхцөл: гүйцэтгэгч хугацаанд хүргэлт төлнө.",
].join("\n");

function makeDocument(pageText = contractPageText): UploadedAnalysisDocument {
  const pages = [{ pageNumber: 1, text: pageText }];
  return {
    id: "contract-1",
    title: "Туршилтын гэрээ",
    category: "contract",
    originalFileName: "contract.pdf",
    storedFileName: "contract-1.pdf",
    fileSizeBytes: 1024,
    uploadedAt: "2026-04-01T00:00:00.000Z",
    pageCount: 1,
    extractedPageCount: 1,
    extractionStatus: "parsed",
    pages,
    facts: extractDocumentFacts(pages),
  };
}

function makeLegalDocument(
  id: string,
  title: string,
  effectiveDate: string,
  replacementDate: string,
  articleText: string,
  pageNumber: number,
): { document: LegalLibraryDocument; provision: LegalProvision } {
  return {
    document: {
      id,
      title,
      documentType: "Хууль",
      effectiveDate,
      replacementDate,
      sourceUrl: `https://legalinfo.mn/law/${id}`,
      verificationStatus: "verified",
      verificationNote: "Албан эх сурвалжтай тулгасан.",
      originalFileName: `${id}.pdf`,
      storedFileName: `${id}.pdf`,
      fileSizeBytes: 1024,
      uploadedAt: "2026-04-01T00:00:00.000Z",
      pageCount: pageNumber,
      extractedPageCount: 1,
      extractionStatus: "parsed",
      pages: [{ pageNumber, text: articleText }],
    },
    provision: {
      id: `${id}-article`,
      legalDocumentId: id,
      provisionType: "article",
      articleNumber: id === "law-old" ? "7" : "8",
      pageNumbers: [pageNumber],
      sourceText: articleText,
    },
  };
}

function makeDraft(
  input: ContractLegalAnalysisInput,
  status: "possible_risk" | "potential_legal_violation" = "possible_risk",
): ContractLegalAnalysisModelResponse {
  const contractEvidence = input.contract_evidence.find((item) => item.fact_type === "payment_condition");
  const legalProvision = input.legal_provisions[0];
  assert.ok(contractEvidence);
  assert.ok(legalProvision);
  return {
    content_observations: [{
      title: "Төлбөрийн нөхцөл",
      observation: "Гэрээнд төлбөртэй холбоотой нөхцөл дурдагдсан байна.",
      contract_evidence_id: contractEvidence.id,
      confidence: "low",
    }],
    findings: [{
      finding_title: "Төлбөрийн нөхцөлийг нягтлах",
      risk_level: "medium",
      finding_status: status,
      explanation: "Гэрээний төлбөрийн нөхцөлийг холбогдох эхтэй тулган хуульчаар нягтлах шаардлагатай.",
      contract_evidence_id: contractEvidence.id,
      legal_provision_id: legalProvision.id,
      legal_comparison_explanation: "Талуудын гүйцэтгэл болон төлбөрийн нөхцөлийг эх баримтаас харьцуулах шаардлагатай.",
      required_additional_evidence: ["Хүлээлцсэн акт болон төлбөрийн баримтыг нягтлах."],
      confidence: "low",
    }],
    missing_evidence: [],
    limitations: ["Зөвхөн эшилсэн эхүүдийг харьцуулсан."],
    verification_steps: ["Эх PDF-ийг хуульчаар тулгах."],
  };
}

function preparedFixture() {
  const contract = makeDocument();
  const oldLaw = makeLegalDocument(
    "law-old",
    "Худалдан авах ажиллагааны тухай хууль",
    "2020-01-01",
    "2026-01-01",
    "7 дугаар зүйл. Гүйцэтгэгч хугацаанд хүргэлтийн төлбөрийг авна.",
    4,
  );
  const newLaw = makeLegalDocument(
    "law-new",
    "Худалдан авах ажиллагааны тухай хуулийн шинэчилсэн найруулга",
    "2026-01-01",
    "",
    "8 дугаар зүйл. Гүйцэтгэгч хугацаанд төлбөрийн баримтыг ирүүлнэ.",
    8,
  );
  const legalDocuments = [oldLaw.document, newLaw.document];
  const provisions = [oldLaw.provision, newLaw.provision];
  const preparation = prepareContractLegalAnalysis(contract, legalDocuments, provisions);
  return { contract, legalDocuments, provisions, preparation };
}

test("selects the legal version effective on each evidenced signing and effective date", () => {
  const { preparation } = preparedFixture();
  assert.equal(preparation.status, "ready");
  assert.deepEqual(
    preparation.input?.legal_provisions.map((provision) => [
      provision.article_number,
      provision.legal_effective_date?.slice(0, 10) ?? null,
      provision.applicable_event_date?.slice(0, 10) ?? null,
      provision.legal_pdf_page,
    ]),
    [
      ["7", "2020-01-01", "2025-03-15", 4],
      ["8", "2026-01-01", "2026-03-20", 8],
    ],
  );
  assert.ok(preparation.input?.contract_evidence.every((evidence) => evidence.page_number === 1));
});

test("keeps analysis available without a signing date and blocks genuine PDF validation failures", async () => {
  await assert.rejects(
    uploadAnalysisPdf("not-a-pdf.pdf", "contract", new TextEncoder().encode("not a PDF")),
    (error: unknown) => error instanceof UploadedDocumentInputError && error.status === 415,
  );
  const { legalDocuments, provisions } = preparedFixture();
  const unreadable = {
    ...makeDocument(),
    extractionStatus: "unreadable" as const,
    extractedPageCount: 0,
    extractionError: "PDF parse failed.",
    pages: [],
    facts: [],
  };
  const unreadablePreparation = prepareContractLegalAnalysis(unreadable, legalDocuments, provisions);
  assert.equal(unreadablePreparation.status, "not_called");
  const preflightReport = buildPreflightContractAnalysisReport(unreadable, unreadablePreparation);
  assert.equal(preflightReport.status, "not_called");
  assert.equal(preflightReport.ai_called, false);
  assert.ok(preflightReport.not_called_reason);

  const undated = makeDocument("Төлбөрийн нөхцөл: гүйцэтгэгч хугацаанд хүргэлт төлнө.");
  const preparation = prepareContractLegalAnalysis(undated, legalDocuments, provisions);
  assert.equal(preparation.status, "ready");
  assert.deepEqual(preparation.eventDates, []);
  assert.deepEqual(preparation.input?.confirmed_signing_date, null);
  assert.ok(preparation.missingEvidence.some((item) => item.includes("Гарын үсэг зурсан огноог")));
});

test("allows content-only Gemini analysis when no applicable provision matches", () => {
  const contract = makeDocument([
    "Гэрээ байгуулсан огноо: 2025-03-15",
    "Хүчин төгөлдөр болох огноо: 2026-03-20",
    "Нийлүүлэгч барааг тогтоосон өдөр өгнө.",
  ].join("\n"));
  const { legalDocuments, provisions } = preparedFixture();
  const result = prepareContractLegalAnalysis(contract, legalDocuments, provisions);
  assert.equal(result.status, "ready");
  assert.deepEqual(result.input?.legal_provisions, []);
  assert.ok((result.input?.contract_evidence.length ?? 0) > 0);
  assert.ok(result.missingEvidence.length > 0);
});

test("runs Mongolian contract-risk analysis without a date or legal provision and hydrates exact evidence", async () => {
  const contractText = [
    "4.1 Гэрээний хугацаа 2025-01-01-ээс 2025-12-31 хүртэл байна.",
    "4.2 Нийлүүлэлтийг 2026-01-15-ны дотор гүйцэтгэнэ.",
    "7.1 Нэмэлт гэрээгээр үнийн дүнг 2025-11-20-нд өөрчилсөн.",
    "7.2 Үндсэн гэрээний үнэ болон нэмэлт гэрээний үнэ хоорондоо ялгаатай байна.",
  ].join("\n");
  const contract = makeDocument(contractText);
  const preparation = prepareContractLegalAnalysis(contract, [], []);
  assert.equal(preparation.status, "ready");
  assert.deepEqual(preparation.eventDates, []);
  assert.deepEqual(preparation.input?.legal_provisions, []);
  const pageEvidence = preparation.input?.contract_evidence.find((item) => item.fact_type === "page_text");
  assert.ok(pageEvidence);

  let saved: ContractLegalAnalysisReport | undefined;
  let providerCalled = false;
  const result = await executeAndPersistContractAnalysis(
    contract,
    preparation,
    {
      name: "test-gemini",
      async analyzeContract(input) {
        providerCalled = true;
        assert.deepEqual(input.legal_provisions, []);
        return {
          content_observations: [],
          content_risks: [
            {
              finding_title: "Гэрээний хугацаа ба нийлүүлэлтийн хугацааг тулгаж шалгах",
              risk_category: "duration_delivery_mismatch",
              risk_level: "medium",
              explanation: "Нийлүүлэлтийн хугацаа гэрээний үндсэн хугацаанаас хэтэрч байгаа эсэхийг эх баримтаас нягтлах шаардлагатай.",
              contract_evidence_ids: [pageEvidence.id],
              required_additional_evidence: ["Нэмэлт гэрээ болон хүлээлцсэн актыг шалгах."],
              confidence: "medium",
            },
            {
              finding_title: "Нэмэлт гэрээний үнийн өөрчлөлтийг тулгаж шалгах",
              risk_category: "amendment_inconsistency",
              risk_level: "high",
              explanation: "Үндсэн гэрээ болон нэмэлт гэрээний үнийн өөрчлөлтийг баримтаар тулгах шаардлагатай.",
              contract_evidence_ids: [pageEvidence.id],
              required_additional_evidence: ["Баталгаажсан нэмэлт гэрээ болон үнийн тооцоог шалгах."],
              confidence: "medium",
            },
          ],
          findings: [],
          missing_evidence: [],
          limitations: [],
          verification_steps: [],
        };
      },
    },
    async (report) => { saved = report; },
  );

  assert.equal(result.status, "completed");
  assert.equal(providerCalled, true);
  assert.equal(saved?.status, "unverified");
  assert.equal(saved?.ai_called, true);
  assert.equal(saved?.content_risks?.length, 2);
  assert.equal(saved?.content_risks?.[0].finding_status, "possible_risk");
  assert.equal(saved?.content_risks?.[0].contract_evidence[0].exact_text, contractText);
  assert.equal(saved?.content_risks?.[0].contract_evidence[0].page_number, 1);
  assert.equal(saved?.content_risks?.[0].contract_evidence[0].clause_number, "4.1");
  assert.equal(saved?.content_risks?.[1].risk_category, "amendment_inconsistency");
});

test("runs content analysis without a date and stores user-confirmed dates separately from extracted dates", async () => {
  const contract = makeDocument();
  const { legalDocuments, provisions } = preparedFixture();
  const preparation = prepareContractLegalAnalysis(contract, legalDocuments, provisions, {
    confirmedSigningDate: "2024-06-01",
  });
  assert.equal(preparation.status, "ready");
  assert.equal(preparation.input?.confirmed_signing_date?.date, "2024-06-01T00:00:00.000Z");
  assert.equal(preparation.input?.confirmed_signing_date?.origin, "user_confirmed");
  assert.deepEqual(
    preparation.eventDates.map((item) => [item.fact_type, item.date.slice(0, 10)]),
    [["signing_date", "2025-03-15"], ["effective_date", "2026-03-20"]],
  );
  let saved: ContractLegalAnalysisReport | undefined;
  const result = await executeAndPersistContractAnalysis(
    contract,
    preparation,
    {
      name: "test-gemini",
      async analyzeContract() {
        return {
          content_observations: [],
          findings: [],
          missing_evidence: [],
          limitations: [],
          verification_steps: [],
        };
      },
    },
    async (report) => { saved = report; },
  );
  assert.equal(result.status, "completed");
  assert.equal(saved?.status, "completed");
  assert.equal(saved?.ai_called, true);
  assert.equal(saved?.confirmed_signing_date?.date, "2024-06-01T00:00:00.000Z");
  assert.deepEqual(saved?.event_dates, preparation.eventDates);
});

test("passes page-numbered OCR text to analysis and hydrates its quote from the OCR source", async () => {
  const ocrText = "7.1 Нүүрсний суурь үнийг тонн тутамд 60 ам.доллар байхаар тогтооно. Төлбөрийн нөхцөлийг талууд гэрээний дагуу биелүүлнэ.";
  const pages = [{
    pageNumber: 12,
    text: "ЭТТ - ШИЛЭН КОМПАНИ",
    ocrText,
    ocrStatus: "success" as const,
    ocrConfidence: 91,
  }];
  const document: UploadedAnalysisDocument = {
    ...makeDocument(),
    pageCount: 37,
    extractedPageCount: 37,
    pages,
    facts: extractDocumentFacts([{ pageNumber: 12, text: ocrText }]),
  };
  const preparation = prepareContractLegalAnalysis(document, [], []);
  assert.equal(preparation.status, "ready");
  const pageEvidence = preparation.input?.contract_evidence.find((item) =>
    item.fact_type === "page_text" && item.source === "ocr",
  );
  assert.ok(pageEvidence);
  assert.equal(pageEvidence?.page_number, 12);
  assert.equal(pageEvidence?.exact_text, ocrText);

  let saved: ContractLegalAnalysisReport | undefined;
  const result = await executeAndPersistContractAnalysis(
    document,
    preparation,
    {
      name: "test-gemini",
      async analyzeContract(input) {
        assert.ok(input.contract_evidence.some((item) =>
          item.page_number === 12 && item.exact_text === ocrText,
        ));
        return {
          content_observations: [{
            title: "Нүүрсний үнийн нөхцөл",
            observation: "OCR-оор таньсан гэрээний үнийн нөхцөлийг эхтэй тулгана.",
            contract_evidence_id: pageEvidence.id,
            confidence: "low",
          }],
          findings: [],
          missing_evidence: [],
          limitations: [],
          verification_steps: [],
        };
      },
    },
    async (report) => { saved = report; },
  );
  assert.equal(result.status, "completed");
  assert.equal(saved?.content_observations?.[0].contract_quote, ocrText);
  assert.equal(saved?.content_observations?.[0].contract_page, 12);
});

test("sends complete extracted and OCR text for every PDF page and validates a late-page quote", async () => {
  const pages: UploadedAnalysisDocument["pages"] = Array.from({ length: 37 }, (_, index) => ({
    pageNumber: index + 1,
    text: `Хуудас ${index + 1}: ${"Энэ бол гэрээний заалт бөгөөд талуудын үүрэг, төлбөр, хүргэлтийн нөхцөлийг тодорхойлно.\n".repeat(90)}`,
  }));
  const ocrText = `37-р хуудасны OCR хавсралт: ${"Нэмэлт өөрчлөлтийн төлбөрийн зохицуулалтыг эх PDF-тэй тулгана.\n".repeat(20)}`;
  pages[36] = { ...pages[36], ocrText, ocrStatus: "needs_review", ocrConfidence: 58 };
  const contract: UploadedAnalysisDocument = {
    ...makeDocument(""),
    pageCount: 37,
    extractedPageCount: 37,
    pages,
    facts: [],
  };
  const preparation = prepareContractLegalAnalysis(contract, [], []);
  assert.equal(preparation.status, "ready");
  assert.ok(preparation.input);

  const pageText = (pageNumber: number, source: "extracted" | "ocr"): string =>
    preparation.input!.contract_evidence
      .filter((item) => item.page_number === pageNumber && item.source === source)
      .sort((left, right) =>
        Number(left.id.split("-").pop()) - Number(right.id.split("-").pop()),
      )
      .map((item) => item.exact_text)
      .join("");
  for (const page of pages) {
    assert.equal(pageText(page.pageNumber, "extracted"), page.text);
  }
  assert.equal(pageText(37, "ocr"), ocrText);
  assert.ok(preparation.input.contract_evidence.length > 30);

  const ocrEvidence = preparation.input.contract_evidence.find((item) =>
    item.page_number === 37 && item.source === "ocr",
  );
  assert.ok(ocrEvidence);
  let saved: ContractLegalAnalysisReport | undefined;
  const result = await executeAndPersistContractAnalysis(
    contract,
    preparation,
    {
      name: "test-gemini",
      async analyzeContract(input) {
        assert.equal(input.contract_evidence.length, preparation.input?.contract_evidence.length);
        assert.equal(
          input.contract_evidence.filter((item) => item.source === "ocr").map((item) => item.exact_text).join(""),
          ocrText,
        );
        return {
          content_observations: [{
            title: "Нэмэлт өөрчлөлтийн нөхцөл",
            observation: "Энэ нөхцөлийг эх PDF болон нэмэлттэй тулган нягтална.",
            contract_evidence_id: ocrEvidence.id,
            confidence: "low",
          }],
          content_risks: [],
          findings: [],
          missing_evidence: [],
          limitations: [],
          verification_steps: [],
        };
      },
    },
    async (report) => { saved = report; },
  );

  assert.equal(result.status, "completed");
  assert.equal(saved?.content_observations?.[0].contract_quote, ocrEvidence.exact_text);
  assert.equal(saved?.content_observations?.[0].contract_page, 37);
  assert.ok(saved?.limitations.some((item) => item.includes("OCR итгэлцэл бага")));
});

test("does not truncate or send an oversized contract to Gemini", () => {
  const contract: UploadedAnalysisDocument = {
    ...makeDocument(""),
    pages: [{ pageNumber: 1, text: "x".repeat(1_600_000) }],
    facts: [],
  };
  const preparation = prepareContractLegalAnalysis(contract, [], []);
  assert.equal(preparation.status, "not_called");
  assert.equal(preparation.input, undefined);
  assert.match(preparation.notCalledReason ?? "", /бүрэн эх.*хязгаараас хэтэрсэн/u);
  assert.match(preparation.notCalledReason ?? "", /тайраагүй/u);
});

test("does not choose a legal version from an OCR-only date unless the user confirms it", () => {
  const ocrText = [
    "Гэрээ байгуулсан огноо: 2025-03-15",
    "Төлбөрийн нөхцөл: гүйцэтгэгч хугацаанд хүргэлт төлнө.",
  ].join("\n");
  const pages = [{
    pageNumber: 1,
    text: "ЭТТ - ШИЛЭН КОМПАНИ",
    ocrText,
    ocrStatus: "success" as const,
    ocrConfidence: 90,
  }];
  const contract: UploadedAnalysisDocument = {
    ...makeDocument(""),
    pages,
    facts: extractDocumentFacts([{ pageNumber: 1, text: ocrText }]),
  };
  const { legalDocuments, provisions } = preparedFixture();
  const unconfirmed = prepareContractLegalAnalysis(contract, legalDocuments, provisions);
  assert.equal(unconfirmed.status, "ready");
  assert.deepEqual(unconfirmed.input?.legal_provisions, []);
  assert.equal(unconfirmed.eventDates[0]?.source, "ocr");
  assert.equal(unconfirmed.eventDates[0]?.verified_for_legal_applicability, false);

  const confirmed = prepareContractLegalAnalysis(contract, legalDocuments, provisions, {
    confirmedSigningDate: "2025-03-15",
  });
  assert.equal(confirmed.status, "ready");
  assert.ok(confirmed.input?.legal_provisions.some((item) =>
    item.applicable_event_date?.startsWith("2025-03-15"),
  ));
});

test("an image-only PDF is blocked before Gemini until OCR is available", async () => {
  const imageOnly = {
    ...makeDocument(""),
    extractionStatus: "ocr_required" as const,
    facts: [],
  };
  const preparation = prepareContractLegalAnalysis(imageOnly, [], []);
  assert.equal(preparation.status, "not_called");
  assert.match(preparation.notCalledReason ?? "", /OCR шаардлагатай/u);
  assert.equal(preparation.input, undefined);
  let saved: ContractLegalAnalysisReport | undefined;
  let providerCalled = false;
  const result = await executeAndPersistContractAnalysis(
    imageOnly,
    preparation,
    {
      name: "test-gemini",
      async analyzeContract(input) {
        providerCalled = true;
        assert.deepEqual(input.contract_evidence, []);
        return {
          content_observations: [],
          findings: [],
          missing_evidence: ["PDF-ийн текст задлагдаагүй."],
          limitations: ["OCR шаардлагатай."],
          verification_steps: ["OCR текстийг эхтэй тулгах."],
        };
      },
    },
    async (report) => { saved = report; },
  );
  assert.equal(result.status, "not_called");
  assert.equal(providerCalled, false);
  assert.equal(saved, undefined);

  const partiallyOcrProcessed: UploadedAnalysisDocument = {
    ...makeDocument(),
    pageCount: 2,
    extractedPageCount: 2,
    pages: [
      { pageNumber: 1, text: contractPageText },
      { pageNumber: 2, text: "Скан хуудас", ocrText: "OCR хэсэг", ocrStatus: "pending" },
    ],
    facts: [],
  };
  const partialPreparation = prepareContractLegalAnalysis(partiallyOcrProcessed, [], []);
  assert.equal(partialPreparation.status, "not_called");
  assert.match(partialPreparation.notCalledReason ?? "", /OCR дуусаж/u);
});

test("rejects invented provision IDs and findings without page-backed contract evidence", () => {
  const { preparation } = preparedFixture();
  assert.equal(preparation.status, "ready");
  const input = preparation.input!;
  const invalidProvision = makeDraft(input);
  invalidProvision.findings[0].legal_provision_id = "invented-article-999";
  assert.throws(() => validateContractLegalAnalysisResponse(invalidProvision, input));

  const invalidContractEvidence = makeDraft(input);
  invalidContractEvidence.findings[0].contract_evidence_id = "invented-page-999";
  assert.throws(() => validateContractLegalAnalysisResponse(invalidContractEvidence, input));

  const invalidPageInput = {
    ...input,
    contract_evidence: input.contract_evidence.map((evidence) => ({ ...evidence, page_number: 0 })),
  };
  assert.throws(() => validateContractLegalAnalysisResponse(makeDraft(input), invalidPageInput));

  const invalidObservation = makeDraft(input);
  assert.ok(invalidObservation.content_observations);
  invalidObservation.content_observations[0].contract_evidence_id = "invented-page-999";
  assert.throws(() => validateContractLegalAnalysisResponse(invalidObservation, input));

  const invalidRisk = makeDraft(input);
  invalidRisk.content_risks = [{
    finding_title: "Заалтыг нягтлах",
    risk_category: "other",
    risk_level: "medium",
    explanation: "Эх эшлэлийг нягтлах шаардлагатай.",
    contract_evidence_ids: ["invented-page-999"],
    required_additional_evidence: ["Нэмэлт гэрээг эхтэй тулгах."],
    confidence: "low",
  }];
  assert.throws(() => validateContractLegalAnalysisResponse(invalidRisk, input));
});

test("does not label an unusual clause as a legal violation", () => {
  const { preparation } = preparedFixture();
  assert.equal(preparation.status, "ready");
  const input = preparation.input!;
  const unusualClause = validateContractLegalAnalysisResponse(makeDraft(input), input);
  assert.equal(unusualClause.findings[0].finding_status, "possible_risk");
  const contentEvidence = input.contract_evidence.find((item) =>
    item.id === unusualClause.content_observations[0].contract_evidence_id,
  );
  assert.ok(contentEvidence);
  assert.equal(unusualClause.content_observations[0].contract_quote, contentEvidence.exact_text);
  assert.equal(unusualClause.content_observations[0].contract_page, contentEvidence.page_number);

  const definitiveDraft = validateContractLegalAnalysisResponse(
    makeDraft(input, "potential_legal_violation"),
    input,
  );
  assert.equal(definitiveDraft.findings[0].finding_status, "possible_risk");
  assert.ok(definitiveDraft.findings[0].explanation.includes("хуульчаар баталгаажуулж чадаагүй"));

  const corruptionDraft = makeDraft(input);
  corruptionDraft.content_risks = [{
    finding_title: "Авлига байна",
    risk_category: "other",
    risk_level: "high",
    explanation: "Авлига байна.",
    contract_evidence_ids: [input.contract_evidence[0].id],
    required_additional_evidence: ["Гэрээний эхийг хуульчаар нягтлах."],
    confidence: "high",
  }];
  assert.throws(() => validateContractLegalAnalysisResponse(corruptionDraft, input));
});

test("excludes empty legal-library placeholders from Gemini legal references", () => {
  const contract = makeDocument("Төлбөрийн нөхцөл: нийлүүлэгчид төлбөр төлнө.");
  const fixture = makeLegalDocument(
    "review-law",
    "Төрийн аудитын тухай хууль",
    "",
    "",
    "",
    1,
  );
  const reviewLaw: LegalLibraryDocument = {
    ...fixture.document,
    verificationStatus: "needs_review",
    recordOrigin: "uploaded_pdf",
  };
  const emptyProvision: LegalProvision = {
    ...fixture.provision,
    verificationStatus: "needs_review",
    sourceText: "",
  };
  const preparation = prepareContractLegalAnalysis(contract, [reviewLaw], [emptyProvision]);
  assert.equal(preparation.status, "ready");
  assert.deepEqual(preparation.input?.legal_provisions, []);
});

test("never sends needs_review legal text to Gemini, even when it matches the contract", async () => {
  await importLegalLibrarySeeds();
  const library = await readLegalLibraryData();
  const law = library.documents.find((item) => item.id === "seed-budget-law");
  const provision = library.provisions.find((item) => item.id === "seed-budget-law-41-2-6");
  assert.ok(law);
  assert.ok(provision);
  const contractText = `Төлбөрийн нөхцөл: ${provision.sourceText}`;
  const contract = makeDocument(contractText);
  const preparation = prepareContractLegalAnalysis(contract, [law], [provision]);

  assert.equal(preparation.status, "ready");
  assert.deepEqual(preparation.eventDates, []);
  assert.ok(preparation.input);
  assert.deepEqual(preparation.input.legal_provisions, []);
  let capturedLegalProvisions: ContractLegalAnalysisInput["legal_provisions"] | undefined;
  let persistedReport: ContractLegalAnalysisReport | undefined;
  const provider = {
    name: "test-gemini",
    async analyzeContract(input: ContractLegalAnalysisInput) {
      capturedLegalProvisions = input.legal_provisions;
      return {
        content_observations: [],
        content_risks: [],
        findings: [],
        missing_evidence: [],
        limitations: [],
        verification_steps: [],
      };
    },
  };
  const result = await executeAndPersistContractAnalysis(
    contract,
    preparation,
    provider,
    async (report) => { persistedReport = report; },
  );

  assert.equal(result.status, "completed");
  assert.deepEqual(capturedLegalProvisions, []);
  assert.ok(persistedReport);
  assert.equal(persistedReport.findings.length, 0);
  assert.ok(persistedReport.extracted_facts.length > 0);
  assert.ok(persistedReport.missing_evidence.some((item) => item.includes("баталгаатай үйл явдлын огноо")));
});

test("provider failures do not persist a partial or success-shaped report", async () => {
  const { contract, preparation } = preparedFixture();
  assert.equal(preparation.status, "ready");
  let persisted = false;
  const provider = {
    name: "gemini",
    async analyzeContract() {
      throw new AiProviderError({
        httpStatus: 429,
        code: "AI_RATE_LIMITED",
        publicMessage: "Түр хүлээнэ үү.",
        upstreamStatus: 429,
      });
    },
  };
  const result = await executeAndPersistContractAnalysis(contract, preparation, provider, async () => {
    persisted = true;
  });
  assert.equal(result.status, "provider_error");
  assert.equal(result.code, "AI_RATE_LIMITED");
  assert.equal(persisted, false);
});

test("records not_called when cited contract text is no longer present in the PDF pages", async () => {
  const { contract, preparation } = preparedFixture();
  assert.equal(preparation.status, "ready");
  let providerCalled = false;
  let persisted = false;
  const changedContract = {
    ...contract,
    pages: [{ pageNumber: 1, text: "Энэ нь эшилсэн нотолгоог агуулаагүй өөр эх юм." }],
  };
  const provider = {
    name: "gemini",
    async analyzeContract() {
      providerCalled = true;
      return {};
    },
  };
  const result = await executeAndPersistContractAnalysis(changedContract, preparation, provider, async () => {
    persisted = true;
  });
  assert.equal(result.status, "not_called");
  assert.equal(providerCalled, false);
  assert.equal(persisted, false);
});
