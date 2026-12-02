import type {
  Evidence,
  Finding,
  LegalLibraryDocument,
  LegalProvision,
  LegalRequirement,
  Organization,
  ScanResult,
  TransparencyAuditCounts,
  TransparencyAuditItem,
  TransparencyAuditRequirement,
  TransparencyAuditReport,
  TransparencyAuditSnapshot,
} from "@/types";
import type { LegalLibraryData } from "@/lib/crawler/storage";
import type { OrganizationScan } from "@/lib/crawler/scan-service";

export interface ResolvedTransparencyLegalSource {
  text?: string;
  verified: boolean;
  verificationNote?: string;
}

export function getApplicableTransparencyRequirements(
  organization: Organization,
  requirements: LegalRequirement[],
): LegalRequirement[] {
  const institutionType = organization.institutionType;
  if (!institutionType) return [];
  return requirements.filter((requirement) =>
    requirement.applicableInstitutionTypes?.includes(institutionType) === true &&
    requirement.applicabilityStatus === "verified" &&
    requirement.verifiedArticleReference === true &&
    requirement.requiresLegalReview !== true,
  );
}

function normalizedName(value: string): string {
  return value.toLocaleLowerCase("mn").replace(/\s+/g, " ").trim();
}

function normalizedSourceUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    url.searchParams.delete("type");
    url.searchParams.sort();
    return url.href;
  } catch {
    return undefined;
  }
}

function referencedArticleNumbers(reference: string): { numbers: Set<string>; complete: boolean } {
  const numbers = new Set<string>();
  let complete = true;
  for (const part of reference.split(/[;,]/).map((value) => value.trim()).filter(Boolean)) {
    const range = part.match(/^(\d+(?:\.\d+)*)\s*[–—-]\s*(\d+(?:\.\d+)*)$/);
    if (!range) {
      const article = part.match(/^\d+(?:\.\d+)*$/);
      if (article) numbers.add(article[0]);
      else complete = false;
      continue;
    }

    const start = range[1].split(".");
    const end = range[2].split(".");
    const samePrefix = start.length === end.length &&
      start.slice(0, -1).every((segment, index) => segment === end[index]);
    const first = Number(start[start.length - 1]);
    const last = Number(end[end.length - 1]);
    if (!samePrefix || !Number.isInteger(first) || !Number.isInteger(last) || last < first || last - first > 100) {
      numbers.add(range[1]);
      numbers.add(range[2]);
      complete = false;
      continue;
    }
    for (let index = first; index <= last; index += 1) {
      numbers.add(`${start.slice(0, -1).join(".")}${start.length > 1 ? "." : ""}${index}`);
    }
  }
  return { numbers, complete };
}

function isCurrentVerifiedProvision(
  provision: LegalProvision,
  document: LegalLibraryDocument | undefined,
  asOf: Date,
): boolean {
  if (
    provision.verificationStatus !== "verified" ||
    document?.verificationStatus !== "verified" ||
    !provision.effectiveFrom ||
    !document.effectiveDate
  ) return false;

  const effectiveFrom = new Date(provision.effectiveFrom).getTime();
  const documentEffectiveDate = new Date(document.effectiveDate).getTime();
  const effectiveTo = provision.effectiveTo ? new Date(provision.effectiveTo).getTime() : Number.POSITIVE_INFINITY;
  const replacementDate = document.replacementDate ? new Date(document.replacementDate).getTime() : Number.POSITIVE_INFINITY;
  const now = asOf.getTime();
  return Number.isFinite(effectiveFrom) &&
    Number.isFinite(documentEffectiveDate) &&
    effectiveFrom <= now &&
    documentEffectiveDate <= now &&
    effectiveTo > now &&
    replacementDate > now;
}

export function resolveTransparencyLegalSource(
  requirement: LegalRequirement,
  library: LegalLibraryData,
  asOf = new Date(),
): ResolvedTransparencyLegalSource {
  const expectedSourceUrl = normalizedSourceUrl(requirement.sourceUrl);
  const articleReferences = referencedArticleNumbers(requirement.articleReference);
  const articleNumbers = articleReferences.numbers;
  const matchingProvisions = library.provisions.filter((provision) =>
    normalizedName(provision.lawName ?? "") === normalizedName(requirement.lawTitle) &&
    articleNumbers.has(provision.articleNumber ?? "") &&
    Boolean(provision.sourceText.trim()) &&
    normalizedSourceUrl(provision.sourceUrl ?? "") === expectedSourceUrl,
  );
  const matchingArticles = new Set(matchingProvisions.map((provision) => provision.articleNumber));
  const documentsById = new Map(library.documents.map((document) => [document.id, document]));
  const allArticlesFound = articleReferences.complete &&
    articleNumbers.size > 0 &&
    Array.from(articleNumbers).every((article) => matchingArticles.has(article));
  const text = matchingProvisions.length > 0
    ? matchingProvisions
      .map((provision) => `${provision.articleNumber}: ${provision.sourceText}`)
      .join("\n\n")
    : requirement.verifiedLegalText?.trim() || undefined;
  const provisionsVerified = allArticlesFound && matchingProvisions.every((provision) =>
    isCurrentVerifiedProvision(provision, documentsById.get(provision.legalDocumentId), asOf),
  );
  const requirementTextVerified = Boolean(
    requirement.verifiedLegalText?.trim() &&
    requirement.verifiedArticleReference === true &&
    requirement.applicabilityStatus === "verified" &&
    requirement.requiresLegalReview !== true &&
    requirement.sourceUrl.trim() &&
    requirement.effectiveDate &&
    requirement.lastVerifiedAt &&
    Number.isFinite(new Date(requirement.effectiveDate).getTime()) &&
    new Date(requirement.effectiveDate).getTime() <= asOf.getTime() &&
    Number.isFinite(new Date(requirement.lastVerifiedAt).getTime()),
  );
  const verified = provisionsVerified || (!matchingProvisions.length && requirementTextVerified);
  const verificationNote = verified
    ? undefined
    : matchingProvisions.find((provision) => provision.notes)?.notes ??
      library.documents.find((document) => matchingProvisions.some((item) => item.legalDocumentId === document.id))?.verificationNote ??
      "Эрх зүйн эх сурвалж эсвэл мөрдөх хувилбарыг баталгаажуулж чадсангүй.";
  return { text, verified, verificationNote };
}

