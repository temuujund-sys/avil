export type InstitutionType = "ministry" | "local_government" | "agency";

export interface Organization {
  id: string;
  name: string;
  website: string;
  transparencyUrl: string;
  category?: string;
  institutionType?: InstitutionType;
  isPilot?: boolean;
  websitePurpose?: string;
  createdAt: string;
}

export type LegalVerificationStatus = "verified" | "requires_review" | "unverified";

export interface LegalFrameworkDocument {
  id: string;
  name: string;
  documentType: string;
  number?: string;
  adoptedAt?: string;
  sourceUrl?: string;
  effectiveDate?: string | null;
  lastVerifiedAt?: string | null;
  verificationStatus: LegalVerificationStatus;
  verificationNote?: string;
}

export type TransparencyDimensionId = "accessibility" | "timeliness" | "completeness" | "source_clarity";

export interface TransparencyDimension {
  id: TransparencyDimensionId;
  name: string;
  description: string;
  legalDocumentId: string;
  verificationStatus: LegalVerificationStatus;
  verificationNote?: string;
}

export interface LegalRequirement {
  id: string;
  lawTitle: string;
  articleReference: string;
  category: string;
  description?: string;
  applicableInstitutionTypes?: InstitutionType[];
  applicabilityStatus?: LegalVerificationStatus;
  applicabilityNote?: string;
  publicationFrequency?: string;
  effectiveDate?: string | null;
  lastVerifiedAt?: string | null;
  requiresLegalReview?: boolean;
  verifiedLegalText?: string;
  verifiedArticleReference?: boolean;
  keywords: string[];
  sourceUrl: string;
}

export type OrganizationAvailabilityStatus = "available" | "unavailable" | "restricted" | "unverified";

export interface OrganizationAvailability {
  organizationId: string;
  status: OrganizationAvailabilityStatus;
  requestedUrl: string;
  checkedAt: string;
  httpStatus?: number;
  finalUrl?: string;
  error?: string;
}

export type DocumentExtractionStatus = "parsed" | "failed" | "manual_review" | "not_supported" | "not_attempted";

export interface Evidence {
  id: string;
  scanId: string;
  organizationId: string;
  requirementId: string;
  url: string;
  pageTitle: string;
  documentUrl?: string;
  documentType?: string;
  capturedAt: string;
  snippet: string;
  httpStatus: number;
  publishedAt?: string;
  extractionStatus?: DocumentExtractionStatus;
  extractedTextLength?: number;
  matchReasons: string[];
}

export type FindingStatus = "published" | "outdated" | "not_found" | "unverified";

export type PilotFindingStatus =
  | "FOUND"
  | "POSSIBLE_GAP"
  | "OUTDATED"
  | "INCOMPLETE"
  | "UNVERIFIED"
  | "RESTRICTED_OR_EXEMPT";

export interface PilotFinding {
  organizationId: string;
  requirementId: string;
  status: PilotFindingStatus;
  legalReference?: string;
  evidenceIds: string[];
  evidenceUrls: string[];
  checkedUrls: string[];
  evidenceExcerpt?: string;
  scanId?: string;
  scanTimestamp?: string;
  confidence: ConfidenceLevel;
  explanation: string;
  coverageLimitations: string[];
}

export interface InstitutionComparison {
  organization: Organization;
  availability?: OrganizationAvailability;
  latestScan?: ScanResult;
  requirementsChecked: number;
  requirementCount: number;
  counts: Record<PilotFindingStatus, number>;
  coveragePercentage: number | null;
  findings: PilotFinding[];
}

export interface ComparisonData {
  generatedAt: string;
  dimensions: TransparencyDimension[];
  institutions: InstitutionComparison[];
}

export interface ComparisonReport {
  generatedAt: string;
  legalFramework: LegalFrameworkDocument[];
  dimensions: TransparencyDimension[];
  institutions: InstitutionComparison[];
  limitations: string[];
}

export interface Finding {
  id: string;
  scanId: string;
  organizationId: string;
  legalRequirementId: string;
  status: FindingStatus;
  evidence?: Evidence;
  sourceUrls: string[];
  scanDate: string;
  explanation: string;
}

export interface ScanResult {
  id: string;
  organizationId: string;
  startedAt: string;
  completedAt?: string;
  status: "queued" | "running" | "completed" | "failed";
  findingsCount: number;
  pagesScanned: number;
  evidenceCount: number;
  scope: string;
  attemptedUrls: string[];
  successfulUrls: string[];
  warnings: string[];
  errors: string[];
  scopeComplete?: boolean;
  coverage?: CrawlCoverage;
  linkChecks?: ScannedLinkCheck[];
}

export interface CrawlCoverage {
  pagesDiscovered: number;
  pagesSuccessfullyFetched: number;
  documentsDiscovered: number;
  documentsSuccessfullyParsed: number;
  crawlDepth: number;
  maxCrawlDepth: number;
  failedUrls: string[];
  limitations: string[];
  sufficientForNotFound: boolean;
}

