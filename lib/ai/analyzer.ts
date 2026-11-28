import { randomUUID } from "node:crypto";
import type {
  AiAnalysis,
  AiAnalysisInput,
  AiGroundedStatement,
} from "@/types";
import { AiProviderError, type AiAnalysisProvider } from "@/lib/ai/provider";

const MAX_STATEMENTS = 8;
const MAX_EVIDENCE_REFERENCES = 20;
const MAX_TEXT_LENGTH = 900;
const RESPONSE_FIELDS = new Set([
  "summary",
  "observedFacts",
  "interpretations",
  "potentialRisks",
  "verificationNeeded",
  "followUpActions",
]);
const DISALLOWED_CLAIM = /(?:авлиг|corrupt|bribery|хууль\s+зөрч|хууль\s+бус|хуульд\s+нийц(?:эхгүй|ээгүй)|зөрчил\s+(?:мөн|тогтоогдсон))/iu;
const SOURCE_URL = /https?:\/\/\S+/iu;
const LEGAL_CITATION = /(?:\b\d+(?:\.\d+){0,4}\s*(?:дугаар\s*)?(?:зүйл|заалт)|(?:зүйл|заалт)\s*№?\s*\d)/iu;

export class AiAnalysisValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiAnalysisValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateText(
  value: unknown,
  field: string,
  requirements: AiAnalysisInput["requirements"],
): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > MAX_TEXT_LENGTH) {
    throw new AiAnalysisValidationError(`${field} текст буруу эсвэл зөвшөөрөгдсөн хэмжээнээс их байна.`);
  }
  const text = value.trim();
  if (SOURCE_URL.test(text)) throw new AiAnalysisValidationError(`${field} эх сурвалжийн URL зохиосон байж болзошгүй.`);
  if (DISALLOWED_CLAIM.test(text)) throw new AiAnalysisValidationError(`${field} баталгаагүй хууль, авлигын дүгнэлт агуулж байна.`);
  const legalCitation = text.match(LEGAL_CITATION);
  if (legalCitation && !requirements.some((item) => item.articleReference && text.includes(item.articleReference))) {
    throw new AiAnalysisValidationError(`${field} оролтод байхгүй хуулийн зүйл, заалт дурдсан байна.`);
  }
  return text;
}

function validateCitations(value: unknown, allowedEvidenceIds: Set<string>, field: string): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EVIDENCE_REFERENCES) {
    throw new AiAnalysisValidationError(`${field} нотолгооны ID-ууд шаардлагатай.`);
  }
  const citations = value.map((item) => {
    if (typeof item !== "string" || !allowedEvidenceIds.has(item)) {
      throw new AiAnalysisValidationError(`${field} үл мэдэгдэх нотолгооны ID агуулж байна.`);
    }
    return item;
  });
  if (new Set(citations).size !== citations.length) {
    throw new AiAnalysisValidationError(`${field} давхардсан нотолгооны ID агуулж байна.`);
  }
  return citations;
}

function validateStatement(
  value: unknown,
  allowedEvidenceIds: Set<string>,
  requirements: AiAnalysisInput["requirements"],
  field: string,
): AiGroundedStatement {
  if (!isRecord(value)) throw new AiAnalysisValidationError(`${field} бүтэц буруу байна.`);
  if (Object.keys(value).some((key) => key !== "text" && key !== "evidenceIds")) {
    throw new AiAnalysisValidationError(`${field} зөвшөөрөөгүй талбар агуулж байна.`);
  }
  const text = validateText(value.text, field, requirements);
  return {
    text,
    evidenceIds: validateCitations(value.evidenceIds, allowedEvidenceIds, field),
  };
}

function validateStatementList(
  value: unknown,
  allowedEvidenceIds: Set<string>,
  requirements: AiAnalysisInput["requirements"],
  field: string,
): AiGroundedStatement[] {
  if (!Array.isArray(value) || value.length > MAX_STATEMENTS) {
    throw new AiAnalysisValidationError(`${field} жагсаалт буруу байна.`);
  }
  return value.map((item, index) => validateStatement(item, allowedEvidenceIds, requirements, `${field}[${index}]`));
}

function validateTextList(
  value: unknown,
  requirements: AiAnalysisInput["requirements"],
  field: string,
): string[] {
  if (!Array.isArray(value) || value.length > MAX_STATEMENTS) {
    throw new AiAnalysisValidationError(`${field} жагсаалт буруу байна.`);
  }
  return value.map((item, index) => validateText(item, `${field}[${index}]`, requirements));
}

