import type {
  ComparisonData,
  ConfidenceLevel,
  Evidence,
  Finding,
  LegalRequirement,
  Organization,
  OrganizationAvailability,
  PilotFinding,
  PilotFindingStatus,
  ScanResult,
  TransparencyDimension,
} from "@/types";

interface BuildComparisonInput {
  organizations: Organization[];
  requirements: LegalRequirement[];
  scans: ScanResult[];
  findings: Finding[];
  evidence: Evidence[];
  availability: OrganizationAvailability[];
  dimensions: TransparencyDimension[];
  generatedAt?: Date;
}

function emptyCounts(): Record<PilotFindingStatus, number> {
  return {
    FOUND: 0,
    POSSIBLE_GAP: 0,
    OUTDATED: 0,
    INCOMPLETE: 0,
    UNVERIFIED: 0,
    RESTRICTED_OR_EXEMPT: 0,
  };
}

function getLatestScan(scans: ScanResult[], organizationId: string): ScanResult | undefined {
  return scans
    .filter((scan) => scan.organizationId === organizationId)
    .sort((left, right) => (right.completedAt ?? right.startedAt).localeCompare(left.completedAt ?? left.startedAt))[0];
}

function derivePilotFinding(
  organization: Organization,
  requirement: LegalRequirement,
  finding: Finding | undefined,
  scan: ScanResult | undefined,
  evidence: Evidence[],
): PilotFinding {
  const applicableTypes = requirement.applicableInstitutionTypes;
  const requirementIsApplicable = Boolean(
    organization.institutionType &&
    applicableTypes?.includes(organization.institutionType),
  );
  const legalBasisVerified = requirement.verifiedArticleReference === true &&
    requirement.applicabilityStatus === "verified" &&
    requirement.requiresLegalReview !== true &&
    Boolean(requirement.articleReference.trim()) &&
    Boolean(requirement.sourceUrl.trim());
  const relatedEvidence = evidence.filter((item) =>
    item.scanId === scan?.id &&
    item.organizationId === organization.id &&
    item.requirementId === requirement.id,
  );
  const evidenceIds = relatedEvidence.map((item) => item.id);
  const evidenceUrls = Array.from(new Set(relatedEvidence.flatMap((item) =>
    [item.url, item.documentUrl].filter((value): value is string => Boolean(value)),
  )));
  const evidenceExcerpt = relatedEvidence.find((item) => item.snippet.trim())?.snippet;
  let status: PilotFindingStatus = "UNVERIFIED";
  let confidence: ConfidenceLevel = "low";
  let explanation = "Нотолгоо эсвэл шаардлагын хэрэглээ хангалттай баталгаажаагүй.";

  if (!requirementIsApplicable) {
    explanation = "Байгууллагын төрөлд энэ шаардлагыг хамааруулах үндэслэл баталгаажаагүй.";
  } else if (!legalBasisVerified) {
    explanation = "Холбогдох эрх зүйн үндэслэл эсвэл тухайн байгууллагад хэрэглэх эсэхийг нягтлах шаардлагатай.";
  } else if (!scan || scan.status !== "completed") {
    explanation = scan?.status === "failed"
      ? "Скан амжилтгүй тул мэдээлэл олдсон эсэх талаар дүгнэх боломжгүй."
      : "Энэ байгууллагад бодит скан хадгалагдаагүй.";
  } else if (!finding || finding.status === "unverified") {
    explanation = finding?.explanation ?? "Шаардлагын үр дүн баталгаажаагүй.";
  } else if (finding.status === "published" && relatedEvidence.length > 0) {
    status = "FOUND";
    confidence = "medium";
    explanation = "Түлхүүр үгийн хамааралтай эх сурвалж хадгалагдсан. Энэ ажиглалт шаардлагад бүрэн нийцсэнийг батлахгүй.";
  } else if (finding.status === "published") {
    explanation = "Нийтэлсэн гэсэн төлөв байгаа боловч нотолгооны бүртгэл байхгүй тул FOUND гэж ангилаагүй.";
  } else if (finding.status === "outdated") {
    explanation = "Огнооны ажиглалт хадгалагдсан боловч эрх зүйн шинэчлэх хугацаа баталгаажаагүй тул OUTDATED гэж ангилаагүй.";
  } else if (
    finding.status === "not_found" &&
    scan.scopeComplete === true &&
    scan.coverage?.sufficientForNotFound === true
  ) {
    status = "POSSIBLE_GAP";
    confidence = "low";
    explanation = "Баталгаажсан шаардлага болон хангалттай гэж тэмдэглэсэн хязгаарлагдмал скан хамрах хүрээнд түлхүүр үгийн хамааралтай мэдээлэл илрээгүй. Энэ нь зөрчил, авлигын нотолгоо биш бөгөөд бие даасан нягтлал шаардлагатай.";
  } else if (finding.status === "not_found") {
    explanation = "Хамрах хүрээ хангалтгүй тул мэдээлэл олдоогүй гэж ангилаагүй.";
  }

  return {
    organizationId: organization.id,
    requirementId: requirement.id,
    status,
    ...(legalBasisVerified ? { legalReference: `${requirement.lawTitle} ${requirement.articleReference}` } : {}),
    evidenceIds,
    evidenceUrls,
    checkedUrls: scan?.successfulUrls ?? [],
    ...(evidenceExcerpt ? { evidenceExcerpt } : {}),
    ...(scan ? { scanId: scan.id, scanTimestamp: scan.completedAt ?? scan.startedAt } : {}),
    confidence,
    explanation,
    coverageLimitations: scan?.coverage?.limitations ?? (scan ? scan.warnings : ["Сканын мэдээлэл байхгүй."]),
  };
}

export function buildComparisonData(input: BuildComparisonInput): ComparisonData {
  const generatedAt = (input.generatedAt ?? new Date()).toISOString();
  const institutions = input.organizations.map((organization) => {
    const scan = getLatestScan(input.scans, organization.id);
    const relevantRequirements = input.requirements.filter((requirement) =>
      !requirement.applicableInstitutionTypes ||
      !organization.institutionType ||
      requirement.applicableInstitutionTypes.includes(organization.institutionType),
    );
    const scanFindings = input.findings.filter((finding) => finding.scanId === scan?.id);
    const findings = relevantRequirements.map((requirement) => derivePilotFinding(
      organization,
      requirement,
      scanFindings.find((finding) => finding.legalRequirementId === requirement.id),
      scan,
      input.evidence,
    ));
    const counts = emptyCounts();
    for (const finding of findings) counts[finding.status] += 1;
    const requirementsChecked = findings.filter((finding) => finding.status !== "UNVERIFIED").length;
    const availability = input.availability
      .filter((item) => item.organizationId === organization.id)
      .sort((left, right) => right.checkedAt.localeCompare(left.checkedAt))[0];
    return {
      organization,
      ...(availability ? { availability } : {}),
      ...(scan ? { latestScan: scan } : {}),
      requirementsChecked,
      requirementCount: findings.length,
      counts,
      coveragePercentage: findings.length === 0 ? null : Math.round((requirementsChecked / findings.length) * 100),
      findings,
    };
  });

  return { generatedAt, dimensions: input.dimensions, institutions };
}
