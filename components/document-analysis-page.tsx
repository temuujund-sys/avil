"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Download, FileSearch, FileText, Info, Scale, Sparkles, Upload } from "lucide-react";
import { DOCUMENT_ANALYSIS_PDF_MAX_BYTES } from "@/lib/documents/document-analysis-limits";
import type {
  ContractAnalysisReportStatus,
  ContractContentRiskCategory,
  ContractLegalAnalysisReport,
  ContractLegalFindingStatus,
  ContractRiskLevel,
  DocumentFact,
  LegalDocumentExtractionStatus,
  LegalComparisonFinding,
  LegalComparisonReport,
  LegalComparisonStatus,
  LegalProvisionCitation,
  UploadedAnalysisDocument,
  UploadedDocumentCategory,
} from "@/types";

type UploadedDocumentSummary = Omit<UploadedAnalysisDocument, "pages"> & { textPreview: string };

const categories: Array<{ value: UploadedDocumentCategory; label: string }> = [
  { value: "contract", label: "Гэрээ" },
  { value: "audit_report", label: "Аудитын тайлан" },
  { value: "procurement", label: "Худалдан авалтын баримт" },
  { value: "financial", label: "Санхүүгийн баримт" },
  { value: "amendment", label: "Нэмэлт, өөрчлөлт" },
  { value: "appendix", label: "Хавсралт" },
  { value: "other", label: "Бусад" },
];

const factTypes: readonly DocumentFact["type"][] = [
  "party",
  "contract_number",
  "registration_number",
  "signing_date",
  "effective_date",
  "expiry_date",
  "contract_duration",
  "relevant_date",
  "amount",
  "obligation",
  "payment_condition",
  "delivery_schedule",
  "penalty",
  "liability",
  "termination",
  "extension",
  "approval",
  "supporting_document",
  "amendment",
];

const factLabels: Record<DocumentFact["type"], string> = {
  party: "Тал",
  contract_number: "Гэрээний дугаар",
  registration_number: "Бүртгэлийн дугаар",
  signing_date: "Байгуулсан огноо",
  effective_date: "Хүчин төгөлдөр огноо",
  expiry_date: "Дуусах огноо",
  contract_duration: "Гэрээний хугацаа",
  relevant_date: "Огноо",
  amount: "Дүн",
  obligation: "Үүргийн хэсэг",
  payment_condition: "Төлбөрийн нөхцөл",
  delivery_schedule: "Хүргэлт / хугацаа",
  penalty: "Алданги / торгууль",
  liability: "Хариуцлага",
  termination: "Цуцлах нөхцөл",
  extension: "Хугацаа сунгалт",
  approval: "Зөвшөөрөл / баталгаа",
  supporting_document: "Дэмжих баримт",
  amendment: "Нэмэлт, өөрчлөлт",
};

function isDocumentFactType(value: unknown): value is DocumentFact["type"] {
  return factTypes.some((type) => type === value);
}

function isUploadedCategory(value: unknown): value is UploadedDocumentCategory {
  return categories.some((category) => category.value === value);
}

