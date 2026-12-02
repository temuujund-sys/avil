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

export type LegalVerificationStatus = "verified" | "requires_review" | "needs_review" | "unverified";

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

export type TransparencyAuditStatus = "FOUND" | "NOT_FOUND" | "UNABLE_TO_VERIFY";

export interface TransparencyAuditSnapshot {
  status: TransparencyAuditStatus;
  requirementName: string;
  lawTitle: string;
  articleReference: string;
  legalSourceUrl: string;
  legalSourceText?: string;
  legalSourceVerified: boolean;
  legalSourceVerificationNote?: string;
  reason?: string;
}

export interface TransparencyAuditRequirement {
  id: string;
  name: string;
  lawTitle: string;
  articleReference: string;
  legalSourceUrl: string;
  legalSourceText?: string;
  legalSourceVerified: boolean;
  legalSourceVerificationNote?: string;
}

export interface TransparencyAuditItem extends TransparencyAuditSnapshot {
  requirementId: string;
  evidence: Evidence[];
}

export interface TransparencyAuditCounts {
  FOUND: number;
  NOT_FOUND: number;
  UNABLE_TO_VERIFY: number;
}

export interface TransparencyAuditReport {
  scan: ScanResult;
  counts: TransparencyAuditCounts;
  items: TransparencyAuditItem[];
}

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
  transparencyAudit?: TransparencyAuditSnapshot;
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

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  ocrText?: string;
  ocrStatus?: "pending" | "processing" | "success" | "needs_review" | "failed" | "skipped";
  ocrConfidence?: number;
  ocrError?: string;
}

export type LegalDocumentExtractionStatus = "parsed" | "provided_text" | "ocr_required" | "unreadable" | "incomplete";

export interface LegalLibraryDocument {
  id: string;
  title: string;
  documentType: string;
  recordOrigin?: "uploaded_pdf" | "provided_text";
  version?: string | null;
  notes?: string;
  effectiveDate: string | null;
  replacementDate: string | null;
  sourceUrl: string | null;
  verificationStatus: LegalVerificationStatus;
  verificationNote: string;
  originalFileName: string;
  storedFileName: string;
  fileSizeBytes: number;
  uploadedAt: string;
  pageCount: number;
  extractedPageCount: number;
  extractionStatus: LegalDocumentExtractionStatus;
  extractionError?: string;
  pages: ExtractedPdfPage[];
}

export type LegalProvisionKind = "chapter" | "article" | "section" | "clause" | "unclassified";

export interface LegalProvision {
  id: string;
  legalDocumentId: string;
  lawName?: string;
  sourceUrl?: string | null;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  version?: string | null;
  verificationStatus?: LegalVerificationStatus;
  notes?: string;
  provisionType: LegalProvisionKind;
  chapterTitle?: string;
  articleNumber?: string;
  sectionNumber?: string;
  clauseNumber?: string;
  heading?: string;
  pageNumbers: number[];
  sourceText: string;
}

export type UploadedDocumentCategory =
  | "contract"
  | "audit_report"
  | "procurement"
  | "financial"
  | "amendment"
  | "appendix"
  | "other";

export type DocumentFactType =
  | "party"
  | "contract_number"
  | "registration_number"
  | "signing_date"
  | "effective_date"
  | "expiry_date"
  | "contract_duration"
  | "relevant_date"
  | "amount"
  | "obligation"
  | "payment_condition"
  | "delivery_schedule"
  | "penalty"
  | "liability"
  | "termination"
  | "extension"
  | "approval"
  | "supporting_document"
  | "amendment";

export interface DocumentFact {
  id: string;
  type: DocumentFactType;
  value: string;
  pageNumber: number;
  exactText: string;
  confidence: ConfidenceLevel;
}

