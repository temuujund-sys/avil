import type {
  ContractLegalAnalysisInput,
  ContractLegalContentObservation,
  ContractLegalAnalysisModelResponse,
  ContractLegalAnalysisReport,
  ContractContentRisk,
  ContractContentRiskCategory,
  ContractLegalFinding,
  ContractLegalFindingDraft,
  UploadedAnalysisDocument,
} from "@/types";
import {
  buildContractAnalysisReport,
  type ContractAnalysisPreparation,
} from "@/lib/documents/contract-analysis";
import { hasExactPageText } from "@/lib/documents/pdf-page-text";
import { parseExplicitDate } from "@/lib/crawler/publication-date";
import {
  AiProviderError,
  type ContractLegalAnalysisProvider,
} from "@/lib/ai/provider";

const FINDING_KEYS = new Set([
  "finding_title",
  "risk_level",
  "finding_status",
  "explanation",
  "contract_evidence_id",
  "legal_provision_id",
  "legal_comparison_explanation",
  "required_additional_evidence",
  "confidence",
]);
const RESPONSE_KEYS = new Set([
  "findings",
  "content_observations",
  "content_risks",
  "missing_evidence",
  "limitations",
  "verification_steps",
]);
const DISALLOWED_DEFINITIVE_CLAIM =
  /(?:авлига(?:д|ын|а)?\s+(?:оролцсон|гаргасан|тогтоогдсон|байна|үйлдсэн)|corruption\s+(?:occurred|proven)|хууль\s+зөрчсөн\s+(?:нь\s+)?(?:тогтоогдсон|илэрсэн)|хууль\s+зөрчсөн\s+байна)/iu;
const URL_TEXT = /https?:\/\/\S+/iu;
const MAX_FINDINGS = 20;
const MAX_LIST_ITEMS = 12;
const MAX_TEXT_LENGTH = 1600;

type ValidatedContractLegalAnalysisResponse = Omit<
  ContractLegalAnalysisModelResponse,
  "findings" | "content_observations" | "content_risks"
> & {
  findings: ContractLegalFinding[];
  content_observations: ContractLegalContentObservation[];
  content_risks: ContractContentRisk[];
};

const CONTENT_RISK_CATEGORIES = new Set<ContractContentRiskCategory>([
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
  "conflict_of_interest_indicators",
  "unusual_financial_arrangement",
  "integrity_risk_indicators",
  "other",
]);

export class ContractLegalAnalysisValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContractLegalAnalysisValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateText(value: unknown, field: string, maximum = MAX_TEXT_LENGTH): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maximum) {
    throw new ContractLegalAnalysisValidationError(`${field} текст буруу эсвэл зөвшөөрөгдсөн хэмжээнээс урт байна.`);
  }
  const text = value.trim();
  if (
    URL_TEXT.test(text) ||
    DISALLOWED_DEFINITIVE_CLAIM.test(text) ||
    !/[\u0400-\u04FF]/u.test(text)
  ) {
    throw new ContractLegalAnalysisValidationError(`${field} Монгол хэлээр байх ёстой бөгөөд URL эсвэл баталгаагүй эцсийн хууль зүйн дүгнэлт агуулж болохгүй.`);
  }
  return text;
}

function validateTextList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || value.length > MAX_LIST_ITEMS) {
    throw new ContractLegalAnalysisValidationError(`${field} жагсаалтын бүтэц буруу байна.`);
  }
  return value.map((item, index) => validateText(item, `${field}[${index}]`, 600));
}

