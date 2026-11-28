import type {
  AiAnalysisInput,
  AiEvidenceReference,
  ComplianceIssue,
  Evidence,
  Finding,
  LegalRequirement,
  Organization,
  ScanResult,
} from "@/types";

const MAX_EVIDENCE_ITEMS = 60;
const MAX_SNIPPET_LENGTH = 900;
const MAX_VERIFIED_LEGAL_TEXT_LENGTH = 5000;

function boundedText(value: string, limit: number): string {
  return value.slice(0, limit);
}

export function buildAiAnalysisInput(
  organization: Organization,
  scan: ScanResult,
  findings: Finding[],
  evidence: Evidence[],
  complianceIssues: ComplianceIssue[],
  legalRequirements: LegalRequirement[],
): AiAnalysisInput {
  const relevantRequirements = new Set(findings.map((item) => item.legalRequirementId));
  const requirements = legalRequirements
    .filter((item) => relevantRequirements.size === 0 || relevantRequirements.has(item.id))
    .map((item) => ({
      id: item.id,
      lawTitle: item.lawTitle,
      articleReference: item.articleReference,
      category: item.category,
      sourceUrl: item.sourceUrl,
      ...(item.verifiedLegalText
        ? { verifiedLegalText: boundedText(item.verifiedLegalText, MAX_VERIFIED_LEGAL_TEXT_LENGTH) }
        : {}),
    }));

  const evidenceReferences: AiEvidenceReference[] = [
    ...evidence.map((item) => ({
      id: item.id,
      sourceUrl: item.url,
      documentUrl: item.documentUrl,
      title: item.pageTitle,
      snippet: boundedText(item.snippet, MAX_SNIPPET_LENGTH),
      httpStatus: item.httpStatus,
      publishedAt: item.publishedAt,
      observation: item.matchReasons.join("; "),
    })),
    ...complianceIssues.map((item) => ({
      id: item.id,
      sourceUrl: item.sourceUrl,
      documentUrl: item.documentUrl,
      title: item.type,
      snippet: boundedText(item.snippet, MAX_SNIPPET_LENGTH),
      httpStatus: item.httpStatus,
      publishedAt: item.publishedAt,
      detectionRule: item.detectionRule,
      observation: `${item.classification}; ${item.detectionRule}; ${item.explanation}`,
    })),
  ].slice(0, MAX_EVIDENCE_ITEMS);

  return {
    organization: {
      id: organization.id,
      name: organization.name,
      website: organization.website,
      transparencyUrl: organization.transparencyUrl,
    },
    scan: {
      id: scan.id,
      status: scan.status,
      startedAt: scan.startedAt,
      completedAt: scan.completedAt,
      scope: scan.scope,
      warnings: scan.warnings,
      errors: scan.errors,
    },
    requirements,
    findings: findings.map((item) => ({
      id: item.id,
      legalRequirementId: item.legalRequirementId,
      status: item.status,
      sourceUrls: item.sourceUrls,
      explanation: item.explanation,
    })),
    complianceIssues: complianceIssues.map((item) => ({
      id: item.id,
      type: item.type,
      classification: item.classification,
      severity: item.severity,
      confidence: item.confidence,
      sourceUrl: item.sourceUrl,
      documentUrl: item.documentUrl,
      scannedAt: item.scannedAt,
      httpStatus: item.httpStatus,
      publishedAt: item.publishedAt,
      snippet: boundedText(item.snippet, MAX_SNIPPET_LENGTH),
      detectionRule: item.detectionRule,
      explanation: item.explanation,
    })),
    evidence: evidenceReferences,
  };
}
