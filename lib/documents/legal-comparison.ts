import { randomUUID } from "node:crypto";
import type {
  DocumentFact,
  LegalComparisonFinding,
  LegalComparisonReport,
  LegalLibraryDocument,
  LegalProvision,
  LegalProvisionCitation,
  UploadedAnalysisDocument,
} from "@/types";
import { parseExplicitDate } from "@/lib/crawler/publication-date";

const TOKEN = /\p{L}{4,}/gu;
const STOP_WORDS = new Set([
  "байна",
  "байх",
  "бөгөөд",
  "болон",
  "гэсэн",
  "дараах",
  "зүйл",
  "зүйлд",
  "зүйлийн",
  "заалт",
  "заалтад",
  "заалтын",
  "тухай",
  "энэ",
  "гэрээ",
  "гэрээг",
  "гэрээний",
  "гэрээнд",
  "гэрээгээр",
  "хэсэг",
  "хэсэгт",
  "хэсгийн",
  "хууль",
  "хуульд",
  "хуулийн",
  "хуулиар",
  "тухайн",
]);
const PROVISION_SPECIFICITY: Record<LegalProvision["provisionType"], number> = {
  chapter: 0,
  article: 1,
  section: 2,
  clause: 3,
  unclassified: 0,
};

export interface LegalEvidenceCandidate {
  legalDocument: LegalLibraryDocument;
  provision: LegalProvision;
  fact: DocumentFact;
  sharedTerms: string[];
}

export interface ApplicableLegalEvidenceMatch extends LegalEvidenceCandidate {
  applicableEventDate: string;
}

export type PotentialLegalEvidenceMatch = LegalEvidenceCandidate;

function terms(text: string): Set<string> {
  return new Set(
    (text.toLocaleLowerCase("mn").match(TOKEN) ?? [])
      .filter((term) => !STOP_WORDS.has(term)),
  );
}

function eventDate(document: UploadedAnalysisDocument): { date?: string; fact?: DocumentFact } {
  const fact = document.facts.find((item) => item.type === "signing_date") ??
    document.facts.find((item) => item.type === "effective_date");
  if (!fact) return {};
  const date = parseExplicitDate(fact.value);
  return date ? { date, fact } : {};
}

export function getApplicableLegalDocuments(
  documents: LegalLibraryDocument[],
  eventDateValue: string,
): LegalLibraryDocument[] {
  const eventTime = Date.parse(eventDateValue);
  if (!Number.isFinite(eventTime)) return [];
  return documents.filter((document) => {
    if (
      document.verificationStatus !== "verified" ||
      (document.extractionStatus !== "parsed" && document.recordOrigin !== "provided_text") ||
      !document.effectiveDate
    ) return false;
    const effectiveDate = parseExplicitDate(document.effectiveDate);
    if (!effectiveDate || Date.parse(effectiveDate) > eventTime) return false;
    if (!document.replacementDate) return true;
    const replacementDate = parseExplicitDate(document.replacementDate);
    return replacementDate !== undefined && eventTime < Date.parse(replacementDate);
  });
}

function compareCandidate(
  left: LegalEvidenceCandidate,
  right: LegalEvidenceCandidate,
): number {
  return right.sharedTerms.length - left.sharedTerms.length ||
    PROVISION_SPECIFICITY[right.provision.provisionType] - PROVISION_SPECIFICITY[left.provision.provisionType];
}

function legalCitation(
  legalDocument: LegalLibraryDocument,
  provision: LegalProvision,
): LegalProvisionCitation {
  return {
    legalDocumentId: legalDocument.id,
    title: legalDocument.title,
    documentType: legalDocument.documentType,
    sourceUrl: legalDocument.sourceUrl,
    effectiveDate: legalDocument.effectiveDate,
    provisionId: provision.id,
    provisionType: provision.provisionType,
    ...(provision.articleNumber ? { articleNumber: provision.articleNumber } : {}),
    ...(provision.sectionNumber ? { sectionNumber: provision.sectionNumber } : {}),
    ...(provision.clauseNumber ? { clauseNumber: provision.clauseNumber } : {}),
    pageNumbers: provision.pageNumbers,
    exactText: provision.sourceText,
  };
}

