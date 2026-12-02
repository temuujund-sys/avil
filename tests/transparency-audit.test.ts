import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  Evidence,
  Finding,
  LegalLibraryDocument,
  LegalProvision,
  LegalRequirement,
  Organization,
} from "@/types";
import {
  addTransparencyAuditSnapshots,
  buildTransparencyAuditReport,
  getApplicableTransparencyRequirements,
  resolveTransparencyLegalSource,
} from "@/lib/crawler/transparency-audit";
import type { LegalLibraryData } from "@/lib/crawler/storage";
import type { OrganizationScan } from "@/lib/crawler/scan-service";

const organization: Organization = {
  id: "ministry-1",
  name: "Туршилтын яам",
  website: "https://example.gov.mn/",
  transparencyUrl: "https://example.gov.mn/transparency",
  institutionType: "ministry",
  createdAt: "2026-01-01",
};

const requirement: LegalRequirement = {
  id: "audit-report",
  lawTitle: "Нийтийн мэдээллийн ил тод байдлын тухай",
  articleReference: "8.4.3",
  category: "Аудитын тайлан",
  applicableInstitutionTypes: ["ministry"],
  applicabilityStatus: "verified",
  verifiedArticleReference: true,
  effectiveDate: "2026-01-01",
  lastVerifiedAt: "2026-01-02",
  keywords: ["аудитын тайлан"],
  sourceUrl: "https://legalinfo.mn/mn/detail?lawId=123&type=2",
};

const legalDocument: LegalLibraryDocument = {
  id: "law-1",
  title: requirement.lawTitle,
  documentType: "law",
  recordOrigin: "uploaded_pdf",
  effectiveDate: "2026-01-01",
  replacementDate: null,
  sourceUrl: "https://legalinfo.mn/mn/detail?lawId=123",
  verificationStatus: "verified",
  verificationNote: "",
  originalFileName: "law.pdf",
  storedFileName: "law.pdf",
  fileSizeBytes: 100,
  uploadedAt: "2026-01-02",
  pageCount: 1,
  extractedPageCount: 1,
  extractionStatus: "parsed",
  pages: [],
};

const legalProvision: LegalProvision = {
  id: "law-1-8-4-3",
  legalDocumentId: legalDocument.id,
  lawName: requirement.lawTitle,
  sourceUrl: legalDocument.sourceUrl,
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  verificationStatus: "verified",
  provisionType: "article",
  articleNumber: requirement.articleReference,
  pageNumbers: [4],
  sourceText: "Санхүүгийн тайланд хийсэн аудитын дүгнэлт.",
};

const legalLibrary: LegalLibraryData = {
  documents: [legalDocument],
  provisions: [legalProvision],
};

function makeEvidence(overrides: Partial<Evidence> = {}): Evidence {
  return {
    id: "evidence-1",
    scanId: "scan-1",
    organizationId: organization.id,
    requirementId: requirement.id,
    url: "https://example.gov.mn/reports",
    pageTitle: "Аудитын тайлан",
    capturedAt: "2026-02-01T00:00:00.000Z",
    snippet: "Аудитын тайланг нийтэллээ.",
    httpStatus: 200,
    matchReasons: ["Хуудасны текстэд аудитын тайлан илэрсэн."],
    ...overrides,
  };
}

function makeScan(overrides: Partial<OrganizationScan["websiteScan"]["coverage"]> = {}): OrganizationScan {
  const finding: Finding = {
    id: "finding-1",
    scanId: "scan-1",
    organizationId: organization.id,
    legalRequirementId: requirement.id,
    status: "not_found",
    sourceUrls: [],
    scanDate: "2026-02-01T00:00:00.000Z",
    explanation: "Туршилтын үр дүн.",
  };
  return {
    scan: {
      id: "scan-1",
      organizationId: organization.id,
      startedAt: "2026-02-01T00:00:00.000Z",
      completedAt: "2026-02-01T00:01:00.000Z",
      status: "completed",
      findingsCount: 1,
      pagesScanned: 2,
      evidenceCount: 0,
      scope: "Туршилт",
      attemptedUrls: [],
      successfulUrls: [],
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
        ...overrides,
      },
    },
    findings: [finding],
    evidence: [],
    complianceIssues: [],
    websiteScan: {
      pages: [],
      linkChecks: [],
      linkChecksTruncated: false,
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
        ...overrides,
      },
      attemptedUrls: [],
      successfulUrls: [],
      errors: [],
      warnings: [],
      scopeComplete: true,
    },
  };
}