function validateFinding(
  value: unknown,
  input: ContractLegalAnalysisInput,
): ContractLegalFinding {
  if (!isRecord(value) || Object.keys(value).some((key) => !FINDING_KEYS.has(key))) {
    throw new ContractLegalAnalysisValidationError("AI олдворын бүтэц буруу эсвэл зөвшөөрөөгүй талбартай байна.");
  }
  const {
    finding_title,
    risk_level,
    finding_status,
    explanation,
    contract_evidence_id,
    legal_provision_id,
    legal_comparison_explanation,
    required_additional_evidence,
    confidence,
  } = value;
  if (
    risk_level !== "low" && risk_level !== "medium" && risk_level !== "high"
  ) throw new ContractLegalAnalysisValidationError("Олдворын эрсдэлийн түвшин буруу байна.");
  if (
    finding_status !== "possible_risk" &&
    finding_status !== "potential_legal_violation" &&
    finding_status !== "insufficient_evidence" &&
    finding_status !== "unverified" &&
    finding_status !== "no_issue_identified"
  ) throw new ContractLegalAnalysisValidationError("Олдворын төлөв зөвшөөрөгдөөгүй байна.");
  if (confidence !== "low" && confidence !== "medium" && confidence !== "high") {
    throw new ContractLegalAnalysisValidationError("Олдворын итгэлцлийн түвшин буруу байна.");
  }
  if (typeof contract_evidence_id !== "string" || typeof legal_provision_id !== "string") {
    throw new ContractLegalAnalysisValidationError("Олдворын эх сурвалжийн ID шаардлагатай.");
  }
  if (
    !Array.isArray(required_additional_evidence) ||
    required_additional_evidence.length === 0 ||
    required_additional_evidence.length > MAX_LIST_ITEMS
  ) {
    throw new ContractLegalAnalysisValidationError("Нэмэлт нотолгооны жагсаалтын бүтэц буруу байна.");
  }

  const evidence = input.contract_evidence.find((item) => item.id === contract_evidence_id);
  const legalProvision = input.legal_provisions.find((item) => item.id === legal_provision_id);
  if (!evidence || !evidence.exact_text.trim() || evidence.page_number < 1) {
    throw new ContractLegalAnalysisValidationError("Олдворын гэрээний эшлэл/page нотолгоо оролтод байхгүй байна.");
  }
  if (
    !legalProvision ||
    !legalProvision.exact_legal_text.trim() ||
    (legalProvision.legal_pdf_page === null
      ? legalProvision.record_origin !== "provided_text"
      : !Number.isInteger(legalProvision.legal_pdf_page) || legalProvision.legal_pdf_page < 1)
  ) {
    throw new ContractLegalAnalysisValidationError("Олдворын хуулийн зүйл, заалтын эх нотолгоо оролтод байхгүй байна.");
  }

  const explanationText = validateText(explanation, "explanation");
  const legalExplanationText = validateText(legal_comparison_explanation, "legal_comparison_explanation");
  const additionalEvidence = required_additional_evidence.map((item, index) =>
    validateText(item, `required_additional_evidence[${index}]`, 600),
  );
  const proposedStatus = finding_status as ContractLegalFindingDraft["finding_status"];
  const applicabilityUnverified = legalProvision.verification_status !== "verified";
  const findingStatus = applicabilityUnverified
    ? "unverified"
    : proposedStatus === "potential_legal_violation" ? "possible_risk" : proposedStatus;
  const statusNote = applicabilityUnverified
    ? " Хуулийн эхийн баталгаажуулалт эсвэл үйл явдлын огноонд хэрэглэх хувилбар тогтоогдоогүй тул applicability unverified."
    : proposedStatus === "potential_legal_violation"
    ? " Автомат шинжилгээ нь хэрэглэх хүрээг хуульчаар баталгаажуулж чадаагүй тул төлөвийг болзошгүй эрсдэл болгон хязгаарлав."
    : "";
  const authoritativeCitation = {
    contract_quote: evidence.exact_text,
    contract_page: evidence.page_number,
    legal_document_id: legalProvision.legal_document_id,
    law_name: legalProvision.law_name,
    article_number: legalProvision.article_number,
    exact_legal_text: legalProvision.exact_legal_text,
    legal_source_url: legalProvision.legal_source_url,
    legal_record_origin: legalProvision.record_origin,
    legal_verification_status: legalProvision.verification_status,
    legal_effective_from: legalProvision.effective_from,
    legal_effective_to: legalProvision.effective_to,
    legal_version: legalProvision.version,
    legal_notes: legalProvision.notes,
    legal_effective_date: legalProvision.legal_effective_date,
    legal_page: legalProvision.legal_pdf_page,
    applicable_event_date: legalProvision.applicable_event_date,
  };

  return {
    finding_title: validateText(finding_title, "finding_title", 180),
    risk_level,
    finding_status: findingStatus,
    explanation: `${explanationText}${statusNote}`,
    contract_evidence_id: evidence.id,
    legal_provision_id: legalProvision.id,
    legal_comparison_explanation: legalExplanationText,
    required_additional_evidence: additionalEvidence,
    confidence,
    ...authoritativeCitation,
    human_review_required: true,
  };
}