function factCitation(document: UploadedAnalysisDocument, fact: DocumentFact) {
  return {
    uploadedDocumentId: document.id,
    originalFileName: document.originalFileName,
    factId: fact.id,
    pageNumber: fact.pageNumber,
    exactText: fact.exactText,
  };
}

function buildCandidates(
  uploadedDocument: UploadedAnalysisDocument,
  legalDocuments: LegalLibraryDocument[],
  provisions: LegalProvision[],
): LegalEvidenceCandidate[] {
  const applicableDocuments = legalDocuments.filter((document) =>
    provisions.some((provision) => provision.legalDocumentId === document.id),
  );
  const bestByFactAndLaw = new Map<string, LegalEvidenceCandidate>();
  for (const legalDocument of applicableDocuments) {
    const legalProvisions = provisions.filter((provision) =>
      provision.legalDocumentId === legalDocument.id &&
      ["article", "section", "clause"].includes(provision.provisionType) &&
      provision.sourceText.trim(),
    );
    for (const fact of uploadedDocument.facts) {
      const factTerms = terms(fact.exactText);
      for (const provision of legalProvisions) {
        const provisionTerms = terms(provision.sourceText);
        const sharedTerms = [...factTerms].filter((term) => provisionTerms.has(term));
        if (sharedTerms.length < 2) continue;
        const candidate: LegalEvidenceCandidate = { legalDocument, provision, fact, sharedTerms };
        const key = `${legalDocument.id}:${fact.id}`;
        const current = bestByFactAndLaw.get(key);
        if (!current || compareCandidate(candidate, current) < 0) bestByFactAndLaw.set(key, candidate);
      }
    }
  }
  return [...bestByFactAndLaw.values()].sort(compareCandidate).slice(0, 50);
}

export function findApplicableLegalEvidenceMatches(
  document: UploadedAnalysisDocument,
  legalDocuments: LegalLibraryDocument[],
  provisions: LegalProvision[],
  eventDateValue: string,
): ApplicableLegalEvidenceMatch[] {
  return buildCandidates(
    document,
    getApplicableLegalDocuments(legalDocuments, eventDateValue),
    provisions,
  ).map((candidate) => ({ ...candidate, applicableEventDate: eventDateValue }));
}

export function findPotentialLegalEvidenceMatches(
  document: UploadedAnalysisDocument,
  legalDocuments: LegalLibraryDocument[],
  provisions: LegalProvision[],
): PotentialLegalEvidenceMatch[] {
  return buildCandidates(document, legalDocuments, provisions);
}

function makeFinding(candidate: LegalEvidenceCandidate, document: UploadedAnalysisDocument): LegalComparisonFinding {
  const citation = legalCitation(candidate.legalDocument, candidate.provision);
  const sharedTerms = candidate.sharedTerms.join(", ");
  return {
    id: randomUUID(),
    status: "possible_risk",
    legalProvision: citation,
    documentPassage: factCitation(document, candidate.fact),
    explanation: `Баримтын хуудас ${candidate.fact.pageNumber} болон ${candidate.legalDocument.title}-ийн заалтад (“${sharedTerms}”) ижил үгс байна. Энэ нь зөвхөн хүний нягтлах эхийг сонгосон; зөрчил, хууль зөрчсөн үйлдэл гэж тогтоогоогүй.`,
    missingEvidence: [
      "Энэ заалт үйл явдалд хэрэглэх эсэх, холбогдох хуулийн редакцыг хуульч баталгаажуулах.",
      "Гэрээний хэрэгжилт болон шаардлагатай хавсралт, төлбөрийн баримтыг эх хувиас нягтлах.",
    ],
    confidence: "low",
    humanLegalReviewRequired: true,
  };
}

