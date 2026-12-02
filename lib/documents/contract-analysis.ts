import { randomUUID } from "node:crypto";
import { MAX_CONTRACT_ANALYSIS_INPUT_BYTES } from "@/lib/ai/contract-analysis-limits";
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
import {
  containsOnlyRepeatedShortPageText,
  getAvailablePageTexts,
  getPageTextForAnalysis,
  hasExactPageText,
  MIN_NATIVE_PAGE_TEXT_CHARACTERS,
} from "@/lib/documents/pdf-page-text";
import {
  findApplicableLegalEvidenceMatches,
  getApplicableLegalDocuments,
  type LegalEvidenceCandidate,
} from "@/lib/documents/legal-comparison";

const MAX_PAGE_EVIDENCE_CHARACTERS = 1_500;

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
      hasExactPageText(page, fact.exactText),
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

function hasApplicableVerifiedVersion(
  match: LegalEvidenceCandidate,
  eventDateValue: string,
): boolean {
  const effectiveFrom = parseExplicitDate(
    match.provision.effectiveFrom?.trim() || match.legalDocument.effectiveDate || "",
  );
  const effectiveToValue =
    match.provision.effectiveTo?.trim() || match.legalDocument.replacementDate || null;
  const effectiveTo = effectiveToValue ? parseExplicitDate(effectiveToValue) : undefined;
  const eventDate = parseExplicitDate(eventDateValue);
  return (match.provision.verificationStatus ?? match.legalDocument.verificationStatus) === "verified" &&
    Boolean(effectiveFrom && eventDate) &&
    (!effectiveToValue || Boolean(effectiveTo)) &&
    Boolean(effectiveFrom && eventDate &&
      Date.parse(effectiveFrom) <= Date.parse(eventDate) &&
      (!effectiveTo || Date.parse(eventDate) < Date.parse(effectiveTo)));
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
    const sourcePage = document.pages.find((page) =>
      page.pageNumber === fact.pageNumber && page.text.includes(fact.exactText),
    );
    const source = sourcePage ? "extracted" : "ocr";
    const current = uniqueDates.get(key);
    if (current?.source === "extracted" && source === "ocr") continue;
    uniqueDates.set(key, {
      fact_type: fact.type,
      date,
      page_number: fact.pageNumber,
      exact_text: fact.exactText,
      source,
      verified_for_legal_applicability: source === "extracted",
    });
  }
  return [...uniqueDates.values()];
}

function toContractEvidence(
  document: UploadedAnalysisDocument,
  fact: DocumentFact,
): ContractAnalysisEvidence {
  const page = document.pages.find((item) => item.pageNumber === fact.pageNumber);
  const source = page?.text.includes(fact.exactText)
    ? "extracted"
    : page?.ocrText?.includes(fact.exactText)
      ? "ocr"
      : undefined;
  return {
    id: fact.id,
    fact_type: fact.type,
    page_number: fact.pageNumber,
    exact_text: fact.exactText,
    ...(source ? { source } : {}),
  };
}

function splitPageText(text: string): string[] {
  const chunks: string[] = [];
  let offset = 0;
  while (offset < text.length) {
    let end = Math.min(offset + MAX_PAGE_EVIDENCE_CHARACTERS, text.length);
    if (end < text.length) {
      const lineBreak = text.lastIndexOf("\n", end - 1);
      const wordBreak = text.lastIndexOf(" ", end - 1);
      const boundary = Math.max(lineBreak, wordBreak);
      if (boundary > offset + MAX_PAGE_EVIDENCE_CHARACTERS * 0.6) end = boundary + 1;
    }
    chunks.push(text.slice(offset, end));
    offset = end;
  }
  return chunks;
}