export interface UploadedAnalysisDocument {
  id: string;
  title: string;
  category: UploadedDocumentCategory;
  originalFileName: string;
  storedFileName: string;
  fileSizeBytes: number;
  uploadedAt: string;
  pageCount: number;
  extractedPageCount: number;
  extractionStatus: LegalDocumentExtractionStatus;
  extractionError?: string;
  pages: ExtractedPdfPage[];
  facts: DocumentFact[];
}

export interface UploadedDocumentPageSummary {
  pageNumber: number;
  textLength: number;
  ocrText?: string;
  ocrStatus: NonNullable<ExtractedPdfPage["ocrStatus"]>;
  ocrConfidence?: number;
  ocrError?: string;
}

export type UploadedAnalysisDocumentSummary = Omit<UploadedAnalysisDocument, "pages"> & {
  textPreview: string;
  ocrPages: UploadedDocumentPageSummary[];
};

export type LegalComparisonStatus =
  | "potential_violation"
  | "possible_risk"
  | "insufficient_evidence"
  | "no_issue_detected"
  | "unverified";

export interface LegalProvisionCitation {
  legalDocumentId: string;
  title: string;
  documentType: string;
  sourceUrl: string | null;
  effectiveDate: string | null;
  provisionId: string;
  provisionType: LegalProvisionKind;
  articleNumber?: string;
  sectionNumber?: string;
  clauseNumber?: string;
  pageNumbers: number[];
  exactText: string;
}

export interface DocumentPassageCitation {
  uploadedDocumentId: string;
  originalFileName: string;
  factId: string;
  pageNumber: number;
  exactText: string;
}

export interface LegalComparisonFinding {
  id: string;
  status: LegalComparisonStatus;
  legalProvision: LegalProvisionCitation;
  documentPassage: DocumentPassageCitation;
  explanation: string;
  missingEvidence: string[];
  confidence: ConfidenceLevel;
  humanLegalReviewRequired: true;
}

export interface LegalComparisonReport {
  id: string;
  uploadedDocumentId: string;
  createdAt: string;
  status: LegalComparisonStatus;
  documentOverview: {
    title: string;
    category: UploadedDocumentCategory;
    originalFileName: string;
    pageCount: number;
    extractionStatus: LegalDocumentExtractionStatus;
  };
  extractedFacts: DocumentFact[];
  findings: LegalComparisonFinding[];
  relevantLaws: LegalProvisionCitation[];
  missingEvidence: string[];
  verificationSteps: string[];
  confidence: ConfidenceLevel;
  limitations: string[];
  humanLegalReviewRequired: true;
}

export type ContractLegalFindingStatus =
  | "possible_risk"
  | "potential_legal_violation"
  | "insufficient_evidence"
  | "unverified"
  | "no_issue_identified";

export type ContractAnalysisReportStatus = "completed" | "unverified" | "not_called";

export type ContractRiskLevel = "low" | "medium" | "high";

export interface ContractDateConfirmation {
  date: string;
  origin: "user_confirmed";
}

export interface ContractAnalysisEvidence {
  id: string;
  fact_type: DocumentFactType | "page_text";
  page_number: number;
  exact_text: string;
  source?: "extracted" | "ocr";
}

export interface ContractAnalysisLegalProvision {
  id: string;
  legal_document_id: string;
  law_name: string;
  article_number: string;
  exact_legal_text: string;
  legal_source_url: string;
  record_origin: "uploaded_pdf" | "provided_text";
  verification_status: LegalVerificationStatus;
  effective_from: string | null;
  effective_to: string | null;
  version: string | null;
  notes: string;
  legal_effective_date: string | null;
  legal_pdf_page: number | null;
  applicable_event_date: string | null;
}

