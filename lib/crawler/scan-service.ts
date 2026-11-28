import scannerConfig from "@/data/scanner-config.json";
import type { ComplianceIssue, CrawlCoverage, Evidence, Finding, LegalRequirement, Organization, ScanResult } from "@/types";
import { matchRequirements, toEvidence } from "@/lib/crawler/requirement-matcher";
import { scanWebsite, type ScannerDependencies, type WebsiteScan } from "@/lib/crawler/website-scanner";
import { detectComplianceIssues } from "@/lib/crawler/compliance-checker";

if (!Number.isSafeInteger(scannerConfig.freshnessDays) || scannerConfig.freshnessDays < 1) {
  throw new Error("data/scanner-config.json freshnessDays нь эерэг бүхэл тоо байх ёстой.");
}
export const DEFAULT_FRESHNESS_DAYS = scannerConfig.freshnessDays;
export const SCAN_SCOPE = "Бүртгэсэн эх сурвалж болон тухайн домэйн доторх холбоотой хуудсууд (дээд тал нь 12 хуудас, гүн 2), илэрсэн баримтын холбоос (8 хүртэл; PDF 3 хүртэл, PDF болон хүснэгт тус бүр 5 MB хүртэл). Нэг скан 60 секунд, HTML хариу 2 MB, PDF текст задлалт 20 хуудас ба 3.5 секундээр, хүснэгтийн задлалт 20 ажлын хуудас, 500 мөр, 10,000 нүд, 8 секундээр хязгаарлагдана. Энэ нь бүтэн сайтын шалгалт биш.";

export interface OrganizationScan {
  scan: ScanResult;
  findings: Finding[];
  evidence: Evidence[];
  complianceIssues: ComplianceIssue[];
  websiteScan: WebsiteScan;
}

export function deriveFindingStatus(
  evidence: Evidence[],
  coverage: CrawlCoverage,
  configured: boolean,
  freshnessDays = DEFAULT_FRESHNESS_DAYS,
  now = new Date(),
): Finding["status"] {
  if (!configured) return "unverified";
  if (evidence.length === 0) return coverage.sufficientForNotFound ? "not_found" : "unverified";

  const freshnessMs = freshnessDays * 24 * 60 * 60 * 1000;
  const allReliablyOutdated = evidence.every((item) => {
    if (!item.publishedAt) return false;
    const published = new Date(item.publishedAt).getTime();
    return Number.isFinite(published) && now.getTime() - published > freshnessMs;
  });
  return allReliablyOutdated ? "outdated" : "published";
}

export async function scanOrganization(
  organization: Organization,
  requirements: LegalRequirement[],
  dependencies: ScannerDependencies = {},
  now = new Date(),
): Promise<OrganizationScan> {
  const startedAt = now.toISOString();
  const websiteScan = await scanWebsite(organization.transparencyUrl, dependencies);
  const capturedAt = new Date().toISOString();
  const matches = matchRequirements(websiteScan.pages, requirements, websiteScan.linkChecks);
  const resultId = crypto.randomUUID();
  const evidence = matches.map((match) => toEvidence(match, resultId, organization.id, capturedAt));
  const complianceIssues = detectComplianceIssues(websiteScan, organization, resultId, DEFAULT_FRESHNESS_DAYS, now);
  const findings = requirements.map((requirement): Finding => {
    const requirementEvidence = evidence.filter((item) => item.requirementId === requirement.id);
    const configured = requirement.keywords.some((keyword) => keyword.trim().length > 0);
    const status = deriveFindingStatus(requirementEvidence, websiteScan.coverage, configured, DEFAULT_FRESHNESS_DAYS, now);
    const sourceUrls = Array.from(new Set([
      ...requirementEvidence.map((item) => item.url),
      ...(requirementEvidence.length === 0 ? websiteScan.attemptedUrls : []),
    ]));
    const explanation = status === "published"
      ? `Түлхүүр үгийн хамааралтай агуулга олдсон. Энэ нь хуулийн шаардлагад нийцсэн эсэхийг дангаараа батлахгүй.`
      : status === "outdated"
        ? `Олдсон мэдээллийн нийтэлсэн огноо тохируулсан ${DEFAULT_FRESHNESS_DAYS} хоногийн хугацаанаас хуучин байна. Одоогийн нийцлийг энэ ажиглалтаар тогтоохгүй.`
        : status === "not_found"
          ? `Амжилттай шалгасан URL-уудын хамрах хүрээнд түлхүүр үгийн хамааралтай мэдээлэл илрээгүй. Энэ нь зөрчил эсвэл авлигын нотолгоо биш.`
          : `Төлөв баталгаажаагүй: мэдээлэл олдоогүй гэж дүгнэхэд crawl хамрах хүрээ хүрэлцээгүй. ${websiteScan.coverage.limitations[0] ?? websiteScan.errors[0] ?? websiteScan.warnings[0] ?? "Нэмэлт хуудас болон баримтыг шалгах шаардлагатай."}`;
    return {
      id: crypto.randomUUID(),
      scanId: resultId,
      organizationId: organization.id,
      legalRequirementId: requirement.id,
      status,
      evidence: requirementEvidence[0],
      sourceUrls,
      scanDate: capturedAt,
      explanation,
    };
  });

  const completedAt = new Date().toISOString();
  const scan: ScanResult = {
    id: resultId,
    organizationId: organization.id,
    startedAt,
    completedAt,
    status: websiteScan.successfulUrls.length > 0 ? "completed" : "failed",
    findingsCount: findings.length,
    pagesScanned: websiteScan.pages.length,
    evidenceCount: evidence.length,
    scope: SCAN_SCOPE,
    attemptedUrls: websiteScan.attemptedUrls,
    successfulUrls: websiteScan.successfulUrls,
    warnings: websiteScan.warnings,
    errors: websiteScan.errors,
    scopeComplete: websiteScan.scopeComplete,
    coverage: websiteScan.coverage,
    linkChecks: websiteScan.linkChecks,
  };
  return { scan, findings, evidence, complianceIssues, websiteScan };
}
