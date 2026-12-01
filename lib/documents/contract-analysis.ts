import { randomUUID } from "node:crypto";
import type {
  ContractAnalysisEvidence,
  ContractDateConfirmation,
  ContractContentRisk,
  ContractLegalContentObservation,
  ContractLegalAnalysisInput,
  ContractLegalAnalysisReport,
  ContractLegalFinding,
  DocumentFact,
  LegalLibraryDocument,
  LegalProvision,
  UploadedAnalysisDocument,
} from "@/types";
import { parseExplicitDate } from "@/lib/crawler/publication-date";
import { getPageTextForAnalysis } from "@/lib/documents/pdf-page-text";
import {
  findPotentialLegalEvidenceMatches,
  findApplicableLegalEvidenceMatches,
  getApplicableLegalDocuments,
  type LegalEvidenceCandidate,
} from "@/lib/documents/legal-comparison";

const MAX_EVIDENCE_PAIRS = 30;
const MAX_INPUT_CHARACTERS = 60_000;
const MAX_CONTRACT_PASSAGE_CHARACTERS = 3_000;
const MAX_PROVISION_CHARACTERS = 8_000;

export type ContractAnalysisPreparationStatus = "ready" | "not_called";

export interface ContractAnalysisPreparation {
  status: ContractAnalysisPreparationStatus;
  input?: ContractLegalAnalysisInput;
  eventDates: ContractLegalAnalysisInput["event_dates"];
  confirmedSigningDate: ContractDateConfirmation | null;
  legalApplicabilityVerified: boolean;
  notCalledReason?: string;
  missingEvidence: string[];
  limitations: string[];
}

function isOfficialLegalinfoUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "legalinfo.mn" || url.hostname.endsWith(".legalinfo.mn")) &&
      !url.username &&
      !url.password;
  } catch {
    return false;
  }
}

function hasExactPageEvidence(document: UploadedAnalysisDocument, fact: DocumentFact): boolean {
  return Number.isInteger(fact.pageNumber) &&
    fact.pageNumber > 0 &&
    fact.exactText.trim().length > 0 &&
    document.pages.some((page) =>
      page.pageNumber === fact.pageNumber &&
      getPageTextForAnalysis(page).includes(fact.exactText),
    );
}

function hasExactLegalSource(document: LegalLibraryDocument, provision: LegalProvision): boolean {
  if (!provision.articleNumber || !provision.sourceText.trim()) return false;
  if (document.recordOrigin === "provided_text") {
    return document.extractionStatus === "provided_text" && provision.pageNumbers.length === 0;
  }
  if (
    provision.pageNumbers.length === 0 ||
    provision.pageNumbers.some((pageNumber) =>
      !Number.isInteger(pageNumber) ||
      !document.pages.some((page) => page.pageNumber === pageNumber),
    )
  ) return false;
  const extractedSource = document.pages.map((page) => page.text).join("\n");
  return extractedSource.includes(provision.sourceText.trim());
}

function eventDateFacts(document: UploadedAnalysisDocument): ContractLegalAnalysisInput["event_dates"] {
  const eventFacts = document.facts.filter((fact) =>
    fact.type === "signing_date" || fact.type === "effective_date",
  );
  const uniqueDates = new Map<string, ContractLegalAnalysisInput["event_dates"][number]>();
  for (const fact of eventFacts) {
    if (fact.type !== "signing_date" && fact.type !== "effective_date") continue;
    if (!hasExactPageEvidence(document, fact)) continue;
    const date = parseExplicitDate(fact.value);
    if (!date) continue;
    const key = `${fact.type}:${date}`;
    uniqueDates.set(key, {
      fact_type: fact.type,
      date,
      page_number: fact.pageNumber,
      exact_text: fact.exactText,
    });
  }
  return [...uniqueDates.values()];
}

function toContractEvidence(fact: DocumentFact): ContractAnalysisEvidence {
  return {
    id: fact.id,
    fact_type: fact.type,
    page_number: fact.pageNumber,
    exact_text: fact.exactText.slice(0, MAX_CONTRACT_PASSAGE_CHARACTERS),
  };
}

function toPageEvidence(page: UploadedAnalysisDocument["pages"][number]): ContractAnalysisEvidence | undefined {
  const exactText = getPageTextForAnalysis(page).slice(0, 1_200);
  if (!exactText) return undefined;
  return {
    id: `page-text-${page.pageNumber}`,
    fact_type: "page_text",
    page_number: page.pageNumber,
    exact_text: exactText,
  };
}

