import type {
  ComplianceIssue,
  ComplianceIssueClassification,
  ComplianceIssueSeverity,
  ComplianceIssueType,
  ConfidenceLevel,
  Organization,
} from "@/types";
import type { ScannedLinkCheck, ScannedPage, WebsiteScan } from "@/lib/crawler/website-scanner";

const MIN_SUBSTANTIVE_TEXT_LENGTH = 100;
const GENERIC_PAGE_MAX_LENGTH = 220;
const PLACEHOLDER_PATTERN =
  /түр\s+хүлээнэ\s+үү|удахгүй|боловсруулж\s+байна|шинэчлэгдэж\s+байна|мэдээлэл\s+оруулж\s+байна|coming\s+soon|under\s+construction|lorem\s+ipsum/i;
const GENERIC_PAGE_TITLE =
  /^(нүүр|нүүр хуудас|тавтай морил|байгууллагын тухай|бидний тухай|холбоо барих|home|welcome|about us|contact us)$/i;
const GENERIC_LINK_LABEL =
  /^(энд|энд дарна уу|дэлгэрэнгүй|татах|татаж авах|файл|мэдээлэл|холбоос|download|click here|here|more|link|pdf)$/i;

interface IssueInput {
  type: ComplianceIssueType;
  classification: ComplianceIssueClassification;
  severity: ComplianceIssueSeverity;
  confidence: ConfidenceLevel;
  sourceUrl: string;
  scannedAt: string;
  detectionRule: string;
  explanation: string;
  snippet?: string;
  documentUrl?: string;
  httpStatus?: number;
  finalUrl?: string;
  contentType?: string;
  redirects?: string[];
  publishedAt?: string;
  extractedTextLength?: number;
  pageCount?: number;
  extractionError?: string;
}

function normalizeText(text: string): string {
  return text.toLocaleLowerCase("mn").replace(/\s+/g, " ").trim();
}

function issue(
  input: IssueInput,
  scanId: string,
  organization: Organization,
): ComplianceIssue {
  return {
    id: crypto.randomUUID(),
    scanId,
    organizationId: organization.id,
    organizationName: organization.name,
    type: input.type,
    classification: input.classification,
    severity: input.severity,
    confidence: input.confidence,
    sourceUrl: input.sourceUrl,
    documentUrl: input.documentUrl,
    scannedAt: input.scannedAt,
    httpStatus: input.httpStatus,
    finalUrl: input.finalUrl,
    contentType: input.contentType,
    redirects: input.redirects ?? [],
    publishedAt: input.publishedAt,
    extractedTextLength: input.extractedTextLength,
    pageCount: input.pageCount,
    extractionError: input.extractionError,
    snippet: input.snippet?.slice(0, 500) ?? "",
    detectionRule: input.detectionRule,
    explanation: input.explanation,
  };
}