function toPageEvidence(page: UploadedAnalysisDocument["pages"][number]): ContractAnalysisEvidence[] {
  return getAvailablePageTexts(page).flatMap(({ source, text }) =>
    splitPageText(text).map((exactText, index) => ({
      id: `page-${page.pageNumber}-${source}-${index + 1}`,
      fact_type: "page_text" as const,
      page_number: page.pageNumber,
      exact_text: exactText,
      source,
    })),
  );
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
  const failedOcrPages = document.pages.filter((page) => page.ocrStatus === "failed").length;
  if (failedOcrPages > 0) {
    limitations.push(`${failedOcrPages} хуудасны OCR амжилтгүй; тэдгээрээс танигдаагүй текстийг шинжлэх боломжгүй.`);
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
  const repeatedNativeText = containsOnlyRepeatedShortPageText(document.pages);
  const incompleteOcrPages = document.pages.filter((page) =>
    (page.text.trim().length < MIN_NATIVE_PAGE_TEXT_CHARACTERS || repeatedNativeText) &&
    (
      page.ocrStatus === "pending" ||
      page.ocrStatus === "processing" ||
      page.ocrStatus === "failed"
    ),
  );
  if (incompleteOcrPages.length > 0) {
    const pageNumbers = incompleteOcrPages.map((page) => page.pageNumber).join(", ");
    const notCalledReason = `OCR шаардлагатай ${incompleteOcrPages.length} хуудсанд танигдсан эх бүрэн байхгүй (хуудас: ${pageNumbers}). OCR дуусаж, үр дүн хадгалагдсаны дараа Gemini шинжилгээг ажиллуулна.`;
    return {
      status: "not_called",
      eventDates: [],
      confirmedSigningDate,
      legalApplicabilityVerified: false,
      notCalledReason,
      missingEvidence: ["OCR дутуу хуудсуудын текстийг эх PDF-тэй тулган хадгалах шаардлагатай."],
      limitations: [...limitations, notCalledReason],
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
  const rawPageTextCharacters = document.pages.reduce((total, page) =>
    total + page.text.length + (page.ocrText?.length ?? 0), 0);
  const rawPageTextBytes = rawPageTextCharacters > MAX_CONTRACT_ANALYSIS_INPUT_BYTES
    ? MAX_CONTRACT_ANALYSIS_INPUT_BYTES + 1
    : document.pages.reduce((total, page) =>
      total +
      new TextEncoder().encode(page.text).byteLength +
      new TextEncoder().encode(page.ocrText ?? "").byteLength,
    0);
  if (rawPageTextBytes > MAX_CONTRACT_ANALYSIS_INPUT_BYTES) {
    const notCalledReason = `Гэрээний бүрэн эх Gemini-ийн ${MAX_CONTRACT_ANALYSIS_INPUT_BYTES.toLocaleString("en-US")} байтын аюулгүй оролтын хязгаараас хэтэрсэн тул хүсэлт илгээгээгүй. Эх текстийг тайраагүй, хэсэг хасаж шинжлээгүй.`;
    return {
      status: "not_called",
      eventDates,
      confirmedSigningDate,
      legalApplicabilityVerified: false,
      notCalledReason,
      missingEvidence: ["Бүрэн PDF эх аюулгүй хүсэлтийн хэмжээнээс хэтэрсэн; тайланг бүх эх багтаах боломжтой орчинд шинжлүүлэх шаардлагатай."],
      limitations: [...limitations, notCalledReason],
    };
  }
  const verifiedSourceEventDates = eventDates.filter((eventDate) =>
    eventDate.verified_for_legal_applicability,
  );
  const matchingEventDates = [
    ...verifiedSourceEventDates.filter((eventDate) =>
      confirmedSigningDate ? eventDate.fact_type === "effective_date" : true,
    ).map((eventDate) => eventDate.date),
    ...(confirmedSigningDate ? [confirmedSigningDate.date] : []),
  ];
  const missingEvidence: string[] = [];
  if (!verifiedSourceEventDates.some((eventDate) => eventDate.fact_type === "signing_date") && !confirmedSigningDate) {
    missingEvidence.push("Гарын үсэг зурсан огноог PDF-ээс ялгаагүй, хэрэглэгчээр баталгаажуулаагүй; эх гэрээнээс нягтлах шаардлагатай.");
  }
  if (matchingEventDates.length === 0) {
    missingEvidence.push("Хуулийн хувилбар сонгох баталгаатай үйл явдлын огноо байхгүй; хууль зүйн хэрэглээ unverified.");
  }
  if (
    eventDates.some((eventDate) => !eventDate.verified_for_legal_applicability) &&
    !confirmedSigningDate &&
    verifiedSourceEventDates.length === 0
  ) {
    limitations.push("OCR-оор таньсан огноо эх PDF-ээр баталгаажаагүй тул хуулийн редакц сонгоход ашиглаагүй; огноог хэрэглэгчээр баталгаажуулна уу.");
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
      hasApplicableVerifiedVersion(match, eventDate) &&
      isOfficialLegalinfoUrl(match.legalDocument.sourceUrl),
    );
  });

  type PreparedMatch = LegalEvidenceCandidate & { applicableEventDate: string | null };
  const candidateMatches: PreparedMatch[] = verifiedMatches;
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

  function makeSelectedInput(matches: PreparedMatch[]): ContractLegalAnalysisInput {
    const evidence = new Map<string, ContractAnalysisEvidence>();
    const legalProvisions = new Map<string, ContractLegalAnalysisInput["legal_provisions"][number]>();
    for (const match of matches) {
      evidence.set(match.fact.id, toContractEvidence(document, match.fact));
    }
    for (const fact of validFacts) {
      if (!evidence.has(fact.id)) evidence.set(fact.id, toContractEvidence(document, fact));
    }
    for (const page of document.pages) {
      for (const pageEvidence of toPageEvidence(page)) {
        if (!evidence.has(pageEvidence.id)) evidence.set(pageEvidence.id, pageEvidence);
      }
    }
    for (const match of matches) {
      const sourceUrl = match.legalDocument.sourceUrl;
      const articleNumber = match.provision.articleNumber;
      if (!isOfficialLegalinfoUrl(sourceUrl) || !articleNumber) continue;
      const verificationStatus = match.provision.verificationStatus ?? match.legalDocument.verificationStatus;
      const effectiveFrom = match.provision.effectiveFrom?.trim() || match.legalDocument.effectiveDate || null;
      const effectiveTo =
        match.provision.effectiveTo?.trim() || match.legalDocument.replacementDate || null;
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
      [...evidence.values()],
      [...legalProvisions.values()],
      missingEvidence,
      limitations,
    );
  }

  const input = makeSelectedInput(deduplicatedMatches);
  const inputBytes = new TextEncoder().encode(JSON.stringify(input)).byteLength;
  if (inputBytes > MAX_CONTRACT_ANALYSIS_INPUT_BYTES) {
    const notCalledReason = `Гэрээний бүрэн эх Gemini-ийн ${MAX_CONTRACT_ANALYSIS_INPUT_BYTES.toLocaleString("en-US")} байтын аюулгүй оролтын хязгаараас хэтэрсэн тул хүсэлт илгээгээгүй. Эх текстийг тайраагүй, хэсэг хасаж шинжлээгүй.`;
    return {
      status: "not_called",
      eventDates,
      confirmedSigningDate,
      legalApplicabilityVerified: false,
      notCalledReason,
      missingEvidence: [...missingEvidence, "Бүрэн PDF эх аюулгүй хүсэлтийн хэмжээнээс хэтэрсэн; тайланг бүх эх багтаах боломжтой орчинд шинжлүүлэх шаардлагатай."],
      limitations: [...limitations, notCalledReason],
    };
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