test("only verified requirements applicable to the selected institution type are included", () => {
  const otherType = { ...requirement, id: "agency-only", applicableInstitutionTypes: ["agency" as const] };
  const needsReview = { ...requirement, id: "review", applicabilityStatus: "requires_review" as const };
  const articleNeedsReview = { ...requirement, id: "article-review", verifiedArticleReference: false };
  const legalReview = { ...requirement, id: "legal-review", requiresLegalReview: true };
  assert.deepEqual(
    getApplicableTransparencyRequirements(organization, [requirement, otherType, needsReview, articleNeedsReview, legalReview]),
    [requirement],
  );
  assert.deepEqual(
    getApplicableTransparencyRequirements({ ...organization, institutionType: undefined }, [requirement]),
    [],
  );
});

test("audit results distinguish found, not found, and unable to verify", () => {
  const foundScan = makeScan();
  const found = addTransparencyAuditSnapshots(
    organization,
    [requirement],
    legalLibrary,
    { ...foundScan, evidence: [makeEvidence()] },
    new Date("2026-02-01T00:00:00.000Z"),
  );
  const notFound = addTransparencyAuditSnapshots(
    organization,
    [requirement],
    legalLibrary,
    makeScan(),
    new Date("2026-02-01T00:00:00.000Z"),
  );
  const incomplete = addTransparencyAuditSnapshots(
    organization,
    [requirement],
    legalLibrary,
    makeScan({ sufficientForNotFound: false, limitations: ["Нэг баримтыг задлаж чадсангүй."] }),
    new Date("2026-02-01T00:00:00.000Z"),
  );

  assert.equal(found[0].transparencyAudit?.status, "FOUND");
  assert.equal(notFound[0].transparencyAudit?.status, "NOT_FOUND");
  assert.equal(incomplete[0].transparencyAudit?.status, "UNABLE_TO_VERIFY");
  assert.match(incomplete[0].transparencyAudit?.reason ?? "", /баримтыг задлаж чадсангүй/u);
});

test("audit history links only evidence belonging to the matching scan, organization, and requirement", () => {
  const scan = makeScan();
  const findings = addTransparencyAuditSnapshots(
    organization,
    [requirement],
    legalLibrary,
    { ...scan, evidence: [makeEvidence()] },
    new Date("2026-02-01T00:00:00.000Z"),
  );
  const linkedEvidence = makeEvidence();
  const unrelatedEvidence = makeEvidence({ id: "other-scan", scanId: "scan-2" });
  const report = buildTransparencyAuditReport(scan.scan, findings, [linkedEvidence, unrelatedEvidence]);

  assert.equal(report.items.length, 1);
  assert.equal(report.items[0].requirementId, requirement.id);
  assert.equal(report.items[0].legalSourceText, `${requirement.articleReference}: ${legalProvision.sourceText}`);
  assert.deepEqual(report.items[0].evidence.map((item) => item.id), ["evidence-1"]);
  assert.deepEqual(report.counts, { FOUND: 1, NOT_FOUND: 0, UNABLE_TO_VERIFY: 0 });
});

test("an unverified legal source cannot support a not-found conclusion", () => {
  const unverifiedLibrary: LegalLibraryData = {
    documents: [{ ...legalDocument, verificationStatus: "needs_review" }],
    provisions: [{ ...legalProvision, verificationStatus: "needs_review" }],
  };
  const findings = addTransparencyAuditSnapshots(
    organization,
    [requirement],
    unverifiedLibrary,
    makeScan(),
    new Date("2026-02-01T00:00:00.000Z"),
  );
  assert.equal(findings[0].transparencyAudit?.status, "UNABLE_TO_VERIFY");
  assert.equal(findings[0].transparencyAudit?.legalSourceVerified, false);
});

test("a range citation is not considered verified when any covered article text is missing", () => {
  const rangedRequirement = { ...requirement, articleReference: "8.4.2-8.4.3" };
  const source = resolveTransparencyLegalSource(rangedRequirement, legalLibrary, new Date("2026-02-01T00:00:00.000Z"));
  const findings = addTransparencyAuditSnapshots(
    organization,
    [rangedRequirement],
    legalLibrary,
    makeScan(),
    new Date("2026-02-01T00:00:00.000Z"),
  );
  assert.equal(source.verified, false);
  assert.equal(findings[0].transparencyAudit?.status, "UNABLE_TO_VERIFY");
});