function pageIssues(
  page: ScannedPage,
  scanId: string,
  organization: Organization,
  freshnessDays: number,
  now: Date,
): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  const text = page.textContent.trim();
  const searchableText = `${page.title} ${text}`.trim();

  if (!text) {
    issues.push(issue({
      type: "empty_page",
      classification: "confirmed_technical_issue",
      severity: "high",
      confidence: "high",
      sourceUrl: page.url,
      scannedAt: page.fetchedAt,
      httpStatus: page.httpStatus,
      snippet: page.title,
      detectionRule: "page.empty-body.v1",
      explanation: "HTTP амжилттай боловч HTML хуудасны харагдах текст хоосон байна. Энэ нь тухайн хуудсын техникийн ажиглалт бөгөөд хууль зөрчсөн гэсэн дүгнэлт биш.",
    }, scanId, organization));
  } else if (text.length < MIN_SUBSTANTIVE_TEXT_LENGTH) {
    issues.push(issue({
      type: "short_content",
      classification: "manual_review",
      severity: "low",
      confidence: "medium",
      sourceUrl: page.url,
      scannedAt: page.fetchedAt,
      httpStatus: page.httpStatus,
      publishedAt: page.publishedAt,
      snippet: text,
      detectionRule: "page.short-content.v1",
      explanation: `Хуудасны текст ${text.length} тэмдэгттэй бөгөөд ${MIN_SUBSTANTIVE_TEXT_LENGTH} тэмдэгтийн шалгах босгоос богино байна. Агуулгын хангалттай эсэхийг хүн нягтална.`,
    }, scanId, organization));
  }

  if (PLACEHOLDER_PATTERN.test(searchableText)) {
    issues.push(issue({
      type: "placeholder_content",
      classification: "potential_transparency_gap",
      severity: "medium",
      confidence: "high",
      sourceUrl: page.url,
      scannedAt: page.fetchedAt,
      httpStatus: page.httpStatus,
      snippet: searchableText,
      detectionRule: "page.placeholder-text.v1",
      explanation: "Хуудасны гарчиг эсвэл текстэд түр орлуулах/боловсруулж буйг илтгэх хэллэг илэрсэн. Мэдээлэл байхгүй эсвэл хууль зөрчсөн гэж автоматаар дүгнэхгүй.",
    }, scanId, organization));
  }

  if (
    text.length > 0 &&
    text.length <= GENERIC_PAGE_MAX_LENGTH &&
    GENERIC_PAGE_TITLE.test(page.title.trim()) &&
    !PLACEHOLDER_PATTERN.test(searchableText)
  ) {
    issues.push(issue({
      type: "generic_page",
      classification: "manual_review",
      severity: "low",
      confidence: "low",
      sourceUrl: page.url,
      scannedAt: page.fetchedAt,
      httpStatus: page.httpStatus,
      snippet: searchableText,
      detectionRule: "page.generic-title-short-body.v1",
      explanation: "Ерөнхий хуудасны гарчигтай, богино тексттэй тул тусгай мэдээлэл агуулж байгаа эсэхийг гар аргаар нягтлах шаардлагатай.",
    }, scanId, organization));
  }

  if (!page.title) {
    issues.push(issue({
      type: "missing_title",
      classification: "manual_review",
      severity: "low",
      confidence: "high",
      sourceUrl: page.url,
      scannedAt: page.fetchedAt,
      httpStatus: page.httpStatus,
      snippet: text,
      detectionRule: "page.missing-title.v1",
      explanation: "HTML хуудасны title элемент хоосон байна. Баримтын зориулалт, агуулгыг хүн баталгаажуулна.",
    }, scanId, organization));
  }

  if (page.publishedAt && isOutdated(page.publishedAt, freshnessDays, now)) {
    issues.push(issue({
      type: "outdated_document",
      classification: "potential_transparency_gap",
      severity: "medium",
      confidence: "high",
      sourceUrl: page.url,
      scannedAt: page.fetchedAt,
      httpStatus: page.httpStatus,
      publishedAt: page.publishedAt,
      snippet: text,
      detectionRule: "publication.explicit-date-freshness.v1",
      explanation: `Хуудаст ил тод тэмдэглэсэн ${page.publishedAt} огноо тохируулсан ${freshnessDays} хоногийн босгоос хуучин байна. Огноо нь нийтлэлийн шинэчлэгдсэн эсэхийг дангаараа батлахгүй тул боломжит эрсдэл гэж тэмдэглэв.`,
    }, scanId, organization));
  }

  return issues;
}

function isOutdated(publishedAt: string, freshnessDays: number, now: Date): boolean {
  const publishedTime = new Date(publishedAt).getTime();
  return Number.isFinite(publishedTime) &&
    now.getTime() >= publishedTime &&
    now.getTime() - publishedTime > freshnessDays * 24 * 60 * 60 * 1000;
}

function claimedFormat(label: string): string | undefined {
  const claimed = normalizeText(label).match(/(?:^|[^a-z0-9])(pdf|xlsx?|csv)(?=$|[^a-z0-9])/i)?.[1]?.toLowerCase();
  return claimed === "xls" ? "xlsx" : claimed;
}

function detectedFormat(contentType: string): string | undefined {
  if (/application\/(?:x-)?pdf/.test(contentType)) return "pdf";
  if (/spreadsheet|ms-excel/.test(contentType)) return "xlsx";
  if (/text\/csv|application\/csv/.test(contentType)) return "csv";
  if (/text\/html|application\/xhtml\+xml/.test(contentType)) return "html";
  return undefined;
}