function validateContentObservation(
  value: unknown,
  input: ContractLegalAnalysisInput,
): ContractLegalContentObservation {
  if (!isRecord(value) || Object.keys(value).some((key) =>
    !["title", "observation", "contract_evidence_id", "confidence"].includes(key),
  )) {
    throw new ContractLegalAnalysisValidationError("Гэрээний агуулгын ажиглалтын бүтэц буруу байна.");
  }
  const { title, observation, contract_evidence_id, confidence } = value;
  if (
    typeof contract_evidence_id !== "string" ||
    (confidence !== "low" && confidence !== "medium" && confidence !== "high")
  ) {
    throw new ContractLegalAnalysisValidationError("Гэрээний ажиглалтын нотолгооны ID эсвэл итгэлцэл буруу байна.");
  }
  const evidence = input.contract_evidence.find((item) => item.id === contract_evidence_id);
  if (!evidence || !evidence.exact_text.trim() || evidence.page_number < 1) {
    throw new ContractLegalAnalysisValidationError("Гэрээний ажиглалтын page-backed эшлэл оролтод байхгүй байна.");
  }
  return {
    title: validateText(title, "content_observation.title", 180),
    observation: validateText(observation, "content_observation.observation"),
    contract_evidence_id: evidence.id,
    confidence,
    contract_quote: evidence.exact_text,
    contract_page: evidence.page_number,
  };
}

function clauseNumberFromEvidence(text: string): string | null {
  return /^\s*((?:\d+\.)+\d+|\d+)[.)]?\s/u.exec(text)?.[1] ?? null;
}

function validateContentRisk(
  value: unknown,
  input: ContractLegalAnalysisInput,
): ContractContentRisk {
  const allowedKeys = new Set([
    "finding_title",
    "risk_category",
    "risk_level",
    "explanation",
    "contract_evidence_ids",
    "required_additional_evidence",
    "confidence",
  ]);
  if (!isRecord(value) || Object.keys(value).some((key) => !allowedKeys.has(key))) {
    throw new ContractLegalAnalysisValidationError("Гэрээний агуулгын эрсдэлийн бүтэц буруу байна.");
  }
  const {
    finding_title,
    risk_category,
    risk_level,
    explanation,
    contract_evidence_ids,
    required_additional_evidence,
    confidence,
  } = value;
  if (
    typeof risk_category !== "string" ||
    !CONTENT_RISK_CATEGORIES.has(risk_category as ContractContentRiskCategory) ||
    (risk_level !== "low" && risk_level !== "medium" && risk_level !== "high") ||
    (confidence !== "low" && confidence !== "medium" && confidence !== "high") ||
    !Array.isArray(contract_evidence_ids) ||
    contract_evidence_ids.length === 0 ||
    contract_evidence_ids.length > 5 ||
    contract_evidence_ids.some((id) => typeof id !== "string") ||
    new Set(contract_evidence_ids).size !== contract_evidence_ids.length ||
    !Array.isArray(required_additional_evidence) ||
    required_additional_evidence.length === 0 ||
    required_additional_evidence.length > MAX_LIST_ITEMS
  ) {
    throw new ContractLegalAnalysisValidationError("Гэрээний агуулгын эрсдэлийн талбар буруу байна.");
  }

  const evidence = contract_evidence_ids.map((id) =>
    input.contract_evidence.find((item) => item.id === id),
  );
  if (evidence.some((item) => !item || !item.exact_text.trim() || item.page_number < 1)) {
    throw new ContractLegalAnalysisValidationError("Гэрээний эрсдэлийн эх эшлэл эсвэл хуудас хүсэлтэд байхгүй байна.");
  }

  const citedEvidence = evidence.filter((item): item is NonNullable<typeof item> => item !== undefined);
  return {
    finding_title: validateText(finding_title, "content_risk.finding_title", 180),
    risk_category: risk_category as ContractContentRiskCategory,
    risk_level,
    finding_status: "possible_risk",
    explanation: validateText(explanation, "content_risk.explanation"),
    contract_evidence_ids: citedEvidence.map((item) => item.id),
    contract_evidence: citedEvidence.map((item) => ({
      id: item.id,
      clause_number: clauseNumberFromEvidence(item.exact_text),
      exact_text: item.exact_text,
      page_number: item.page_number,
    })),
    required_additional_evidence: required_additional_evidence.map((item, index) =>
      validateText(item, `content_risk.required_additional_evidence[${index}]`, 600),
    ),
    confidence,
  };
}