function makeInput(
  document: UploadedAnalysisDocument,
  eventDates: ContractLegalAnalysisInput["event_dates"],
  confirmedSigningDate: ContractDateConfirmation | null,
  evidence: ContractAnalysisEvidence[],
  legalProvisions: ContractLegalAnalysisInput["legal_provisions"],
  missingEvidence: string[],
  limitations: string[],
): ContractLegalAnalysisInput {
  return {
    contract: {
      id: document.id,
      title: document.title,
      original_file_name: document.originalFileName,
      category: document.category,
      page_count: document.pageCount,
      extracted_page_count: document.extractedPageCount,
      extraction_status: document.extractionStatus,
    },
    confirmed_signing_date: confirmedSigningDate,
    event_dates: eventDates,
    contract_evidence: evidence,
    legal_provisions: legalProvisions,
    missing_evidence: missingEvidence,
    limitations,
  };
}

export function prepareContractLegalAnalysis(
  document: UploadedAnalysisDocument,
  legalDocuments: LegalLibraryDocument[],
  provisions: LegalProvision[],
  options: { confirmedSigningDate?: string } = {},
): ContractAnalysisPreparation {
  const limitations = [
    "Хуулийн сан бүрэн байх баталгаа байхгүй; үр дүн нь зөвхөн өгөгдсөн, албан эх сурвалжтай зүйлүүдийн хүрээнд.",
    "AI-ийн шинжилгээ нь хуульчийн хяналт, байгууллагын хэрэгжилтийн баримтыг орлохгүй.",
    "PDF-ийн задласан болон OCR текстийг бүхэлд нь эх баримттай тулгаж нягтлах шаардлагатай.",
  ];
  const reviewOcrPages = document.pages.filter((page) => page.ocrStatus === "needs_review").length;
  if (reviewOcrPages > 0) {
    limitations.push(`${reviewOcrPages} хуудасны OCR итгэлцэл бага тул эх PDF-тэй тулган хянах шаардлагатай.`);
  }
  const confirmedDate = options.confirmedSigningDate
    ? parseExplicitDate(options.confirmedSigningDate)
    : undefined;
  if (options.confirmedSigningDate && !confirmedDate) {
    throw new Error("User-confirmed signing date must be a valid calendar date.");
  }
  const confirmedSigningDate: ContractDateConfirmation | null = confirmedDate
    ? { date: confirmedDate, origin: "user_confirmed" }
    : null;
  const hasUsableContractText = document.pages.some((page) =>
    getPageTextForAnalysis(page).length >= 40,
  );
  if (
    document.extractionStatus === "ocr_required" ||
    document.extractionStatus === "unreadable" ||
    !hasUsableContractText
  ) {
    const needsOcr = document.extractionStatus === "ocr_required" ||
      document.pages.some((page) => page.ocrStatus === "failed");
    const notCalledReason = needsOcr
      ? "PDF-ийн хуудсанд давтагдсан толгой текстээс өөр уншигдахуйц гэрээний агуулга алга. OCR шаардлагатай тул Gemini шинжилгээг эхлүүлээгүй."
      : "PDF-ээс уншигдахуйц гэрээний агуулга задлагдаагүй тул Gemini шинжилгээг эхлүүлээгүй.";
    return {
      status: "not_called",
      eventDates: [],
      confirmedSigningDate,
      legalApplicabilityVerified: false,
      notCalledReason,
      missingEvidence: [
        needsOcr
          ? "Гэрээний үндсэн заалтуудыг OCR-оор уншуулж, эх PDF-ийн хуудастай тулгах шаардлагатай."
          : "Уншигдахуйц PDF эх агуулга шаардлагатай.",
      ],
      limitations: [...limitations, "PDF-ийн үндсэн агуулга уншигдаагүй тул Gemini-д шинжилгээний хүсэлт илгээгээгүй."],
    };
  }
  if (document.extractionError && document.extractedPageCount === 0) {
    return {
      status: "not_called",
      eventDates: [],
      confirmedSigningDate,
      legalApplicabilityVerified: false,
      notCalledReason: "PDF файл уншигдахуйц хуудсаар задлагдаагүй тул шинжилгээнд ашиглах эх агуулга байхгүй.",
      missingEvidence: ["PDF хуудсыг задлахад алдаа гарсан; файлын бүтцийг эх хувиас шалгах шаардлагатай."],
      limitations,
    };
  }

  const eventDates = eventDateFacts(document);
  const matchingEventDates = [
    ...eventDates.filter((eventDate) =>
      confirmedSigningDate ? eventDate.fact_type === "effective_date" : true,
    ).map((eventDate) => eventDate.date),
    ...(confirmedSigningDate ? [confirmedSigningDate.date] : []),
  ];
  const missingEvidence: string[] = [];
  if (!eventDates.some((eventDate) => eventDate.fact_type === "signing_date") && !confirmedSigningDate) {
    missingEvidence.push("Гарын үсэг зурсан огноог PDF-ээс ялгаагүй, хэрэглэгчээр баталгаажуулаагүй; эх гэрээнээс нягтлах шаардлагатай.");
  }
  if (matchingEventDates.length === 0) {
    missingEvidence.push("Хуулийн хувилбар сонгох баталгаатай үйл явдлын огноо байхгүй; хууль зүйн хэрэглээ unverified.");
  }
  if (document.extractionStatus !== "parsed") {
    missingEvidence.push("PDF-ийн текст дутуу, OCR шаардлагатай эсвэл уншигдаагүй; зөвхөн задлагдсан хэсэгт шинжилгээ хязгаарлагдана.");
    limitations.push("Gemini-д зөвхөн PDF-ээс бодитоор задлагдсан текст, хуудасны эшлэл өгнө; OCR хийгдээгүй хэсгээс дүгнэлт хийхгүй.");
  }

  const officialDocuments = legalDocuments.filter((legalDocument) =>
    legalDocument.verificationStatus === "verified" &&
    (legalDocument.extractionStatus === "parsed" || legalDocument.recordOrigin === "provided_text") &&
    isOfficialLegalinfoUrl(legalDocument.sourceUrl),
  );
  const validProvisions = provisions.filter((provision) => {
    const parent = officialDocuments.find((item) => item.id === provision.legalDocumentId);
    return parent !== undefined &&
      (provision.verificationStatus ?? parent.verificationStatus) === "verified" &&
      hasExactLegalSource(parent, provision);
  });
  const reviewDocuments = legalDocuments.filter((legalDocument) =>
    legalDocument.verificationStatus === "needs_review" &&
    isOfficialLegalinfoUrl(legalDocument.sourceUrl) &&
    (legalDocument.extractionStatus === "provided_text" || legalDocument.extractionStatus === "parsed"),
  );
  const reviewProvisions = provisions.filter((provision) => {
    const parent = reviewDocuments.find((item) => item.id === provision.legalDocumentId);
    return parent !== undefined &&
      (provision.verificationStatus ?? parent.verificationStatus) === "needs_review" &&
      hasExactLegalSource(parent, provision);
  });
  const validFacts = document.facts.filter((fact) => hasExactPageEvidence(document, fact));

  const verifiedMatches = matchingEventDates.flatMap((eventDate) => {
    const activeDocuments = getApplicableLegalDocuments(officialDocuments, eventDate);
    if (activeDocuments.length === 0) return [];
    const matches = findApplicableLegalEvidenceMatches(
      { ...document, facts: validFacts },
      activeDocuments,
      validProvisions,
      eventDate,
    );
    return matches.filter((match) =>
      Boolean(match.provision.articleNumber) &&
      match.provision.sourceText.length <= MAX_PROVISION_CHARACTERS &&
      match.fact.exactText.length <= MAX_CONTRACT_PASSAGE_CHARACTERS &&
      isOfficialLegalinfoUrl(match.legalDocument.sourceUrl),
    );
  });

  const reviewMatches = findPotentialLegalEvidenceMatches(
    { ...document, facts: validFacts },
    reviewDocuments,
    reviewProvisions,
  ).filter((match) =>
    Boolean(match.provision.articleNumber) &&
    match.provision.sourceText.length <= MAX_PROVISION_CHARACTERS &&
    match.fact.exactText.length <= MAX_CONTRACT_PASSAGE_CHARACTERS &&
    isOfficialLegalinfoUrl(match.legalDocument.sourceUrl),
  ).map((match) => ({ ...match, applicableEventDate: null }));

  type PreparedMatch = LegalEvidenceCandidate & { applicableEventDate: string | null };
  const candidateMatches: PreparedMatch[] = [...verifiedMatches, ...reviewMatches];
  if (matchingEventDates.some((date) =>
    getApplicableLegalDocuments(officialDocuments, date).length === 0,
  )) {
    missingEvidence.push("Үйл явдлын огноонд хэрэглэх хугацаа тогтоогдсон, баталгаатай Legalinfo хувилбар олдоогүй.");
  }
  if (candidateMatches.length === 0) {
    missingEvidence.push("Хуудастай гэрээний эшлэлтэй шууд холбож болох хуулийн заалт олдоогүй; Gemini зөвхөн гэрээний задлагдсан агуулгыг шинжилнэ.");
  }

  const deduplicatedMatches = [...new Map(candidateMatches.map((match) => [
    `${match.applicableEventDate}:${match.legalDocument.id}:${match.provision.id}:${match.fact.id}`,
    match,
  ])).values()];
  const selectedMatches = deduplicatedMatches.slice(0, MAX_EVIDENCE_PAIRS);
  if (selectedMatches.some((match) =>
    (match.provision.verificationStatus ?? match.legalDocument.verificationStatus) === "needs_review",
  )) {
    limitations.push("needs_review эх текстийн албан эх сурвалж, редакц болон хүчинтэй хугацааг баталгаажуулаагүй; эдгээр заалтад тулгуурласан үр дүн unverified байна.");
  }

  function makeSelectedInput(matches: typeof selectedMatches): ContractLegalAnalysisInput {
    const evidence = new Map<string, ContractAnalysisEvidence>();
    const legalProvisions = new Map<string, ContractLegalAnalysisInput["legal_provisions"][number]>();
    for (const match of matches) {
      evidence.set(match.fact.id, toContractEvidence(match.fact));
    }
    for (const fact of validFacts) {
      if (evidence.size >= MAX_EVIDENCE_PAIRS) break;
      if (!evidence.has(fact.id)) evidence.set(fact.id, toContractEvidence(fact));
    }
    for (const page of document.pages) {
      if (evidence.size >= MAX_EVIDENCE_PAIRS) break;
      const pageEvidence = toPageEvidence(page);
      if (pageEvidence && !evidence.has(pageEvidence.id)) evidence.set(pageEvidence.id, pageEvidence);
    }
    for (const match of matches) {
      const sourceUrl = match.legalDocument.sourceUrl;
      const articleNumber = match.provision.articleNumber;
      if (!isOfficialLegalinfoUrl(sourceUrl) || !articleNumber) continue;
      const verificationStatus = match.provision.verificationStatus ?? match.legalDocument.verificationStatus;
      const effectiveFrom = match.provision.effectiveFrom ?? match.legalDocument.effectiveDate;
      const effectiveTo = match.provision.effectiveTo ?? match.legalDocument.replacementDate;
      const legalEffectiveDate = effectiveFrom ? parseExplicitDate(effectiveFrom) ?? null : null;
      const legalKey = `${match.applicableEventDate ?? "unverified"}:${match.provision.id}`;
      legalProvisions.set(legalKey, {
        id: match.provision.id,
        legal_document_id: match.legalDocument.id,
        law_name: match.provision.lawName ?? match.legalDocument.title,
        article_number: articleNumber,
        exact_legal_text: match.provision.sourceText,
        legal_source_url: sourceUrl,
        record_origin: match.legalDocument.recordOrigin ?? "uploaded_pdf",
        verification_status: verificationStatus,
        effective_from: effectiveFrom,
        effective_to: effectiveTo,
        version: match.provision.version ?? match.legalDocument.version ?? null,
        notes: match.provision.notes ?? match.legalDocument.notes ?? match.legalDocument.verificationNote,
        legal_effective_date: legalEffectiveDate,
        legal_pdf_page: match.provision.pageNumbers[0] ?? null,
        applicable_event_date: match.applicableEventDate,
      });
    }
    return makeInput(
      document,
      eventDates,
      confirmedSigningDate,
      [...evidence.values()].slice(0, MAX_EVIDENCE_PAIRS),
      [...legalProvisions.values()],
      missingEvidence,
      limitations,
    );
  }

  let input = makeSelectedInput(selectedMatches);
  while (JSON.stringify(input).length > MAX_INPUT_CHARACTERS && selectedMatches.length > 0) {
    selectedMatches.pop();
    input = makeSelectedInput(selectedMatches);
  }
  if (JSON.stringify(input).length > MAX_INPUT_CHARACTERS) {
    const boundedFacts = validFacts.slice(0, 5);
    input = makeInput(
      document,
      eventDates,
      confirmedSigningDate,
      boundedFacts.map(toContractEvidence),
      [],
      [...missingEvidence, "Гэрээний эх эшлэлүүд Gemini-ийн аюулгүй оролтын хязгаарт багтаагүй тул нэмэлт эшлэлүүдийг хассан."],
      limitations,
    );
  }
  if (deduplicatedMatches.length > selectedMatches.length) {
    limitations.push("Gemini-ийн оролтын хэмжээг хязгаарлахын тулд зөвхөн хамгийн өндөр хамааралтай эхүүдийг сонгосон.");
  }
  const legalApplicabilityVerified = matchingEventDates.length > 0 &&
    input.legal_provisions.length > 0 &&
    matchingEventDates.every((date) =>
      input.legal_provisions.some((provision) =>
        provision.verification_status === "verified" &&
        provision.applicable_event_date === date,
      ),
    );
  return {
    status: "ready",
    input,
    eventDates,
    confirmedSigningDate,
    legalApplicabilityVerified,
    missingEvidence,
    limitations,
  };
}