export function validateAiAnalysisResponse(
  value: unknown,
  input: AiAnalysisInput,
): Omit<AiAnalysis, "id" | "scanId" | "organizationId" | "provider" | "generatedAt" | "legalLimitation" | "evidenceSources"> {
  if (!isRecord(value)) throw new AiAnalysisValidationError("AI хариу JSON объект биш байна.");
  if (Object.keys(value).some((key) => !RESPONSE_FIELDS.has(key))) {
    throw new AiAnalysisValidationError("AI хариу зөвшөөрөөгүй талбар агуулж байна.");
  }
  const evidenceIds = new Set(input.evidence.map((item) => item.id));
  if (evidenceIds.size === 0) throw new AiAnalysisValidationError("AI тайлбарт ашиглах нотолгоо алга.");

  return {
    summary: validateStatement(value.summary, evidenceIds, input.requirements, "summary"),
    observedFacts: validateStatementList(value.observedFacts, evidenceIds, input.requirements, "observedFacts"),
    interpretations: validateStatementList(value.interpretations, evidenceIds, input.requirements, "interpretations"),
    potentialRisks: validateStatementList(value.potentialRisks, evidenceIds, input.requirements, "potentialRisks"),
    verificationNeeded: validateTextList(value.verificationNeeded, input.requirements, "verificationNeeded"),
    followUpActions: validateTextList(value.followUpActions, input.requirements, "followUpActions"),
  };
}

export async function createAiAnalysis(
  input: AiAnalysisInput,
  provider: AiAnalysisProvider,
  generatedAt = new Date(),
): Promise<AiAnalysis> {
  const output = validateAiAnalysisResponse(await provider.analyze(input), input);
  const usedIds = new Set([
    ...output.summary.evidenceIds,
    ...output.observedFacts.flatMap((item) => item.evidenceIds),
    ...output.interpretations.flatMap((item) => item.evidenceIds),
    ...output.potentialRisks.flatMap((item) => item.evidenceIds),
  ]);
  const evidenceSources = input.evidence
    .filter((item) => usedIds.has(item.id))
    .map((item) => ({ id: item.id, url: item.documentUrl ?? item.sourceUrl, label: item.title || item.observation }));
  const hasUnverifiedLegalText = input.requirements.length === 0 ||
    input.requirements.some((item) => !item.verifiedLegalText?.trim());

  return {
    id: randomUUID(),
    scanId: input.scan.id,
    organizationId: input.organization.id,
    provider: provider.name,
    generatedAt: generatedAt.toISOString(),
    ...output,
    legalLimitation: hasUnverifiedLegalText
      ? "Нэг буюу хэд хэдэн шаардлагын баталгаажсан хуулийн эх бичвэр бүртгэгдээгүй тул тэдгээрт хуульд нийцсэн эсэхийг энэ AI тайлбараар тогтоох боломжгүй."
      : "Энэхүү AI тайлбар нь хуульд нийцсэн эсэхийг эцэслэн тогтоохгүй; хуулийн эх бичвэрийг мэргэжлийн хүнээр нягтална уу.",
    evidenceSources,
  };
}

export type AiAnalysisExecution =
  | { status: "completed"; analysis: AiAnalysis }
  | { status: "no_evidence"; message: string }
  | { status: "invalid_response"; message: string }
  | { status: "provider_error"; message: string; code: string; httpStatus: number };

export async function executeAiAnalysis(
  input: AiAnalysisInput,
  provider: AiAnalysisProvider,
  generatedAt = new Date(),
): Promise<AiAnalysisExecution> {
  if (input.evidence.length === 0) {
    return {
      status: "no_evidence",
      message: "Энэ сканд AI-аар тайлбарлах нотолгоо бүртгэгдээгүй. AI нь ажиглалт, эрсдэл зохиохгүй.",
    };
  }
  try {
    return { status: "completed", analysis: await createAiAnalysis(input, provider, generatedAt) };
  } catch (error) {
    if (error instanceof AiAnalysisValidationError) {
      return {
        status: "invalid_response",
        message: "AI-ийн хариуг нотолгоо болон бүтэцтэй тулган баталгаажуулж чадсангүй. Үр дүнг хадгалаагүй.",
      };
    }
    if (error instanceof AiProviderError) {
      console.error("AI provider request failed.", {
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
    console.error("AI provider request failed.", {
      provider: provider.name,
      errorName: error instanceof Error ? error.name : typeof error,
      message: "Unclassified provider error; details suppressed.",
    });
    return {
      status: "provider_error",
      message: "AI үйлчилгээтэй холбогдож чадсангүй. Сканын нотолгоо өөрчлөгдөөгүй.",
      code: "AI_UPSTREAM_FAILED",
      httpStatus: 502,
    };
  }
}
