import assert from "node:assert/strict";
import { test } from "node:test";
import { buildComparisonData } from "@/lib/pilot/comparison-service";
import type { Finding, LegalRequirement, Organization, ScanResult } from "@/types";

const organization: Organization = {
  id: "pilot-ministry",
  name: "Туршилтын яам",
  website: "https://example.gov.mn/",
  transparencyUrl: "https://example.gov.mn/transparency",
  institutionType: "ministry",
  isPilot: true,
  createdAt: "2026-01-01",
};

const requirement: LegalRequirement = {
  id: "verified-budget",
  lawTitle: "Нийтийн мэдээллийн ил тод байдлын тухай хууль",
  articleReference: "8.4.2",
  category: "Төсвийн гүйцэтгэл",
  applicableInstitutionTypes: ["ministry"],
  applicabilityStatus: "verified",
  verifiedArticleReference: true,
  keywords: ["төсвийн гүйцэтгэл"],
  sourceUrl: "https://legalinfo.mn/mn/detail?lawId=verified",
};

const scan: ScanResult = {
  id: "scan-1",
  organizationId: organization.id,
  startedAt: "2026-11-28T10:00:00.000Z",
  completedAt: "2026-11-28T10:01:00.000Z",
  status: "completed",
  findingsCount: 1,
  pagesScanned: 2,
  evidenceCount: 0,
  scope: "Хязгаарлагдмал туршилтын хамрах хүрээ",
  attemptedUrls: ["https://example.gov.mn/transparency"],
  successfulUrls: ["https://example.gov.mn/transparency", "https://example.gov.mn/about"],
  warnings: [],
  errors: [],
  scopeComplete: true,
  coverage: {
    pagesDiscovered: 2,
    pagesSuccessfullyFetched: 2,
    documentsDiscovered: 0,
    documentsSuccessfullyParsed: 0,
    crawlDepth: 1,
    maxCrawlDepth: 2,
    failedUrls: [],
    limitations: [],
    sufficientForNotFound: true,
  },
};

function finding(status: Finding["status"]): Finding {
  return {
    id: `finding-${status}`,
    scanId: scan.id,
    organizationId: organization.id,
    legalRequirementId: requirement.id,
    status,
    sourceUrls: scan.successfulUrls,
    scanDate: scan.completedAt ?? scan.startedAt,
    explanation: "Сканын үр дүнгийн тайлбар.",
  };
}

function compare(requirementOverride = requirement, findingStatus: Finding["status"] = "not_found", scanOverride = scan) {
  return buildComparisonData({
    organizations: [organization],
    requirements: [requirementOverride],
    scans: [scanOverride],
    findings: [finding(findingStatus)],
    evidence: [],
    availability: [],
    dimensions: [],
    generatedAt: new Date("2026-11-28T12:00:00.000Z"),
  }).institutions[0];
}

test("possible gap requires a verified legal basis and complete crawl coverage", () => {
  assert.equal(compare().findings[0].status, "POSSIBLE_GAP");
  assert.equal(compare(requirement, "not_found", { ...scan, scopeComplete: false }).findings[0].status, "UNVERIFIED");
  assert.equal(compare({ ...requirement, applicabilityStatus: "requires_review" }).findings[0].status, "UNVERIFIED");
});

test("coverage percentage and status counts are evidence-based and not a corruption score", () => {
  const result = compare();
  assert.equal(result.coveragePercentage, 100);
  assert.equal(result.requirementsChecked, 1);
  assert.equal(result.counts.POSSIBLE_GAP, 1);
  assert.equal(result.counts.UNVERIFIED, 0);
});

test("a legacy freshness flag does not become an outdated legal conclusion without verified deadlines", () => {
  const result = compare(requirement, "outdated");
  assert.equal(result.findings[0].status, "UNVERIFIED");
  assert.match(result.findings[0].explanation, /хугацаа баталгаажаагүй/u);
});

test("a pilot organization without a scan remains unverified", () => {
  const result = buildComparisonData({
    organizations: [organization],
    requirements: [requirement],
    scans: [],
    findings: [],
    evidence: [],
    availability: [],
    dimensions: [],
  }).institutions[0];
  assert.equal(result.findings[0].status, "UNVERIFIED");
  assert.equal(result.coveragePercentage, 0);
});