export function describeTransparencyRequirement(
  requirement: LegalRequirement,
  library: LegalLibraryData,
  asOf = new Date(),
): TransparencyAuditRequirement {
  const source = resolveTransparencyLegalSource(requirement, library, asOf);
  return {
    id: requirement.id,
    name: requirement.category,
    lawTitle: requirement.lawTitle,
    articleReference: requirement.articleReference,
    legalSourceUrl: requirement.sourceUrl,
    ...(source.text ? { legalSourceText: source.text } : {}),
    legalSourceVerified: source.verified,
    ...(source.verificationNote ? { legalSourceVerificationNote: source.verificationNote } : {}),
  };
}

function usableEvidenceForRequirement(
  evidence: Evidence[],
  scanId: string,
  organizationId: string,
  requirementId: string,
): Evidence[] {
  return evidence.filter((item) =>
    item.scanId === scanId &&
    item.organizationId === organizationId &&
    item.requirementId === requirementId &&
    item.httpStatus >= 200 &&
    item.httpStatus < 300 &&
    Boolean(item.snippet.trim()) &&
    (!item.documentUrl || item.extractionStatus === "parsed"),
  );
}

function scanCanSupportNotFound(result: OrganizationScan): boolean {
  const coverage = result.websiteScan.coverage;
  return result.scan.status === "completed" &&
    result.websiteScan.scopeComplete &&
    coverage.sufficientForNotFound &&
    coverage.failedUrls.length === 0 &&
    coverage.limitations.length === 0;
}

function unableReason(result: OrganizationScan, source: ResolvedTransparencyLegalSource): string {
  if (!source.verified) {
    return source.verificationNote ?? "Эрх зүйн эх сурвалж эсвэл мөрдөх хувилбарыг баталгаажуулаагүй.";
  }
  return result.websiteScan.coverage.limitations[0] ??
    result.websiteScan.errors[0] ??
    result.websiteScan.warnings[0] ??
    "Шаардлагатай мэдээлэл олдсон эсэхийг тогтооход crawl-ийн хамрах хүрээ хангалтгүй.";
}

export function addTransparencyAuditSnapshots(
  organization: Organization,
  requirements: LegalRequirement[],
  legalLibrary: LegalLibraryData,
  result: OrganizationScan,
  asOf = new Date(),
): Finding[] {
  const requirementsById = new Map(requirements.map((requirement) => [requirement.id, requirement]));
  return result.findings.map((finding) => {
    const requirement = requirementsById.get(finding.legalRequirementId);
    if (!requirement) return finding;
    const source = resolveTransparencyLegalSource(requirement, legalLibrary, asOf);
    const evidence = usableEvidenceForRequirement(
      result.evidence,
      result.scan.id,
      organization.id,
      requirement.id,
    );
    const status = evidence.length > 0
      ? "FOUND"
      : scanCanSupportNotFound(result) && source.verified
        ? "NOT_FOUND"
        : "UNABLE_TO_VERIFY";
    const snapshot: TransparencyAuditSnapshot = {
      status,
      requirementName: requirement.category,
      lawTitle: requirement.lawTitle,
      articleReference: requirement.articleReference,
      legalSourceUrl: requirement.sourceUrl,
      ...(source.text ? { legalSourceText: source.text } : {}),
      legalSourceVerified: source.verified,
      ...(source.verificationNote ? { legalSourceVerificationNote: source.verificationNote } : {}),
      ...(status === "UNABLE_TO_VERIFY" ? { reason: unableReason(result, source) } : {}),
    };
    return { ...finding, transparencyAudit: snapshot };
  });
}

export function buildTransparencyAuditReport(
  scan: ScanResult,
  findings: Finding[],
  evidence: Evidence[],
): TransparencyAuditReport {
  const counts: TransparencyAuditCounts = { FOUND: 0, NOT_FOUND: 0, UNABLE_TO_VERIFY: 0 };
  const auditFindings = findings.filter((finding): finding is Finding & {
    transparencyAudit: NonNullable<Finding["transparencyAudit"]>;
  } =>
    finding.scanId === scan.id &&
    finding.organizationId === scan.organizationId &&
    finding.transparencyAudit !== undefined,
  );
  const items: TransparencyAuditItem[] = auditFindings
    .map((finding) => {
      const snapshot = finding.transparencyAudit;
      counts[snapshot.status] += 1;
      return {
        requirementId: finding.legalRequirementId,
        ...snapshot,
        evidence: evidence.filter((item) =>
          item.scanId === scan.id &&
          item.organizationId === scan.organizationId &&
          item.requirementId === finding.legalRequirementId,
        ),
      };
    });
  return { scan, counts, items };
}