export interface ContractLegalAnalysisInput {
  contract: {
    id: string;
    title: string;
    original_file_name: string;
    category: UploadedDocumentCategory;
    page_count: number;
    extracted_page_count: number;
    extraction_status: LegalDocumentExtractionStatus;
  };
  confirmed_signing_date: ContractDateConfirmation | null;
  event_dates: Array<{
    fact_type: "signing_date" | "effective_date";
    date: string;
    page_number: number;
    exact_text: string;
    source: "extracted" | "ocr";
    verified_for_legal_applicability: boolean;
  }>;
  contract_evidence: ContractAnalysisEvidence[];
  legal_provisions: ContractAnalysisLegalProvision[];
  missing_evidence: string[];
  limitations: string[];
}

export interface ContractLegalFindingDraft {
  finding_title: string;
  risk_level: ContractRiskLevel;
  finding_status: ContractLegalFindingStatus;
  explanation: string;
  contract_evidence_id: string;
  legal_provision_id: string;
  legal_comparison_explanation: string;
  required_additional_evidence: string[];
  confidence: ConfidenceLevel;
}

export interface ContractLegalAnalysisModelResponse {
  findings: ContractLegalFindingDraft[];
  content_observations?: ContractLegalContentObservationDraft[];
  content_risks?: ContractContentRiskDraft[];
  missing_evidence: string[];
  limitations: string[];
  verification_steps: string[];
}

export interface ContractLegalContentObservationDraft {
  title: string;
  observation: string;
  contract_evidence_id: string;
  confidence: ConfidenceLevel;
}

export interface ContractLegalContentObservation extends ContractLegalContentObservationDraft {
  contract_quote: string;
  contract_page: number;
}

export type ContractContentRiskCategory =
  | "duration_delivery_mismatch"
  | "payment_ambiguity"
  | "price_change_unclear"
  | "extension_or_approval_unclear"
  | "termination_unclear"
  | "liability_or_penalty_unclear"
  | "acceptance_delivery_unclear"
  | "unbalanced_obligations"
  | "amendment_inconsistency"
  | "supporting_documents_missing"
  | "conflicting_clauses"
  | "conflict_of_interest_indicators"
  | "unusual_financial_arrangement"
  | "integrity_risk_indicators"
  | "other";

export interface ContractContentRiskDraft {
  finding_title: string;
  risk_category: ContractContentRiskCategory;
  risk_level: ContractRiskLevel;
  explanation: string;
  contract_evidence_ids: string[];
  required_additional_evidence: string[];
  confidence: ConfidenceLevel;
}

export interface ContractContentRisk extends ContractContentRiskDraft {
  finding_status: "possible_risk";
  contract_evidence: Array<{
    id: string;
    clause_number: string | null;
    exact_text: string;
    page_number: number;
  }>;
}

export interface ContractLegalFinding extends ContractLegalFindingDraft {
  contract_quote: string;
  contract_page: number;
  legal_document_id: string;
  law_name: string;
  article_number: string;
  exact_legal_text: string;
  legal_source_url: string;
  legal_record_origin: "uploaded_pdf" | "provided_text";
  legal_verification_status: LegalVerificationStatus;
  legal_effective_from: string | null;
  legal_effective_to: string | null;
  legal_version: string | null;
  legal_notes: string;
  legal_effective_date: string | null;
  legal_page: number | null;
  applicable_event_date: string | null;
  human_review_required: true;
}

export interface ContractLegalAnalysisReport {
  id: string;
  uploadedDocumentId: string;
  createdAt: string;
  provider: string;
  document_title: string;
  original_file_name: string;
  document_category: UploadedDocumentCategory;
  page_count: number;
  status: ContractAnalysisReportStatus | ContractLegalFindingStatus;
  ai_called?: boolean;
  not_called_reason?: string | null;
  confirmed_signing_date?: ContractDateConfirmation | null;
  extracted_facts: DocumentFact[];
  event_dates: ContractLegalAnalysisInput["event_dates"];
  content_observations?: ContractLegalContentObservation[];
  content_risks?: ContractContentRisk[];
  findings: ContractLegalFinding[];
  missing_evidence: string[];
  limitations: string[];
  verification_steps: string[];
  human_review_required: true;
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
