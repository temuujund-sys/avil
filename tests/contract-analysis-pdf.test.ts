import assert from "node:assert/strict";
import { test } from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { generateContractAnalysisPdf } from "@/lib/reports/pdf-generator";
import type { ContractLegalAnalysisReport } from "@/types";

const sourceUrl = "https://legalinfo.mn/law/123";

const report: ContractLegalAnalysisReport = {
  id: "analysis-1",
  uploadedDocumentId: "contract-1",
  createdAt: "2026-04-01T10:00:00.000Z",
  provider: "gemini",
  document_title: "Туршилтын гэрээ",
  original_file_name: "contract.pdf",
  document_category: "contract",
  page_count: 2,
  status: "possible_risk",
  extracted_facts: [],
  event_dates: [{
    fact_type: "signing_date",
    date: "2025-03-15T00:00:00.000Z",
    page_number: 1,
    exact_text: "Гэрээ байгуулсан огноо: 2025-03-15",
    source: "extracted",
    verified_for_legal_applicability: true,
  }],
  findings: [{
    finding_title: "Төлбөрийн нөхцөлийг нягтлах",
    risk_level: "medium",
    finding_status: "possible_risk",
    explanation: "Гэрээний нөхцөлийг хуульчаар нягтлах шаардлагатай.",
    contract_evidence_id: "contract-evidence-1",
    legal_provision_id: "provision-1",
    legal_comparison_explanation: "Гүйцэтгэл болон төлбөрийн нөхцөлийг эх баримтаас харьцуулна.",
    required_additional_evidence: ["Хүлээлцсэн акт."],
    confidence: "low",
    contract_quote: "Төлбөрийн нөхцөл: гүйцэтгэгч хугацаанд хүргэлт төлнө.",
    contract_page: 2,
    legal_document_id: "law-1",
    law_name: "Худалдан авах ажиллагааны тухай хууль",
    article_number: "7",
    exact_legal_text: "7 дугаар зүйл. Гүйцэтгэгч хугацаанд хүргэлтийн төлбөрийг авна.",
    legal_source_url: sourceUrl,
    legal_record_origin: "uploaded_pdf",
    legal_verification_status: "verified",
    legal_effective_from: "2020-01-01T00:00:00.000Z",
    legal_effective_to: null,
    legal_version: null,
    legal_notes: "Test fixture.",
    legal_effective_date: "2020-01-01T00:00:00.000Z",
    legal_page: 4,
    applicable_event_date: "2025-03-15T00:00:00.000Z",
    human_review_required: true,
  }],
  missing_evidence: [],
  limitations: ["Хүний хууль зүйн нягтлал шаардлагатай."],
  verification_steps: ["Эх PDF-ийг тулгах."],
  human_review_required: true,
};

test("contract-analysis PDF preserves exact evidence, page references, and a clickable legal source", async () => {
  const pdf = await generateContractAnalysisPdf(report);
  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");

  const loadingTask = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  const document = await loadingTask.promise;
  try {
    const extracted: string[] = [];
    const urls: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      extracted.push(...content.items.flatMap((item) => "str" in item ? [item.str] : []));
      const annotations = await page.getAnnotations();
      urls.push(...annotations.flatMap((annotation) => typeof annotation.url === "string" ? [annotation.url] : []));
    }
    const text = extracted.join(" ");
    assert.match(text, /Гэрээний эрх зүйн AI шинжилгээ/u);
    assert.match(text, /Төлбөрийн нөхцөл/u);
    assert.match(text, /хуудас 2/u);
    assert.match(text, /Худалдан авах ажиллагааны тухай хууль/u);
    assert.match(text, /хуудас: 4/u);
    assert.ok(urls.includes(sourceUrl));
  } finally {
    await loadingTask.destroy();
  }
});