function isExtractionStatus(value: unknown): value is LegalDocumentExtractionStatus {
  return value === "parsed" || value === "provided_text" || value === "ocr_required" || value === "incomplete" || value === "unreadable";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDocumentFact(value: unknown): value is DocumentFact {
  return isRecord(value) &&
    typeof value.id === "string" &&
    isDocumentFactType(value.type) &&
    typeof value.value === "string" &&
    typeof value.pageNumber === "number" &&
    typeof value.exactText === "string" &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high");
}

function isComparisonStatus(value: unknown): value is LegalComparisonStatus {
  return value === "potential_violation" ||
    value === "possible_risk" ||
    value === "insufficient_evidence" ||
    value === "no_issue_detected" ||
    value === "unverified";
}

function isLegalCitation(value: unknown): value is LegalProvisionCitation {
  return isRecord(value) &&
    typeof value.legalDocumentId === "string" &&
    typeof value.title === "string" &&
    typeof value.documentType === "string" &&
    (value.sourceUrl === null || typeof value.sourceUrl === "string") &&
    (value.effectiveDate === null || typeof value.effectiveDate === "string") &&
    typeof value.provisionId === "string" &&
    ["chapter", "article", "section", "clause", "unclassified"].includes(String(value.provisionType)) &&
    Array.isArray(value.pageNumbers) &&
    value.pageNumbers.every((page) => typeof page === "number") &&
    typeof value.exactText === "string";
}

function isComparisonFinding(value: unknown): value is LegalComparisonFinding {
  return isRecord(value) &&
    typeof value.id === "string" &&
    isComparisonStatus(value.status) &&
    isLegalCitation(value.legalProvision) &&
    isRecord(value.documentPassage) &&
    typeof value.documentPassage.uploadedDocumentId === "string" &&
    typeof value.documentPassage.originalFileName === "string" &&
    typeof value.documentPassage.factId === "string" &&
    typeof value.documentPassage.pageNumber === "number" &&
    typeof value.documentPassage.exactText === "string" &&
    typeof value.explanation === "string" &&
    Array.isArray(value.missingEvidence) &&
    value.missingEvidence.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high") &&
    value.humanLegalReviewRequired === true;
}

function isComparisonReport(value: unknown): value is LegalComparisonReport {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.uploadedDocumentId === "string" &&
    typeof value.createdAt === "string" &&
    isComparisonStatus(value.status) &&
    isRecord(value.documentOverview) &&
    Array.isArray(value.extractedFacts) &&
    value.extractedFacts.every(isDocumentFact) &&
    Array.isArray(value.findings) &&
    value.findings.every(isComparisonFinding) &&
    Array.isArray(value.relevantLaws) &&
    value.relevantLaws.every(isLegalCitation) &&
    Array.isArray(value.missingEvidence) &&
    value.missingEvidence.every((item) => typeof item === "string") &&
    Array.isArray(value.verificationSteps) &&
    value.verificationSteps.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high") &&
    Array.isArray(value.limitations) &&
    value.limitations.every((item) => typeof item === "string") &&
    value.humanLegalReviewRequired === true;
}

function isContractFindingStatus(value: unknown): value is ContractLegalFindingStatus {
  return value === "possible_risk" ||
    value === "potential_legal_violation" ||
    value === "insufficient_evidence" ||
    value === "unverified" ||
    value === "no_issue_identified";
}

function isContractReportStatus(value: unknown): value is ContractAnalysisReportStatus {
  return value === "completed" || value === "unverified" || value === "not_called";
}

function isContractFinding(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.finding_title === "string" &&
    (value.risk_level === "low" || value.risk_level === "medium" || value.risk_level === "high") &&
    isContractFindingStatus(value.finding_status) &&
    typeof value.explanation === "string" &&
    typeof value.contract_evidence_id === "string" &&
    typeof value.legal_provision_id === "string" &&
    typeof value.contract_quote === "string" &&
    typeof value.contract_page === "number" &&
    typeof value.legal_document_id === "string" &&
    typeof value.law_name === "string" &&
    typeof value.article_number === "string" &&
    typeof value.exact_legal_text === "string" &&
    typeof value.legal_source_url === "string" &&
    (value.legal_record_origin === "uploaded_pdf" || value.legal_record_origin === "provided_text") &&
    ["verified", "requires_review", "needs_review", "unverified"].includes(String(value.legal_verification_status)) &&
    (value.legal_effective_from === null || typeof value.legal_effective_from === "string") &&
    (value.legal_effective_to === null || typeof value.legal_effective_to === "string") &&
    (value.legal_version === null || typeof value.legal_version === "string") &&
    typeof value.legal_notes === "string" &&
    (value.legal_effective_date === null || typeof value.legal_effective_date === "string") &&
    (value.legal_page === null || typeof value.legal_page === "number") &&
    (value.applicable_event_date === null || typeof value.applicable_event_date === "string") &&
    typeof value.legal_comparison_explanation === "string" &&
    Array.isArray(value.required_additional_evidence) &&
    value.required_additional_evidence.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high") &&
    value.human_review_required === true;
}

function isContractContentRisk(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.finding_title === "string" &&
    [
      "duration_delivery_mismatch",
      "payment_ambiguity",
      "price_change_unclear",
      "extension_or_approval_unclear",
      "termination_unclear",
      "liability_or_penalty_unclear",
      "acceptance_delivery_unclear",
      "unbalanced_obligations",
      "amendment_inconsistency",
      "supporting_documents_missing",
      "conflicting_clauses",
      "other",
    ].includes(String(value.risk_category)) &&
    (value.risk_level === "low" || value.risk_level === "medium" || value.risk_level === "high") &&
    value.finding_status === "possible_risk" &&
    typeof value.explanation === "string" &&
    Array.isArray(value.contract_evidence_ids) &&
    value.contract_evidence_ids.every((id) => typeof id === "string") &&
    Array.isArray(value.contract_evidence) &&
    value.contract_evidence.length > 0 &&
    value.contract_evidence.every((item) =>
      isRecord(item) &&
      typeof item.id === "string" &&
      (item.clause_number === null || typeof item.clause_number === "string") &&
      typeof item.exact_text === "string" &&
      typeof item.page_number === "number",
    ) &&
    Array.isArray(value.required_additional_evidence) &&
    value.required_additional_evidence.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high");
}

function isContractAnalysisReport(value: unknown): value is ContractLegalAnalysisReport {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.uploadedDocumentId === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.provider === "string" &&
    typeof value.document_title === "string" &&
    typeof value.original_file_name === "string" &&
    isUploadedCategory(value.document_category) &&
    typeof value.page_count === "number" &&
    (isContractReportStatus(value.status) || isContractFindingStatus(value.status)) &&
    (value.ai_called === undefined || typeof value.ai_called === "boolean") &&
    (value.not_called_reason === undefined || value.not_called_reason === null || typeof value.not_called_reason === "string") &&
    (value.confirmed_signing_date === undefined ||
      value.confirmed_signing_date === null ||
      (isRecord(value.confirmed_signing_date) &&
        typeof value.confirmed_signing_date.date === "string" &&
        value.confirmed_signing_date.origin === "user_confirmed")) &&
    (value.content_observations === undefined ||
      (Array.isArray(value.content_observations) && value.content_observations.every((item) =>
        isRecord(item) &&
        typeof item.title === "string" &&
        typeof item.observation === "string" &&
        typeof item.contract_evidence_id === "string" &&
        typeof item.contract_quote === "string" &&
        typeof item.contract_page === "number" &&
        (item.confidence === "low" || item.confidence === "medium" || item.confidence === "high"),
      ))) &&
    (value.content_risks === undefined ||
      (Array.isArray(value.content_risks) && value.content_risks.every(isContractContentRisk))) &&
    Array.isArray(value.extracted_facts) &&
    value.extracted_facts.every(isDocumentFact) &&
    Array.isArray(value.event_dates) &&
    value.event_dates.every((item) =>
      isRecord(item) &&
      (item.fact_type === "signing_date" || item.fact_type === "effective_date") &&
      typeof item.date === "string" &&
      typeof item.page_number === "number" &&
      typeof item.exact_text === "string",
    ) &&
    Array.isArray(value.findings) &&
    value.findings.every(isContractFinding) &&
    Array.isArray(value.missing_evidence) &&
    value.missing_evidence.every((item) => typeof item === "string") &&
    Array.isArray(value.limitations) &&
    value.limitations.every((item) => typeof item === "string") &&
    Array.isArray(value.verification_steps) &&
    value.verification_steps.every((item) => typeof item === "string") &&
    value.human_review_required === true;
}

function isDocumentSummary(value: unknown): value is UploadedDocumentSummary {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    isUploadedCategory(value.category) &&
    isExtractionStatus(value.extractionStatus) &&
    typeof value.pageCount === "number" &&
    typeof value.textPreview === "string" &&
    Array.isArray(value.facts) &&
    value.facts.every(isDocumentFact);
}

function categoryLabel(category: UploadedDocumentCategory): string {
  return categories.find((item) => item.value === category)?.label ?? "Бусад";
}

function extractionLabel(status: UploadedDocumentSummary["extractionStatus"]): string {
  if (status === "parsed") return "Текст задласан";
  if (status === "ocr_required") return "OCR шаардлагатай";
  if (status === "incomplete") return "Дутуу задласан";
  return "Уншигдахгүй";
}

function comparisonStatusLabel(status: LegalComparisonStatus): string {
  const labels: Record<LegalComparisonStatus, string> = {
    potential_violation: "Хүний нягтлал шаардлагатай",
    possible_risk: "Болзошгүй хамаарал",
    insufficient_evidence: "Нотолгоо хангалтгүй",
    no_issue_detected: "Асуудал илрээгүй",
    unverified: "Баталгаажаагүй",
  };
  return labels[status];
}

function provisionLabel(provision: LegalProvisionCitation): string {
  const references = [
    provision.articleNumber ? `${provision.articleNumber}-р зүйл` : "",
    provision.sectionNumber ? `${provision.sectionNumber}-р хэсэг` : "",
    provision.clauseNumber ? `${provision.clauseNumber}-р заалт` : "",
  ].filter(Boolean);
  return references.join(" · ") || "Зүйл, хэсгийн дугаар танигдаагүй";
}

function contractStatusLabel(status: ContractLegalFindingStatus): string {
  const labels: Record<ContractLegalFindingStatus, string> = {
    possible_risk: "Болзошгүй эрсдэл",
    potential_legal_violation: "Хүний хяналт шаардлагатай",
    insufficient_evidence: "Нотолгоо хангалтгүй",
    unverified: "Баталгаажаагүй",
    no_issue_identified: "Энэ хүрээнд асуудал илрээгүй",
  };
  return labels[status];
}

function contractReportStatusLabel(status: ContractLegalAnalysisReport["status"]): string {
  if (status === "completed") return "Шинжилгээ дууссан";
  if (status === "not_called") return "Gemini дуудагдаагүй";
  if (status === "unverified") return "Баталгаажаагүй";
  return contractStatusLabel(status);
}

function dateLabel(value: string | null): string {
  return value ? new Date(value).toLocaleDateString("mn-MN") : "тодорхойгүй";
}

function verificationLabel(status: ContractLegalAnalysisReport["findings"][number]["legal_verification_status"]): string {
  if (status === "verified") return "Баталгаажсан";
  if (status === "needs_review" || status === "requires_review") return "Нягтлах шаардлагатай";
  return "Баталгаажаагүй";
}

function riskLabel(risk: ContractRiskLevel): string {
  const labels: Record<ContractRiskLevel, string> = { low: "Бага", medium: "Дунд", high: "Өндөр" };
  return labels[risk];
}

function contentRiskCategoryLabel(category: ContractContentRiskCategory): string {
  const labels: Record<ContractContentRiskCategory, string> = {
    duration_delivery_mismatch: "Гэрээний хугацаа ба хүргэлтийн хуваарь",
    payment_ambiguity: "Төлбөрийн нөхцөл",
    price_change_unclear: "Үнийн өөрчлөлт",
    extension_or_approval_unclear: "Сунгалт, зөвшөөрөл",
    termination_unclear: "Гэрээ цуцлах нөхцөл",
    liability_or_penalty_unclear: "Хариуцлага, алданги",
    acceptance_delivery_unclear: "Хүргэлт, хүлээн авалт",
    unbalanced_obligations: "Талуудын үүргийн тэнцвэр",
    amendment_inconsistency: "Нэмэлт гэрээний өөрчлөлт",
    supporting_documents_missing: "Дэмжих баримт",
    conflicting_clauses: "Заалтуудын зөрүү",
    other: "Бусад нөхцөл",
  };
  return labels[category];
}

function ContractAnalysisReportCard({ report }: { report: ContractLegalAnalysisReport }) {
  const riskLevels: ContractRiskLevel[] = ["high", "medium", "low"];
  return (
    <section className="contract-analysis-report">
      <header className="comparison-report-heading">
        <div>
          <h3>Gemini гэрээний шинжилгээ</h3>
          <p>{new Date(report.createdAt).toLocaleString("mn-MN")} · {report.provider} · Gemini {report.ai_called ?? report.provider !== "not_called" ? "дуудсан" : "дуудаагүй"}</p>
        </div>
        <span className={`status-pill contract-analysis-status-${report.status}`}>{contractReportStatusLabel(report.status)}</span>
      </header>
      {report.confirmed_signing_date && (
        <p className="contract-date-origin">
          Хэрэглэгчийн эх гэрээнээс баталгаажуулсан гарын үсгийн огноо: {dateLabel(report.confirmed_signing_date.date)} · эх: user_confirmed.
          PDF-ээс автоматаар ялгасан огноонуудыг тусад нь хадгалсан.
        </p>
      )}
      <p className="contract-analysis-caveat">
        Хууль зүйн олдвор нь гэрээний хуудастай эшлэл болон хадгалсан Legalinfo заалтад тулгуурлана. Огноо тодорхойгүй бол `needs_review` эхийг зөвхөн баталгаажаагүй лавлах материал гэж үзнэ.
        Автоматаар гаргасан “potential_legal_violation” төлөвийг систем “possible_risk” болгон бууруулж, эцсийн дүгнэлтийг хуульчид үлдээнэ.
      </p>
      {report.findings.length === 0 && (
        <p className="comparison-empty">
          {report.provider === "not_called"
            ? `Gemini дуудагдаагүй. Шалтгаан: ${report.not_called_reason ?? "Техникийн урьдчилсан нөхцөл хангагдаагүй."}`
            : "Gemini хууль зүйн эшлэлтэй олдвор буцаагаагүй. Энэ нь гэрээнд асуудал байхгүй гэсэн баталгаа биш."}
        </p>
      )}
      <section className="contract-content-observations">
        <h4>A. Гэрээний агуулгын ажиглалт</h4>
        {!report.content_observations?.length
          ? <p>Эх PDF-ийн эшлэлээр баталгаажсан агуулгын ажиглалт үүсээгүй.</p>
          : report.content_observations.map((observation) => (
            <article key={`${report.id}-${observation.contract_evidence_id}-${observation.title}`}>
              <h5>{observation.title} · итгэлцэл {observation.confidence}</h5>
              <p>{observation.observation}</p>
              <blockquote>Хуудас {observation.contract_page}: {observation.contract_quote}</blockquote>
            </article>
          ))}
      </section>
      <section className="contract-risk-group">
        <h4>B. Болзошгүй эрсдэл — шалгах сэжүүр болохоос зөрчлийн дүгнэлт биш</h4>
        {(report.content_risks ?? []).length === 0
          ? <p>Эх PDF-ийн эшлэлээр баталгаажсан агуулгын эрсдэл үүсээгүй. Энэ нь гэрээнд асуудал байхгүй гэсэн баталгаа биш.</p>
          : (report.content_risks ?? []).map((risk, riskIndex) => (
            <article className={`contract-risk-finding contract-risk-${risk.risk_level}`} key={`${report.id}-content-risk-${riskIndex}`}>
              <div className="contract-finding-title">
                <h5>{risk.finding_title}</h5>
                <span className="status-pill contract-analysis-status-possible_risk">{riskLabel(risk.risk_level)} · Болзошгүй эрсдэл</span>
              </div>
              <p className="contract-law-date">Төрөл: {contentRiskCategoryLabel(risk.risk_category)} · Итгэлцэл: {risk.confidence}</p>
              <p className="contract-finding-explanation">{risk.explanation}</p>
              {risk.contract_evidence.map((evidence) => (
                <section className="contract-risk-evidence" key={`${report.id}-${riskIndex}-${evidence.id}`}>
                  <h6>Гэрээний заалт: {evidence.clause_number ?? "эх эшлэлд дугаар тусгагдаагүй"} · PDF хуудас {evidence.page_number}</h6>
                  <blockquote>{evidence.exact_text}</blockquote>
                  <a href={`/api/document-analysis/file?documentId=${encodeURIComponent(report.uploadedDocumentId)}`}>Гэрээний PDF татах</a>
                </section>
              ))}
              <div className="contract-finding-footer">
                <strong>Шалгах шаардлагатай баримт</strong>
                {risk.required_additional_evidence.length === 0
                  ? <p>Нэмэлт баримтыг хуульчаар тодорхойлуулна.</p>
                  : <ul>{risk.required_additional_evidence.map((item, index) => <li key={`${report.id}-risk-${riskIndex}-extra-${index}`}>{item}</li>)}</ul>}
              </div>
            </article>
          ))}
      </section>
      {report.findings.length > 0 && (
        <>
          <h4 className="contract-report-section-heading">C. Хуультай холбоотой эрсдэл</h4>
          {riskLevels.map((riskLevel) => {
            const findings = report.findings.filter((finding) => finding.risk_level === riskLevel);
            if (findings.length === 0) return null;
            return (
              <div className={`contract-risk-group contract-risk-${riskLevel}`} key={riskLevel}>
                <h4>{riskLabel(riskLevel)} хуулийн холбоотой эрсдэл ({findings.length})</h4>
                {findings.map((finding) => (
              <article className="contract-risk-finding" key={`${report.id}-${finding.legal_provision_id}-${finding.contract_evidence_id}`}>
                <div className="contract-finding-title">
                  <h5>{finding.finding_title}</h5>
                  <span className={`status-pill contract-analysis-status-${finding.finding_status}`}>
                    {contractStatusLabel(finding.finding_status)}
                  </span>
                </div>
                <p className="contract-finding-explanation">{finding.explanation}</p>
                <div className="contract-evidence-pair">
                  <section>
                    <h6>Гэрээний эх · хуудас {finding.contract_page}</h6>
                    <blockquote>{finding.contract_quote}</blockquote>
                    <a href={`/api/document-analysis/file?documentId=${encodeURIComponent(report.uploadedDocumentId)}`}>Гэрээний PDF татах</a>
                  </section>
                  <section>
                    <h6>{finding.law_name} · {finding.article_number}-р зүйл</h6>
                        <p className="contract-law-date">Эрсдэлийн төрөл: Хуультай харьцуулах шаардлагатай</p>
                    <p className="contract-law-date">
                      <span className={`status-pill ${finding.legal_verification_status === "verified" ? "status-published" : "status-unverified"}`}>{verificationLabel(finding.legal_verification_status)}</span>
                      {" "}Хүчинтэй: {dateLabel(finding.legal_effective_date)} · үйл явдал: {dateLabel(finding.applicable_event_date)} · PDF хуудас {finding.legal_page ?? "тодорхойгүй"}
                    </p>
                    <blockquote>{finding.exact_legal_text}</blockquote>
                    {finding.legal_record_origin === "uploaded_pdf" && <a href={`/api/legal-library/file?documentId=${encodeURIComponent(finding.legal_document_id)}`}>Хуулийн эх PDF татах</a>}
                    <a href={finding.legal_source_url} target="_blank" rel="noreferrer">Legalinfo эх сурвалж</a>
                    {finding.legal_notes && <p>{finding.legal_notes}</p>}
                  </section>
                </div>
                <p className="contract-legal-explanation">{finding.legal_comparison_explanation}</p>
                <div className="contract-finding-footer">
                  <span>Итгэлцэл: {finding.confidence} · хүний нягтлал шаардлагатай</span>
                  <div>
                    <strong>Нэмэлт нотолгоо</strong>
                    {finding.required_additional_evidence.length === 0
                      ? <p>AI тодорхой нэмэлт баримт нэрлээгүй; эх баримтыг хуульчаар нягтална.</p>
                      : <ul>{finding.required_additional_evidence.map((item, index) => <li key={`${finding.contract_evidence_id}-extra-${index}`}>{item}</li>)}</ul>}
                  </div>
                </div>
              </article>
                ))}
              </div>
            );
          })}
        </>
      )}
      <div className="comparison-follow-up">
        <div>
          <h5>D. Нотолгоо дутуу асуудал</h5>
          {report.missing_evidence.length === 0
            ? <p>Тайлангийн түвшинд тусгайлан заасан зүйл алга; олдвор тус бүрийн нэмэлт нотолгоог шалгана.</p>
            : <ul>{report.missing_evidence.map((item, index) => <li key={`${report.id}-missing-${index}`}>{item}</li>)}</ul>}
        </div>
        <div>
          <h5>E. Шалгах шаардлагатай баримт, алхам</h5>
          <ul>
            {[...new Set([
              ...(report.content_risks ?? []).flatMap((risk) => risk.required_additional_evidence),
              ...report.findings.flatMap((finding) => finding.required_additional_evidence),
              ...report.verification_steps,
            ])].map((item, index) => <li key={`${report.id}-step-${index}`}>{item}</li>)}
          </ul>
        </div>
      </div>
      <div className="comparison-follow-up contract-analysis-limitations">
        <div><h5>Хязгаарлалт</h5><ul>{report.limitations.map((item, index) => <li key={`${report.id}-limit-${index}`}>{item}</li>)}</ul></div>
      </div>
      <a className="button button-secondary contract-report-download" href={`/api/document-analysis/analyze/report?analysisId=${encodeURIComponent(report.id)}`}>
        <Download size={14} />PDF тайлан татах
      </a>
    </section>
  );
}

export function DocumentAnalysisPage() {
  const [documents, setDocuments] = useState<UploadedDocumentSummary[]>([]);
  const [reports, setReports] = useState<LegalComparisonReport[]>([]);
  const [contractAnalyses, setContractAnalyses] = useState<ContractLegalAnalysisReport[]>([]);
  const [confirmedSigningDates, setConfirmedSigningDates] = useState<Record<string, string>>({});
  const [confirmedDateChecks, setConfirmedDateChecks] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [comparisonBusyId, setComparisonBusyId] = useState("");
  const [contractAnalysisBusyId, setContractAnalysisBusyId] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function fetchDocuments(): Promise<UploadedDocumentSummary[]> {
    const response = await fetch("/api/document-analysis", { cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok || !isRecord(payload) || !Array.isArray(payload.documents) || !payload.documents.every(isDocumentSummary)) {
      throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Баримтын жагсаалтыг уншиж чадсангүй.");
    }
    return payload.documents;
  }

  async function fetchReports(): Promise<LegalComparisonReport[]> {
    const response = await fetch("/api/document-analysis/compare", { cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok || !isRecord(payload) || !Array.isArray(payload.reports) || !payload.reports.every(isComparisonReport)) {
      throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Харьцуулалтын тайланг уншиж чадсангүй.");
    }
    return payload.reports;
  }

  async function fetchContractAnalyses(): Promise<ContractLegalAnalysisReport[]> {
    const response = await fetch("/api/document-analysis/analyze", { cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok || !isRecord(payload) || !Array.isArray(payload.reports) || !payload.reports.every(isContractAnalysisReport)) {
      throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Gemini шинжилгээний тайланг уншиж чадсангүй.");
    }
    return payload.reports;
  }

  async function loadDocuments(): Promise<void> {
    setDocuments(await fetchDocuments());
  }

  useEffect(() => {
    let active = true;
    fetchDocuments()
      .then((items) => {
        if (active) setDocuments(items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Баримтын жагсаалтыг уншиж чадсангүй.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    fetchReports()
      .then((savedReports) => {
        if (active) setReports(savedReports);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Харьцуулалтын тайланг уншиж чадсангүй.");
      });
    fetchContractAnalyses()
      .then((savedAnalyses) => {
        if (active) setContractAnalyses(savedAnalyses);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Gemini шинжилгээний тайланг уншиж чадсангүй.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function uploadPdf(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    const form = event.currentTarget;
    try {
      const body = new FormData(form);
      const file = body.get("file");
      if (typeof File !== "undefined" && file instanceof File && file.size > DOCUMENT_ANALYSIS_PDF_MAX_BYTES) {
        throw new Error("PDF файлын хэмжээ 50 MiB-аас их байна.");
      }
      const response = await fetch("/api/document-analysis", { method: "POST", body });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "PDF файл задлахад алдаа гарлаа.");
      }
      if (!isRecord(payload) || !isDocumentSummary(payload.document)) {
        throw new Error("Баримтыг хадгалсан боловч хариуны бүтэц буруу байна.");
      }
      setMessage("PDF-г хадгалж, хуудсаар эшилсэн баримтуудыг ялгалаа. Баримт бүрийн нарийвчлал бага тул эхтэй тулган нягтална уу.");
      form.reset();
      await loadDocuments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PDF файл хадгалахад алдаа гарлаа.");
    } finally {
      setBusy(false);
    }
  }

  async function compareWithLegalLibrary(documentId: string): Promise<void> {
    setError("");
    setMessage("");
    setComparisonBusyId(documentId);
    try {
      const response = await fetch("/api/document-analysis/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const payload: unknown = await response.json();
      const report = isRecord(payload) ? payload.report : undefined;
      if (!response.ok || !isComparisonReport(report)) {
        throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Харьцуулалтын тайлан үүсгэж чадсангүй.");
      }
      setReports((current) => [report, ...current.filter((item) => item.id !== report.id)]);
      setMessage("Харьцуулалтын тайлан хадгалагдлаа. Болзошгүй хамаарлыг зөрчил гэж дүгнээгүй; хуульч эх баримтаар нягтална.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Харьцуулалтын тайлан үүсгэж чадсангүй.");
    } finally {
      setComparisonBusyId("");
    }
  }

  async function runGeminiAnalysis(documentId: string): Promise<void> {
    const confirmedSigningDate = confirmedSigningDates[documentId] ?? "";
    if (confirmedSigningDate && !confirmedDateChecks[documentId]) {
      setError("Оруулсан гарын үсгийн огноог эх гэрээтэй тулгаснаа баталгаажуулна уу.");
      return;
    }
    setError("");
    setMessage("");
    setContractAnalysisBusyId(documentId);
    try {
      const response = await fetch("/api/document-analysis/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          ...(confirmedSigningDate
            ? { confirmedSigningDate, confirmedDateChecked: true }
            : {}),
        }),
      });
      const payload: unknown = await response.json();
      const report = isRecord(payload) ? payload.report : undefined;
      if (isContractAnalysisReport(report)) {
        setContractAnalyses((current) => [report, ...current.filter((item) => item.id !== report.id)]);
      }
      if (!response.ok || !isContractAnalysisReport(report)) {
        const apiMessage = isRecord(payload) && typeof payload.error === "string"
          ? payload.error
          : "Gemini шинжилгээ үүсгэж чадсангүй.";
        const callStatus = isRecord(payload) && payload.aiCalled === true
          ? "Gemini хүсэлт илгээгдсэн боловч: "
          : isRecord(payload) && payload.aiCalled === false
            ? "Gemini дуудагдаагүй: "
            : "";
        throw new Error(`${callStatus}${apiMessage}`);
      }
      setMessage(isRecord(payload) && payload.aiCalled === false
        ? "Gemini дуудагдсангүй. Тайланд техникийн шалтгаан болон дутуу мэдээллийг харууллаа."
        : "Gemini шинжилгээний тайлан үүсэж хадгалагдлаа. Олдвор бүр эх PDF болон хуульчийн хяналт шаардсан эх сурвалжтай.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gemini шинжилгээ үүсгэж чадсангүй.");
    } finally {
      setContractAnalysisBusyId("");
    }
  }

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div><div className="eyebrow">БАРИМТЫН ШИНЖИЛГЭЭ</div><h1>Гэрээ, тайлан шинжлэх</h1><p>PDF эхийг хадгалж, танигдсан баримтыг эх хуудастай нь харуулна.</p></div>
        <span className="count-badge">{documents.length} баримт</span>
      </section>
      <div className="principle-banner"><Info size={18} /><p><strong>Баримтад тулгуурласан шинжилгээ.</strong> Гарын үсгийн огноо тодорхойгүй байсан ч Gemini гэрээний задлагдсан агуулгыг шинжилнэ. Баталгаажсан огноо байвал түүнд таарах verified заалтыг, үгүй бол яг хадгалсан `needs_review` эхийг баталгаажаагүй гэж тэмдэглэн дамжуулна. Олдвор нь хууль зөрчсөн, авлига эсвэл буруутай үйлдлийн эцсийн дүгнэлт биш; хуульч нягтална. Нэвтрэлт байхгүй тул зөвхөн итгэмжлэгдсэн дотоод MVP орчинд ашиглана.</p></div>
      {message && <div className="inline-message" role="status">{message}</div>}
      {error && <div className="inline-message legal-error" role="alert">{error}</div>}

      <section className="panel requirements-panel">
        <div className="panel-heading"><div><h2>Шинжлэх PDF оруулах</h2><p>Гэрээ, аудит, худалдан авалт, санхүү, нэмэлт болон хавсралтын баримт. PDF файлын дээд хэмжээ: 50 MiB.</p></div><Upload size={19} /></div>
        <form className="legal-upload-form document-upload-form" onSubmit={uploadPdf}>
          <label>Баримтын төрөл<select name="category" required defaultValue="contract">{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
          <label className="legal-file-field">PDF файл<input name="file" type="file" accept="application/pdf,.pdf" required /></label>
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? "Уншиж байна..." : <><FileSearch size={15} />Хадгалж, шинжлэх</>}</button>
        </form>
      </section>

      <section className="document-analysis-list">
        {loading && <div className="panel legal-empty">Баримтуудыг уншиж байна...</div>}
        {!loading && documents.length === 0 && <div className="panel legal-empty">Шинжилсэн PDF баримт алга.</div>}
        {documents.map((document) => (
          <article className="panel uploaded-document-card" key={document.id}>
            <header>
              <div><FileText size={18} /><div><h2>{document.title}</h2><p>{categoryLabel(document.category)} · {document.pageCount} хуудас · {new Date(document.uploadedAt).toLocaleDateString("mn-MN")}</p></div></div>
              <span className={`status-pill ${document.extractionStatus === "parsed" ? "status-published" : "status-unverified"}`}>{extractionLabel(document.extractionStatus)}</span>
            </header>
            {document.textPreview && <p className="legal-preview">{document.textPreview}</p>}
            {document.extractionError && <p className="document-extraction-warning">{document.extractionError}</p>}
            {document.facts.length === 0 && <p className="legal-empty">Автоматаар танигдсан баримт алга. Эх PDF-ийг гараар нягтлах шаардлагатай.</p>}
            {document.facts.length > 0 && (
              <div className="document-facts">
                {document.facts.map((fact) => (
                  <article className="document-fact" key={fact.id}>
                    <div><strong>{factLabels[fact.type] ?? "Танигдсан мөр"}</strong><span>Хуудас {fact.pageNumber} · итгэлцэл бага</span></div>
                    <p>{fact.value}</p>
                    <blockquote>{fact.exactText}</blockquote>
                  </article>
                ))}
              </div>
            )}
            <button
              className="button button-secondary comparison-trigger"
              type="button"
              disabled={comparisonBusyId === document.id}
              onClick={() => void compareWithLegalLibrary(document.id)}
            >
              <Scale size={14} />{comparisonBusyId === document.id ? "Харьцуулж байна..." : "Хуулийн сантай харьцуулах"}
            </button>
            {document.category === "contract" && (
              <>
                <div className="contract-date-confirmation">
                  <label htmlFor={`confirmed-signing-date-${document.id}`}>Гэрээ байгуулсан огноо (заавал биш)</label>
                  <input
                    id={`confirmed-signing-date-${document.id}`}
                    type="date"
                    value={confirmedSigningDates[document.id] ?? ""}
                    onChange={(event) => {
                      const date = event.currentTarget.value;
                      setConfirmedSigningDates((current) => ({ ...current, [document.id]: date }));
                      if (!date) setConfirmedDateChecks((current) => ({ ...current, [document.id]: false }));
                    }}
                  />
                  <label className="contract-date-confirmation-check">
                    <input
                      type="checkbox"
                      checked={confirmedDateChecks[document.id] ?? false}
                      disabled={!confirmedSigningDates[document.id]}
                      onChange={(event) => setConfirmedDateChecks((current) => ({
                        ...current,
                        [document.id]: event.currentTarget.checked,
                      }))}
                    />
                    Энэ огноог эх гэрээтэй тулгаж шалгасан
                  </label>
                  <p>Огноо тодорхойгүй байсан ч Gemini гэрээний задлагдсан агуулгыг шинжилнэ. Баталгаажуулсан огноо нь PDF-ээс ялгасан огноог өөрчлөхгүй.</p>
                </div>
                <button
                  className="button button-primary contract-analysis-trigger"
                  type="button"
                  disabled={contractAnalysisBusyId === document.id}
                  onClick={() => void runGeminiAnalysis(document.id)}
                >
                  <Sparkles size={14} />{contractAnalysisBusyId === document.id ? "Gemini шинжилж байна..." : "Gemini-р эрх зүйн шинжилгээ"}
                </button>
              </>
            )}
            {contractAnalyses.filter((report) => report.uploadedDocumentId === document.id).map((report) => (
              <ContractAnalysisReportCard report={report} key={report.id} />
            ))}
            {reports.filter((report) => report.uploadedDocumentId === document.id).map((report) => (
              <section className="comparison-report" key={report.id}>
                <header className="comparison-report-heading">
                  <div><h3>Харьцуулалтын тайлан</h3><p>{new Date(report.createdAt).toLocaleString("mn-MN")} · итгэлцэл бага</p></div>
                  <span className={`status-pill comparison-status-${report.status}`}>{comparisonStatusLabel(report.status)}</span>
                </header>
                <div className="comparison-safeguard"><Info size={15} /><p>Автомат хамаарлын тэмдэглэгээ нь хууль зүйн дүгнэлт биш. Хүний эрх зүйн хяналт заавал шаардлагатай.</p></div>
                {report.findings.map((finding) => (
                  <article className="comparison-finding" key={finding.id}>
                    <h4>{finding.legalProvision.title} · {provisionLabel(finding.legalProvision)}</h4>
                    <p className="comparison-page-reference">Хуулийн эх: хуудас {finding.legalProvision.pageNumbers.join(", ") || "тодорхойгүй"}</p>
                    <blockquote>{finding.legalProvision.exactText}</blockquote>
                    <a className="comparison-source-link" href={`/api/legal-library/file?documentId=${encodeURIComponent(finding.legalProvision.legalDocumentId)}`}>Хуулийн эх PDF татах</a>
                    {finding.legalProvision.sourceUrl && <a className="comparison-source-link" href={finding.legalProvision.sourceUrl} target="_blank" rel="noreferrer">Хуулийн эх сурвалж URL</a>}
                    <p className="comparison-explanation">{finding.explanation}</p>
                    <h5>Баримтын нотолгоо · хуудас {finding.documentPassage.pageNumber}</h5>
                    <blockquote>{finding.documentPassage.exactText}</blockquote>
                    <a className="comparison-source-link" href={`/api/document-analysis/file?documentId=${encodeURIComponent(finding.documentPassage.uploadedDocumentId)}`}>Шинжилсэн PDF татах</a>
                    <h5>Нэмэлт нотолгоо шаардлагатай</h5>
                    <ul>{finding.missingEvidence.map((item, index) => <li key={`${finding.id}-missing-${index}`}>{item}</li>)}</ul>
                  </article>
                ))}
                {report.findings.length === 0 && <p className="comparison-empty">{report.status === "unverified" ? "Хуулийн хувилбар эсвэл үйл явдлын огноо баталгаажаагүй тул харьцуулалт хийгээгүй." : "Автоматаар харьцуулах хангалттай нотолгоо олдоогүй. Энэ нь зөрчил байхгүй гэсэн дүгнэлт биш."}</p>}
                <div className="comparison-follow-up">
                  <div><h5>Баталгаажуулах алхам</h5><ul>{report.verificationSteps.map((step, index) => <li key={`${report.id}-step-${index}`}>{step}</li>)}</ul></div>
                  <div><h5>Хязгаарлалт</h5><ul>{report.limitations.map((limitation, index) => <li key={`${report.id}-limit-${index}`}>{limitation}</li>)}</ul></div>
                </div>
              </section>
            ))}
            <a className="button button-secondary document-original-link" href={`/api/document-analysis/file?documentId=${encodeURIComponent(document.id)}`}>
              <FileText size={14} />Эх PDF татах
            </a>
          </article>
        ))}
      </section>
    </div>
  );
}