export function validateContractLegalAnalysisResponse(
  value: unknown,
  input: ContractLegalAnalysisInput,
): ValidatedContractLegalAnalysisResponse {
  if (!isRecord(value) || Object.keys(value).some((key) => !RESPONSE_KEYS.has(key))) {
    throw new ContractLegalAnalysisValidationError("Gemini-ийн хариу зөвшөөрөгдсөн бүтэцтэй биш байна.");
  }
  if (!Array.isArray(value.findings) || value.findings.length > MAX_FINDINGS) {
    throw new ContractLegalAnalysisValidationError("Gemini-ийн олдворын тоо эсвэл бүтэц буруу байна.");
  }
  if (
    value.content_observations !== undefined &&
    (!Array.isArray(value.content_observations) || value.content_observations.length > MAX_FINDINGS)
  ) {
    throw new ContractLegalAnalysisValidationError("Gemini-ийн агуулгын ажиглалтын тоо эсвэл бүтэц буруу байна.");
  }
  if (
    value.content_risks !== undefined &&
    (!Array.isArray(value.content_risks) || value.content_risks.length > MAX_FINDINGS)
  ) {
    throw new ContractLegalAnalysisValidationError("Gemini-ийн агуулгын эрсдэлийн тоо эсвэл бүтэц буруу байна.");
  }
  const contractEvidenceIds = new Set(input.contract_evidence.map((item) => item.id));
  const legalProvisionIds = new Set(input.legal_provisions.map((item) => item.id));
  const findings = value.findings.map((item) => validateFinding(item, input));
  const contentObservations = (value.content_observations ?? []).map((item) =>
    validateContentObservation(item, input),
  );
  const contentRisks = (value.content_risks ?? []).map((item) =>
    validateContentRisk(item, input),
  );
  if (findings.some((finding) =>
    !contractEvidenceIds.has(finding.contract_evidence_id) ||
    !legalProvisionIds.has(finding.legal_provision_id),
  )) {
    throw new ContractLegalAnalysisValidationError("Gemini-ийн эшлэлүүд хүсэлтийн evidence ID-тай таарахгүй байна.");
  }
  return {
    findings,
    content_observations: contentObservations,
    content_risks: contentRisks,
    missing_evidence: validateTextList(value.missing_evidence, "missing_evidence"),
    limitations: validateTextList(value.limitations, "limitations"),
    verification_steps: validateTextList(value.verification_steps, "verification_steps"),
  };
}