export function buildPreflightContractAnalysisReport(
  document: UploadedAnalysisDocument,
  preparation: ContractAnalysisPreparation,
  createdAt = new Date(),
  notCalledReason = preparation.notCalledReason ?? "Gemini хүсэлтэд шаардлагатай техникийн precondition хангагдаагүй.",
): ContractLegalAnalysisReport {
  return {
    id: randomUUID(),
    uploadedDocumentId: document.id,
    createdAt: createdAt.toISOString(),
    provider: "not_called",
    document_title: document.title,
    original_file_name: document.originalFileName,
    document_category: document.category,
    page_count: document.pageCount,
    status: "not_called",
    extracted_facts: document.facts,
    event_dates: preparation.eventDates,
    confirmed_signing_date: preparation.confirmedSigningDate,
    ai_called: false,
    not_called_reason: notCalledReason,
    content_observations: [],
    content_risks: [],
    findings: [],
    missing_evidence: preparation.missingEvidence,
    limitations: preparation.limitations,
    verification_steps: [
      "Эх PDF-ийн эшлэл, хуудасны дугаарыг тулгах.",
      "Үйл явдлын огноонд хүчинтэй Legalinfo хувилбарыг хуульчаар баталгаажуулах.",
      "Гэрээний хавсралт, зөвшөөрөл болон хэрэгжилтийн баримтыг нягтлах.",
      "Эцсийн дүгнэлтийг мэргэшсэн хуульчаар хянуулах.",
    ],
    human_review_required: true,
  };
}