export function buildLegalComparisonReport(
  document: UploadedAnalysisDocument,
  legalDocuments: LegalLibraryDocument[],
  provisions: LegalProvision[],
  createdAt = new Date(),
): LegalComparisonReport {
  const overview = {
    title: document.title,
    category: document.category,
    originalFileName: document.originalFileName,
    pageCount: document.pageCount,
    extractionStatus: document.extractionStatus,
  };
  const base = {
    id: randomUUID(),
    uploadedDocumentId: document.id,
    createdAt: createdAt.toISOString(),
    documentOverview: overview,
    extractedFacts: document.facts,
    findings: [] as LegalComparisonFinding[],
    relevantLaws: [] as LegalProvisionCitation[],
    missingEvidence: [] as string[],
    verificationSteps: [
      "Баримтын эшлэл болон PDF-ийн хуудасны дугаарыг эх хувиас тулгах.",
      "Үйл явдлын огноонд хүчинтэй хуулийн эх, зүйл, заалтыг хуульч баталгаажуулах.",
      "Дутуу хавсралт, хэрэгжилтийн болон төлбөрийн нотолгоог авах.",
      "Эцсийн дүгнэлтийг мэргэшсэн хуульчаар хянуулах.",
    ],
    confidence: "low" as const,
    limitations: [
      "Энэ нь үгийн давхцалд суурилсан хамаарал илрүүлэгч бөгөөд хууль зүйн зөрчил тогтоохгүй.",
      "Хуулийн сангийн бүрэн байдал болон баримтын агуулгыг хүний хяналтаар баталгаажуулна.",
      "OCR хийхгүй; дутуу эсвэл уншигдахгүй PDF-ээс хууль зүйн дүгнэлт хийхгүй.",
      "Автомат систем `potential_violation` эсвэл `no_issue_detected` гэсэн эцсийн төлөв өгөхгүй.",
    ],
    humanLegalReviewRequired: true as const,
  };

  if (document.extractionStatus !== "parsed") {
    return {
      ...base,
      status: "unverified",
      missingEvidence: ["Uploaded PDF-ийн текст бүрэн задраагүй; OCR эсвэл гар нягтлал шаардлагатай."],
    };
  }
  const relevantEvent = eventDate(document);
  if (!relevantEvent.date) {
    return {
      ...base,
      status: "unverified",
      missingEvidence: ["Баримтад баталгаатай үйл явдлын огноо ялгараагүй тул хэрэглэх хуулийн редакцыг тогтоох боломжгүй."],
    };
  }
  const applicableDocuments = getApplicableLegalDocuments(legalDocuments, relevantEvent.date);
  if (applicableDocuments.length === 0) {
    return {
      ...base,
      status: "unverified",
      missingEvidence: ["Үйл явдлын огноонд хүчинтэй, текст бүрэн, хүний баталгаажуулсан хуулийн хувилбар олдсонгүй."],
    };
  }

  const candidates = findApplicableLegalEvidenceMatches(
    document,
    legalDocuments,
    provisions,
    relevantEvent.date,
  );
  if (candidates.length === 0) {
    return {
      ...base,
      status: "insufficient_evidence",
      missingEvidence: [
        "Шууд харьцуулах хангалттай баримтын эшлэл болон хууль зүйн шалгуур автоматаар тогтоогдоогүй.",
        "Шалгах шаардлагатай зүйл, заалтыг хуульч эх сурвалжаас сонгох.",
      ],
    };
  }

  const findings = candidates.map((candidate) => makeFinding(candidate, document));
  const relevantLaws = [...new Map(
    candidates.map((candidate) => {
      const citation = legalCitation(candidate.legalDocument, candidate.provision);
      return [citation.provisionId, citation] as const;
    }),
  ).values()];
  return {
    ...base,
    status: "possible_risk",
    findings,
    relevantLaws,
    missingEvidence: [...new Set(findings.flatMap((finding) => finding.missingEvidence))],
  };
}