function linkIssues(
  check: ScannedLinkCheck,
  scanId: string,
  organization: Organization,
  freshnessDays: number,
  now: Date,
): ComplianceIssue[] {
  const issues: ComplianceIssue[] = [];
  const isPdf = /\.pdf(?:$|[?#])/i.test(check.url);
  const common = {
    sourceUrl: check.sourceUrl,
    documentUrl: check.isDocument ? check.url : undefined,
    scannedAt: check.checkedAt,
    httpStatus: check.httpStatus,
    finalUrl: check.finalUrl,
    contentType: check.contentType,
    redirects: check.redirects,
  };

  if (!normalizeText(check.label) || GENERIC_LINK_LABEL.test(normalizeText(check.label))) {
    issues.push(issue({
      type: "generic_link_label",
      classification: "manual_review",
      severity: "low",
      confidence: "medium",
      ...common,
      snippet: check.label || "Харагдах нэргүй холбоос",
      detectionRule: "link.generic-label.v1",
      explanation: "Холбоосын харагдах нэр хоосон эсвэл ерөнхий тул холбоосын бодит зорилго, түүнд хүрэх мэдээллийг хүн нягтална.",
    }, scanId, organization));
  }

  const claimed = claimedFormat(check.label);
  const detected = detectedFormat(check.contentType ?? "");
  if (
    check.httpStatus !== undefined &&
    check.httpStatus >= 200 &&
    check.httpStatus < 300 &&
    claimed &&
    detected &&
    claimed !== detected
  ) {
    issues.push(issue({
      type: "misleading_link_label",
      classification: "manual_review",
      severity: "low",
      confidence: "medium",
      ...common,
      snippet: check.label,
      detectionRule: "link.label-content-type-mismatch.v1",
      explanation: `Холбоосын нэр ${claimed.toUpperCase()} төрлийг амлаж байгаа боловч сервер ${check.contentType} буцаалаа. Redirect болон content negotiation-оос шалтгаалж болох тул зорилгыг хүн нягтална.`,
    }, scanId, organization));
  }

  if (check.redirectLoop) {
    issues.push(issue({
      type: "redirect_loop",
      classification: "confirmed_technical_issue",
      severity: "high",
      confidence: "high",
      ...common,
      snippet: check.error,
      detectionRule: "link.redirect-loop.v1",
      explanation: "HTTP redirect-ийн давталт илэрч холбоос эцсийн эх сурвалжид хүрсэнгүй.",
    }, scanId, organization));
  } else if (check.httpStatus === 404 || check.httpStatus === 410) {
    issues.push(issue({
      type: "broken_link",
      classification: "confirmed_technical_issue",
      severity: "high",
      confidence: "high",
      ...common,
      snippet: check.error,
      detectionRule: "link.http-not-found.v1",
      explanation: `Холбоос HTTP ${check.httpStatus} буцаалаа. Энэ нь холбоосын техникийн алдаа; мэдээлэл өөр эх сурвалжид байхгүй гэсэн нотолгоо биш.`,
    }, scanId, organization));
  } else if (check.httpStatus === 401 || check.httpStatus === 403 || check.blockedByRobots) {
    issues.push(issue({
      type: "inaccessible_resource",
      classification: "unverified",
      severity: "medium",
      confidence: "high",
      ...common,
      snippet: check.error,
      detectionRule: check.blockedByRobots ? "link.robots-restricted.v1" : "link.access-restricted.v1",
      explanation: check.blockedByRobots
        ? "robots.txt-ийн хязгаарлалтаар URL-г шалгаагүй. Энэ нь мэдээлэл байхгүй гэсэн үг биш."
        : `HTTP ${check.httpStatus} хандалтыг хязгаарласан байна. Энэ нь мэдээлэл байхгүй гэсэн нотолгоо биш; нэвтрэлт болон хандалтын хязгаарлалтыг тойроогүй.`,
    }, scanId, organization));
  } else if (
    check.error ||
    check.httpStatus === undefined ||
    (check.httpStatus >= 300 && check.httpStatus < 400) ||
    check.httpStatus < 200 ||
    check.httpStatus >= 400
  ) {
    issues.push(issue({
      type: "inaccessible_resource",
      classification: "unverified",
      severity: "medium",
      confidence: "medium",
      ...common,
      snippet: check.error,
      detectionRule: "link.fetch-unverified.v1",
      explanation: check.error
        ? `Холбоосыг шалгах үед алдаа гарсан: ${check.error}. Мэдээлэл байхгүй гэж дүгнээгүй.`
        : "Холбоосын эцсийн HTTP төлөвийг баталгаажуулж чадсангүй. Мэдээлэл байхгүй гэж дүгнээгүй.",
    }, scanId, organization));
  }

  if (!isPdf) return issues;
  if (check.pdfError || check.pdfAnalysis?.extractionError) {
    issues.push(issue({
      type: "pdf_extraction_failed",
      classification: "unverified",
      severity: "low",
      confidence: "low",
      ...common,
      snippet: check.pdfError ?? check.pdfAnalysis?.extractionError,
      extractedTextLength: check.pdfAnalysis?.textLength ?? 0,
      pageCount: check.pdfAnalysis?.pageCount,
      extractionError: check.pdfError ?? check.pdfAnalysis?.extractionError,
      detectionRule: "pdf.extraction-error.v1",
      explanation: `PDF текстийг задлах боломжгүй байв: ${check.pdfError ?? check.pdfAnalysis?.extractionError}. Хоосон эсвэл зурагт PDF гэж үзээгүй.`,
    }, scanId, organization));
    return issues;
  }

  const pdf = check.pdfAnalysis;
  if (!pdf) return issues;
  if (pdf.truncated) {
    issues.push(issue({
      type: "pdf_extraction_incomplete",
      classification: "unverified",
      severity: "low",
      confidence: "low",
      ...common,
      snippet: pdf.textSnippet,
      publishedAt: pdf.publishedAt,
      extractedTextLength: pdf.textLength,
      pageCount: pdf.pageCount,
      detectionRule: "pdf.page-limit.v1",
      explanation: `PDF ${pdf.pageCount} хуудастай тул эхний ${pdf.scannedPages} хуудсыг л шалгасан. Бүх баримтын текстийн хүртээмжийг баталгаажуулаагүй.`,
    }, scanId, organization));
  }
  if (!pdf.title) {
    issues.push(issue({
      type: "missing_title",
      classification: "manual_review",
      severity: "low",
      confidence: "medium",
      ...common,
      snippet: pdf.textSnippet,
      publishedAt: pdf.publishedAt,
      extractedTextLength: pdf.textLength,
      pageCount: pdf.pageCount,
      detectionRule: "pdf.missing-metadata-title.v1",
      explanation: "PDF metadata-д гарчиг байхгүй байна. Энэ нь баримтын агуулга хоосон гэсэн үг биш; зориулалтыг хүн нягтална.",
    }, scanId, organization));
  }
  if (!pdf.truncated && !pdf.hasExtractableText) {
    issues.push(issue({
      type: pdf.likelyScanned ? "pdf_likely_scanned" : "pdf_no_extractable_text",
      classification: "manual_review",
      severity: "medium",
      confidence: pdf.likelyScanned ? "medium" : "low",
      ...common,
      snippet: pdf.textSnippet,
      publishedAt: pdf.publishedAt,
      extractedTextLength: pdf.textLength,
      pageCount: pdf.pageCount,
      detectionRule: pdf.likelyScanned ? "pdf.image-only-no-text.v1" : "pdf.no-extractable-text.v1",
      explanation: pdf.likelyScanned
        ? "PDF-ээс текст ялгараагүй бөгөөд зураг оруулах үйлдэл илэрсэн. OCR хийгдээгүй тул скан зурагтай байх магадлалтай; хүн нягтална."
        : "PDF-ээс текст ялгараагүй. Бичиг баримт хоосон эсэхийг энэ шалгалт тогтоохгүй; зураг, кодчилол болон агуулгыг хүн нягтална.",
    }, scanId, organization));
  }
  if (pdf.publishedAt && isOutdated(pdf.publishedAt, freshnessDays, now)) {
    issues.push(issue({
      type: "outdated_document",
      classification: "potential_transparency_gap",
      severity: "medium",
      confidence: "high",
      ...common,
      snippet: pdf.textSnippet,
      publishedAt: pdf.publishedAt,
      extractedTextLength: pdf.textLength,
      pageCount: pdf.pageCount,
      detectionRule: "publication.explicit-date-freshness.v1",
      explanation: `PDF metadata эсвэл текстэд ил тод тэмдэглэсэн ${pdf.publishedAt} огноо ${freshnessDays} хоногийн босгоос хуучин байна. Энэ ажиглалт нь баримтын одоогийн нийцлийг тогтоохгүй.`,
    }, scanId, organization));
  }
  return issues;
}

export function detectComplianceIssues(
  websiteScan: WebsiteScan,
  organization: Organization,
  scanId: string,
  freshnessDays: number,
  now = new Date(),
): ComplianceIssue[] {
  return [
    ...websiteScan.pages.flatMap((page) => pageIssues(page, scanId, organization, freshnessDays, now)),
    ...websiteScan.linkChecks.flatMap((check) => linkIssues(check, scanId, organization, freshnessDays, now)),
  ];
}
