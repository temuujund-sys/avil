import organizationsSeed from "@/data/organizations.json";
import requirementsSeed from "@/data/legal-requirements.json";
import legalFrameworkSeed from "@/data/legal-framework.json";
import findingsSeed from "@/data/findings.json";
import scansSeed from "@/data/scans.json";
import complianceIssuesSeed from "@/data/compliance-issues.json";
import type {
  ComplianceIssue,
  ComplianceIssueClassification,
  ComplianceIssueSeverity,
  ComplianceIssueType,
  Finding,
  LegalRequirement,
  LegalFrameworkDocument,
  OrganizationAvailabilityStatus,
  Organization,
  PilotFindingStatus,
  ScanResult,
  TransparencyDimension,
} from "@/types";

export const organizations = organizationsSeed as Organization[];
export const pilotOrganizations = organizations.filter((organization) => organization.isPilot);
export const legalRequirements = requirementsSeed as LegalRequirement[];
export const legalFrameworkDocuments = legalFrameworkSeed.documents as LegalFrameworkDocument[];
export const transparencyDimensions = legalFrameworkSeed.dimensions as TransparencyDimension[];
export const findings = findingsSeed as Finding[];
export const scans = scansSeed as ScanResult[];
export const complianceIssues = complianceIssuesSeed as ComplianceIssue[];

export const findingStatusLabels = {
  published: "Нийтэлсэн",
  outdated: "Хугацаа хоцорсон",
  not_found: "Олдоогүй",
  unverified: "Баталгаажаагүй",
} satisfies Record<Finding["status"], string>;

export const pilotFindingStatusLabels = {
  FOUND: "Нотолгоо олдсон",
  POSSIBLE_GAP: "Болзошгүй ил тод байдлын зөрүү",
  OUTDATED: "Хуучирсан",
  INCOMPLETE: "Дутуу",
  UNVERIFIED: "Баталгаажаагүй",
  RESTRICTED_OR_EXEMPT: "Хязгаарлагдмал / чөлөөлөгдсөн",
} satisfies Record<PilotFindingStatus, string>;

export const availabilityStatusLabels = {
  available: "Боломжтой",
  unavailable: "БОЛОМЖГҮЙ",
  restricted: "Хандалт хязгаарлагдсан",
  unverified: "Баталгаажаагүй",
} satisfies Record<OrganizationAvailabilityStatus, string>;

export const complianceIssueTypeLabels = {
  broken_link: "Эвдэрсэн холбоос",
  redirect_loop: "Шилжүүлгийн давталт",
  inaccessible_resource: "Хандах боломжгүй эх сурвалж",
  empty_page: "Хоосон хуудас",
  short_content: "Хэт богино агуулга",
  placeholder_content: "Орлуулах текст",
  generic_page: "Ерөнхий агуулгатай хуудас",
  missing_title: "Гарчиггүй баримт",
  generic_link_label: "Ерөнхий нэртэй холбоос",
  misleading_link_label: "Нэр ба агуулгын зөрүү",
  pdf_no_extractable_text: "PDF-ээс текст ялгараагүй",
  pdf_likely_scanned: "Зурагт PDF байж болзошгүй",
  pdf_extraction_incomplete: "PDF дутуу шалгагдсан",
  pdf_extraction_failed: "PDF задлалт амжилтгүй",
  outdated_document: "Хуучирсан байж болзошгүй",
} satisfies Record<ComplianceIssueType, string>;

export const complianceClassificationLabels = {
  confirmed_technical_issue: "Баталгаажсан техникийн асуудал",
  potential_transparency_gap: "Ил тод байдлын боломжит эрсдэл",
  manual_review: "Гар нягтлалт шаардлагатай",
  unverified: "Баталгаажаагүй",
} satisfies Record<ComplianceIssueClassification, string>;

export const complianceSeverityLabels = {
  low: "Бага",
  medium: "Дунд",
  high: "Өндөр",
} satisfies Record<ComplianceIssueSeverity, string>;