export function buildContractAnalysisReport(
  document: UploadedAnalysisDocument,
  preparation: ContractAnalysisPreparation,
  findings: ContractLegalFinding[],
  response: {
    missing_evidence: string[];
    limitations: string[];
    verification_steps: string[];
    contentObservations: ContractLegalContentObservation[];
    contentRisks: ContractContentRisk[];
  },
  providerName: string,
  createdAt = new Date(),
): ContractLegalAnalysisReport {
  return {
    id: randomUUID(),
    uploadedDocumentId: document.id,
    createdAt: createdAt.toISOString(),
    provider: providerName,
    document_title: document.title,
    original_file_name: document.originalFileName,
    document_category: document.category,
    page_count: document.pageCount,
    status: preparation.legalApplicabilityVerified &&
      document.extractionStatus === "parsed" &&
      !findings.some((finding) => finding.finding_status === "unverified")
      ? "completed"
      : "unverified",
    ai_called: true,
    not_called_reason: null,
    extracted_facts: document.facts,
    event_dates: preparation.eventDates,
    confirmed_signing_date: preparation.confirmedSigningDate,
    content_observations: response.contentObservations,
    content_risks: response.contentRisks,
    findings,
    missing_evidence: [...new Set([...preparation.missingEvidence, ...response.missing_evidence])],
    limitations: [...new Set([...preparation.limitations, ...response.limitations])],
    verification_steps: [...new Set([
      "Эх PDF-ийн эшлэл, хуудасны дугаарыг тулгах.",
      "Үйл явдлын огноонд хүчинтэй Legalinfo хувилбарыг хуульчаар баталгаажуулах.",
      ...response.verification_steps,
      "Эцсийн дүгнэлтийг мэргэшсэн хуульчаар хянуулах.",
    ])],
    human_review_required: true,
  };
}