function allRequiredEvidenceExists(
  document: UploadedAnalysisDocument,
  input: ContractLegalAnalysisInput,
): boolean {
  return input.contract_evidence.every((evidence) =>
    document.pages.some((page) =>
      page.pageNumber === evidence.page_number &&
      hasExactPageText(page, evidence.exact_text, evidence.source),
    ),
  ) && input.legal_provisions.every((provision) =>
    (() => {
      const effectiveFrom = parseExplicitDate(provision.effective_from ?? "");
      const legalEffectiveDate = parseExplicitDate(provision.legal_effective_date ?? "");
      const hasEffectiveTo = provision.effective_to !== null;
      const effectiveTo = hasEffectiveTo
        ? parseExplicitDate(provision.effective_to ?? "")
        : undefined;
      const applicableDate = parseExplicitDate(provision.applicable_event_date ?? "");
      return document.id === input.contract.id &&
        Boolean(provision.exact_legal_text.trim()) &&
        (provision.legal_pdf_page === null
          ? provision.record_origin === "provided_text"
          : Number.isInteger(provision.legal_pdf_page) && provision.legal_pdf_page > 0) &&
        /^https:\/\/(?:[^/]+\.)?legalinfo\.mn(?:\/|$)/iu.test(provision.legal_source_url) &&
        provision.verification_status === "verified" &&
        Boolean(effectiveFrom && legalEffectiveDate && applicableDate) &&
        legalEffectiveDate === effectiveFrom &&
        (!hasEffectiveTo || Boolean(effectiveTo)) &&
        Boolean(effectiveFrom && applicableDate &&
          Date.parse(effectiveFrom) <= Date.parse(applicableDate) &&
          (!effectiveTo || Date.parse(applicableDate) < Date.parse(effectiveTo)));
    })(),
  );
}

export type ContractAnalysisExecution =
  | { status: "completed"; report: ContractLegalAnalysisReport }
  | { status: "not_called"; message: string; code: "AI_INVALID_INPUT" }
  | { status: "invalid_response"; message: string; code: "AI_INVALID_RESPONSE" }
  | { status: "provider_error"; message: string; code: string; httpStatus: number };

export async function executeAndPersistContractAnalysis(
  document: UploadedAnalysisDocument,
  preparation: ContractAnalysisPreparation,
  provider: ContractLegalAnalysisProvider,
  persist: (report: ContractLegalAnalysisReport) => Promise<void>,
  generatedAt = new Date(),
): Promise<ContractAnalysisExecution> {
  const input = preparation.input;
  if (preparation.status !== "ready" || !input || !allRequiredEvidenceExists(document, input)) {
    return {
      status: "not_called",
      message: "Шинжилгээнд ашиглах PDF-ийн эх сурвалжийн бүрэн бүтэн байдлыг баталгаажуулж чадсангүй.",
      code: "AI_INVALID_INPUT",
    };
  }

  let response: unknown;
  try {
    response = await provider.analyzeContract(input);
  } catch (error) {
    if (error instanceof AiProviderError) {
      console.error("Contract AI provider request failed.", {
        provider: provider.name,
        code: error.code,
        upstreamStatus: error.upstreamStatus,
        upstreamCode: error.upstreamCode,
        message: error.message,
      });
      return {
        status: "provider_error",
        message: error.publicMessage,
        code: error.code,
        httpStatus: error.httpStatus,
      };
    }
    console.error("Contract AI provider request failed.", {
      provider: provider.name,
      errorName: error instanceof Error ? error.name : typeof error,
      message: "Unclassified provider error; details suppressed.",
    });
    return {
      status: "provider_error",
      message: "Gemini гэрээний шинжилгээний хүсэлтийг боловсруулах боломжгүй байна.",
      code: "AI_UPSTREAM_FAILED",
      httpStatus: 502,
    };
  }

  let validated: ValidatedContractLegalAnalysisResponse;
  try {
    validated = validateContractLegalAnalysisResponse(response, input);
  } catch {
    return {
      status: "invalid_response",
      message: "Gemini-ийн хариуг эх сурвалж, page болон бүтэцтэй тулган баталгаажуулж чадсангүй. Тайлан хадгалаагүй.",
      code: "AI_INVALID_RESPONSE",
    };
  }

  const findings: ContractLegalFinding[] = validated.findings;
  const report = buildContractAnalysisReport(
    document,
    preparation,
    findings,
    {
      missing_evidence: validated.missing_evidence,
      limitations: validated.limitations,
      verification_steps: validated.verification_steps,
      contentObservations: validated.content_observations,
      contentRisks: validated.content_risks,
    },
    provider.name,
    generatedAt,
  );
  await persist(report);
  return { status: "completed", report };
}