export interface PdfAccessibilityResult {
  textLength: number;
  textSnippet: string;
  hasExtractableText: boolean;
  hasImages: boolean;
  likelyScanned: boolean;
  pageCount: number;
  scannedPages: number;
  truncated: boolean;
  title?: string;
  publishedAt?: string;
  extractionError?: string;
}

export interface ScannedLinkCheck {
  sourceUrl: string;
  url: string;
  label: string;
  isDocument: boolean;
  checkedAt: string;
  httpStatus?: number;
  finalUrl?: string;
  contentType?: string;
  documentType?: string;
  redirects: string[];
  error?: string;
  blockedByRobots?: boolean;
  redirectLoop?: boolean;
  pdfAnalysis?: PdfAccessibilityResult;
  pdfError?: string;
  extractionStatus?: DocumentExtractionStatus;
  extractedTextLength?: number;
  extractedTextSnippet?: string;
  extractionError?: string;
  publishedAt?: string;
}

export type ComplianceIssueType =
  | "broken_link"
  | "redirect_loop"
  | "inaccessible_resource"
  | "empty_page"
  | "short_content"
  | "placeholder_content"
  | "generic_page"
  | "missing_title"
  | "generic_link_label"
  | "misleading_link_label"
  | "pdf_no_extractable_text"
  | "pdf_likely_scanned"
  | "pdf_extraction_incomplete"
  | "pdf_extraction_failed"
  | "outdated_document";

export type ComplianceIssueClassification =
  | "confirmed_technical_issue"
  | "potential_transparency_gap"
  | "manual_review"
  | "unverified";

export type ComplianceIssueSeverity = "low" | "medium" | "high";
export type ConfidenceLevel = "low" | "medium" | "high";

export interface ComplianceIssue {
  id: string;
  scanId: string;
  organizationId: string;
  organizationName: string;
  type: ComplianceIssueType;
  classification: ComplianceIssueClassification;
  severity: ComplianceIssueSeverity;
  confidence: ConfidenceLevel;
  sourceUrl: string;
  documentUrl?: string;
  scannedAt: string;
  httpStatus?: number;
  finalUrl?: string;
  contentType?: string;
  redirects: string[];
  publishedAt?: string;
  extractedTextLength?: number;
  pageCount?: number;
  extractionError?: string;
  snippet: string;
  detectionRule: string;
  explanation: string;
}

export interface AiEvidenceReference {
  id: string;
  sourceUrl: string;
  documentUrl?: string;
  title?: string;
  snippet: string;
  httpStatus?: number;
  publishedAt?: string;
  detectionRule?: string;
  observation: string;
}

export interface AiAnalysisInput {
  organization: Pick<Organization, "id" | "name" | "website" | "transparencyUrl">;
  scan: Pick<ScanResult, "id" | "status" | "startedAt" | "completedAt" | "scope" | "warnings" | "errors">;
  requirements: Array<Pick<LegalRequirement, "id" | "lawTitle" | "articleReference" | "category" | "sourceUrl"> & {
    verifiedLegalText?: string;
  }>;
  findings: Array<Pick<Finding, "id" | "legalRequirementId" | "status" | "sourceUrls" | "explanation">>;
  complianceIssues: Array<Pick<
    ComplianceIssue,
    "id" | "type" | "classification" | "severity" | "confidence" | "sourceUrl" | "documentUrl" |
    "scannedAt" | "httpStatus" | "publishedAt" | "snippet" | "detectionRule" | "explanation"
  >>;
  evidence: AiEvidenceReference[];
}

export interface AiGroundedStatement {
  text: string;
  evidenceIds: string[];
}

export interface AiAnalysis {
  id: string;
  scanId: string;
  organizationId: string;
  provider: string;
  generatedAt: string;
  summary: AiGroundedStatement;
  observedFacts: AiGroundedStatement[];
  interpretations: AiGroundedStatement[];
  potentialRisks: AiGroundedStatement[];
  verificationNeeded: string[];
  followUpActions: string[];
  legalLimitation: string;
  evidenceSources: Array<{ id: string; url: string; label: string }>;
}

export interface ScanReportFinding {
  finding: Finding;
  requirement?: Pick<LegalRequirement, "lawTitle" | "category" | "sourceUrl"> & {
    articleReference?: string;
    verifiedLegalText?: string;
  };
}

export interface ScanReport {
  generatedAt: string;
  organization: Organization;
  scan: ScanResult;
  findings: ScanReportFinding[];
  evidence: Evidence[];
  complianceIssues: ComplianceIssue[];
  documentChecks: ScannedLinkCheck[];
  summary: string;
  observedFacts: string[];
  recommendations: string[];
  limitations: string[];
  legalBasisVerified: boolean;
  aiAnalysis?: AiAnalysis;
}
