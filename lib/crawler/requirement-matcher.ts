import type { Evidence, LegalRequirement, ScannedLinkCheck } from "@/types";
import type { ScannedPage } from "@/lib/crawler/website-scanner";

export interface MatchedEvidence {
  requirementId: string;
  sourceUrl: string;
  pageTitle: string;
  documentUrl?: string;
  documentType?: string;
  extractionStatus?: Evidence["extractionStatus"];
  extractedTextLength?: number;
  snippet: string;
  httpStatus: number;
  publishedAt?: string;
  matchReasons: string[];
}

function normalize(value: string): string {
  return value.toLocaleLowerCase("mn").replace(/\s+/g, " ").trim();
}

function snippetAround(text: string, keyword: string): string {
  const index = normalize(text).indexOf(normalize(keyword));
  if (index < 0) return text.trim().slice(0, 260);
  const start = Math.max(0, index - 100);
  const end = Math.min(text.length, index + keyword.length + 150);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).trim()}${end < text.length ? "…" : ""}`;
}

export function matchRequirements(
  pages: ScannedPage[],
  requirements: LegalRequirement[],
  documentChecks: ScannedLinkCheck[] = [],
): MatchedEvidence[] {
  const matches: MatchedEvidence[] = [];
  const documentChecksByUrl = new Map(
    documentChecks.filter((check) => check.isDocument).map((check) => [decodeURIComponentSafe(check.url), check]),
  );
  for (const requirement of requirements) {
    const keywords = requirement.keywords.map((keyword) => keyword.trim()).filter(Boolean);
    for (const page of pages) {
      const reasons = new Set<string>();
      const matchingKeywords: string[] = [];
      let snippet = "";
      let documentUrl: string | undefined;

      for (const keyword of keywords) {
        const normalizedKeyword = normalize(keyword);
        const titleMatch = normalize(page.title).includes(normalizedKeyword);
        const headingMatch = page.headings.some((heading) => normalize(heading).includes(normalizedKeyword));
        const paragraphMatch = page.paragraphs.some((paragraph) => normalize(paragraph).includes(normalizedKeyword));
        const bodyMatch = normalize(page.textContent).includes(normalizedKeyword);
        const matchingLink = page.links.find((link) =>
          normalize(`${link.text} ${decodeURIComponentSafe(link.url)}`).includes(normalizedKeyword),
        );
        if (titleMatch) reasons.add(`Хуудасны гарчигт “${keyword}” илэрсэн.`);
        if (headingMatch) reasons.add(`Дэд гарчигт “${keyword}” илэрсэн.`);
        if (paragraphMatch || (bodyMatch && !headingMatch)) reasons.add(`Хуудасны текстэд “${keyword}” илэрсэн.`);
        if (matchingLink) {
          reasons.add(`Холбоосын нэр эсвэл файлын нэрд “${keyword}” илэрсэн.`);
          if (matchingLink.isDocument) documentUrl = matchingLink.url;
        }
        if (titleMatch || headingMatch || paragraphMatch || bodyMatch || matchingLink) {
          matchingKeywords.push(keyword);
          if (!snippet) {
            const source = titleMatch ? page.title : paragraphMatch ? page.paragraphs.find((p) => normalize(p).includes(normalizedKeyword)) ?? page.textContent : matchingLink?.text ?? page.textContent;
            snippet = snippetAround(source, keyword);
          }
        }
      }

      if (matchingKeywords.length > 0) {
        matches.push({
          requirementId: requirement.id,
          sourceUrl: page.url,
          pageTitle: page.title,
          documentUrl,
          snippet,
          httpStatus: page.httpStatus,
          extractionStatus: documentUrl ? documentChecksByUrl.get(decodeURIComponentSafe(documentUrl))?.extractionStatus : undefined,
          extractedTextLength: documentUrl ? documentChecksByUrl.get(decodeURIComponentSafe(documentUrl))?.extractedTextLength : undefined,
          publishedAt: page.publishedAt,
          matchReasons: Array.from(reasons),
        });
      }
    }
  }

  for (const document of documentChecks) {
    const pdf = document.pdfAnalysis;
    const extractedText = pdf?.textSnippet ?? document.extractedTextSnippet ?? "";
    if (
      !document.isDocument ||
      document.httpStatus === undefined ||
      document.httpStatus < 200 ||
      document.httpStatus >= 300 ||
      document.error ||
      document.pdfError ||
      document.extractionError ||
      document.extractionStatus !== "parsed" ||
      !extractedText.trim()
    ) continue;

    const filenameAndLabel = normalize(`${document.label} ${decodeURIComponentSafe(document.url)}`);
    const normalizedExtractedText = normalize(extractedText);
    for (const requirement of requirements) {
      const reasons = new Set<string>();
      const matchingKeywords: string[] = [];
      let snippet = "";
      for (const keyword of requirement.keywords.map((item) => item.trim()).filter(Boolean)) {
        const normalizedKeyword = normalize(keyword);
        const titleMatch = normalize(pdf?.title ?? "").includes(normalizedKeyword);
        const textMatch = normalizedExtractedText.includes(normalizedKeyword);
        const filenameMatch = filenameAndLabel.includes(normalizedKeyword);
        if (titleMatch) reasons.add(`Баримтын гарчигт “${keyword}” илэрсэн.`);
        if (textMatch) reasons.add(`Баримтын задласан текстэд “${keyword}” илэрсэн.`);
        if (filenameMatch) reasons.add(`Баримтын холбоосын нэр эсвэл файлын нэрд “${keyword}” илэрсэн.`);
        if (titleMatch || textMatch || filenameMatch) {
          matchingKeywords.push(keyword);
          if (!snippet) snippet = snippetAround(textMatch ? extractedText : pdf?.title ?? document.label, keyword);
        }
      }
      if (matchingKeywords.length > 0) {
        matches.push({
          requirementId: requirement.id,
          sourceUrl: document.sourceUrl,
          pageTitle: pdf?.title ?? document.label,
          documentUrl: document.url,
          documentType: document.documentType ?? document.contentType ?? "application/octet-stream",
          extractionStatus: document.extractionStatus,
          extractedTextLength: document.extractedTextLength,
          snippet,
          httpStatus: document.httpStatus,
          publishedAt: document.publishedAt ?? pdf?.publishedAt,
          matchReasons: Array.from(reasons),
        });
      }
    }
  }
  return matches;
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function toEvidence(
  match: MatchedEvidence,
  scanId: string,
  organizationId: string,
  capturedAt: string,
): Evidence {
  return {
    id: crypto.randomUUID(),
    scanId,
    organizationId,
    requirementId: match.requirementId,
    url: match.sourceUrl,
    pageTitle: match.pageTitle,
    documentUrl: match.documentUrl,
    documentType: match.documentType,
    capturedAt,
    snippet: match.snippet,
    httpStatus: match.httpStatus,
    publishedAt: match.publishedAt,
    extractionStatus: match.extractionStatus,
    extractedTextLength: match.extractedTextLength,
    matchReasons: match.matchReasons,
  };
}
