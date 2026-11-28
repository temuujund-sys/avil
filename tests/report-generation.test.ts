import assert from "node:assert/strict";
import { test } from "node:test";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildInformationRequestDraft, buildScanReport } from "@/lib/reports/report-builder";
import { generateReportPdf } from "@/lib/reports/pdf-generator";
import type {
  AiAnalysis,
  Evidence,
  Finding,
  LegalRequirement,
  Organization,
  ScanResult,
} from "@/types";

const generatedAt = new Date("2026-11-28T10:00:00.000Z");
const sourceUrl = "https://example.gov.mn/transparency";
const documentUrl = "https://example.gov.mn/files/budget.pdf";

const organization: Organization = {
  id: "test-org",
  name: "Эрчим хүчний яам Өр Үү",
  website: "https://example.gov.mn/",
  transparencyUrl: sourceUrl,
  createdAt: "2026-01-01",
};

function makeScan(overrides: Partial<ScanResult> = {}): ScanResult {
  return {
    id: "test-scan",
    organizationId: organization.id,
    startedAt: "2026-11-28T09:00:00.000Z",
    completedAt: "2026-11-28T09:01:00.000Z",
    status: "completed",
    findingsCount: 1,
    pagesScanned: 1,
    evidenceCount: 1,
    scope: "Бүртгэсэн ил тод байдлын эх сурвалж",
    attemptedUrls: [sourceUrl],
    successfulUrls: [sourceUrl],
    warnings: [],
    errors: [],
    scopeComplete: true,
    ...overrides,
  };
}

function makeFinding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: "finding-1",
    scanId: "test-scan",
    organizationId: organization.id,
    legalRequirementId: "budget",
    status: "unverified",
    sourceUrls: [sourceUrl],
    scanDate: "2026-11-28T09:01:00.000Z",
    explanation: "Сканын хүрээ бүрэн баталгаажаагүй тул төлөв баталгаажаагүй байна.",
    ...overrides,
  };
}

function makeEvidence(overrides: Partial<Evidence> = {}): Evidence {
  return {
    id: "evidence-1",
    scanId: "test-scan",
    organizationId: organization.id,
    requirementId: "budget",
    url: sourceUrl,
    pageTitle: "Төсвийн мэдээлэл",
    documentUrl,
    capturedAt: "2026-11-28T09:00:30.000Z",
    snippet: "Төсвийн мэдээллийн эх сурвалжийг шалгах шаардлагатай.",
    httpStatus: 200,
    matchReasons: ["Төсөв"],
    ...overrides,
  };
}

const requirement: LegalRequirement = {
  id: "budget",
  lawTitle: "Хууль эрх зүйн эх сурвалж",
  articleReference: "",
  category: "Төсөв",
  keywords: ["төсөв"],
  sourceUrl: "https://legalinfo.mn/mn/detail?lawId=verified-source",
};

function build(overrides: {
  scan?: ScanResult;
  findings?: Finding[];
  evidence?: Evidence[];
  requirements?: LegalRequirement[];
  aiAnalysis?: AiAnalysis;
} = {}) {
  const scan = overrides.scan ?? makeScan();
  return buildScanReport({
    organization,
    scan,
    findings: overrides.findings ?? [makeFinding()],
    evidence: overrides.evidence ?? [makeEvidence()],
    complianceIssues: [],
    requirements: overrides.requirements ?? [requirement],
    aiAnalysis: overrides.aiAnalysis,
    generatedAt,
  });
}

test("report generation preserves scan facts, exact source URLs, and legal-reference limitations", () => {
  const report = build();
  assert.equal(report.scan.id, "test-scan");
  assert.equal(report.evidence[0].url, sourceUrl);
  assert.equal(report.evidence[0].documentUrl, documentUrl);
  assert.equal(report.findings[0].finding.status, "unverified");
  assert.equal(report.legalBasisVerified, false);
  assert.ok(report.limitations.includes("Холбогдох эрх зүйн үндэслэлийг баталгаажуулах шаардлагатай."));
});

test("scan with no evidence is clearly not described as proof that information is absent", () => {
  const report = build({ evidence: [], findings: [] });
  assert.equal(report.evidence.length, 0);
  assert.match(report.summary, /нотолгоо биш/);
  assert.ok(report.recommendations.some((item) => /урьдчилан дүгнэхгүйгээр/iu.test(item)));
});

test("failed scans and unverified findings remain unverified", () => {
  const report = build({
    scan: makeScan({ status: "failed", completedAt: undefined, successfulUrls: [], pagesScanned: 0 }),
    findings: [makeFinding({ status: "not_found" })],
    evidence: [],
  });
  assert.equal(report.scan.status, "failed");
  assert.equal(report.findings[0].finding.status, "unverified");
  assert.match(report.findings[0].finding.explanation, /мэдээлэл олдоогүй гэж дүгнэх боломжгүй/iu);
  assert.match(report.summary, /мэдээлэл олдсон эсэх талаар дүгнэлт хийх боломжгүй/);
  assert.ok(report.limitations.some((item) => /амжилтгүй төлөвтэй/iu.test(item)));
});

test("reports downgrade not_found when the saved crawl coverage is insufficient", () => {
  const report = build({
    scan: makeScan({
      scopeComplete: false,
      coverage: {
        pagesDiscovered: 5,
        pagesSuccessfullyFetched: 1,
        documentsDiscovered: 2,
        documentsSuccessfullyParsed: 0,
        crawlDepth: 0,
        maxCrawlDepth: 2,
        failedUrls: [],
        limitations: ["Хуудасны тооны хязгаарт багтаагүй дотоод хуудсууд үлдсэн."],
        sufficientForNotFound: false,
      },
    }),
    findings: [makeFinding({ status: "not_found" })],
    evidence: [],
  });
  assert.equal(report.findings[0].finding.status, "unverified");
  assert.ok(report.observedFacts.some((item) => /хуудас 1\/5, баримт задласан 0\/2/iu.test(item)));
  assert.ok(report.limitations.some((item) => /Хуудасны тооны хязгаарт/iu.test(item)));
});

test("unavailable or ungrounded AI analysis is not added to the report", () => {
  const report = build({ evidence: [], findings: [] });
  assert.equal(report.aiAnalysis, undefined);
  assert.ok(report.limitations.some((item) => /AI тайлбар ороогүй/iu.test(item)));
});

test("valid AI analysis is included only when its evidence references match saved URLs", () => {
  const analysis: AiAnalysis = {
    id: "analysis-1",
    scanId: "test-scan",
    organizationId: organization.id,
    provider: "gemini",
    generatedAt: "2026-11-28T09:05:00.000Z",
    summary: { text: "Эх сурвалжийг хүнээр нягтлах шаардлагатай.", evidenceIds: ["evidence-1"] },
    observedFacts: [{ text: "Бүртгэсэн эх сурвалж 200 төлөвтэй.", evidenceIds: ["evidence-1"] }],
    interpretations: [{ text: "Баримтын агуулгыг нэмэлтээр шалгана.", evidenceIds: ["evidence-1"] }],
    potentialRisks: [],
    verificationNeeded: ["Нийтэлсэн огноог баталгаажуулах."],
    followUpActions: ["Эх хувилбарыг нээж нягтлах."],
    legalLimitation: "Хуульд нийцлийг тогтоох боломжгүй.",
    evidenceSources: [{ id: "evidence-1", url: sourceUrl, label: "Эх хуудас" }],
  };
  assert.equal(build({ aiAnalysis: analysis }).aiAnalysis?.id, "analysis-1");

  const unverifiedLegalCitation = {
    ...analysis,
    summary: { text: "Хуулийн 7.1 дэх зүйлд нийцсэн байна.", evidenceIds: ["evidence-1"] },
  };
  const omittedCitation = build({ aiAnalysis: unverifiedLegalCitation });
  assert.equal(omittedCitation.aiAnalysis, undefined);
  assert.ok(omittedCitation.limitations.some((item) => /баталгаажаагүй эрх зүйн эшлэл/iu.test(item)));

  const staleReference = {
    ...analysis,
    evidenceSources: [{ id: "evidence-1", url: "https://other.example/evidence", label: "Өөр URL" }],
  };
  assert.equal(build({ aiAnalysis: staleReference }).aiAnalysis, undefined);
});

test("unverified legal references are omitted and add the required limitation", () => {
  const report = build({
    requirements: [{ ...requirement, articleReference: "7.1", verifiedLegalText: undefined }],
  });
  assert.equal(report.legalBasisVerified, false);
  assert.equal(report.findings[0].requirement?.articleReference, undefined);

  const verifiedReference = build({
    requirements: [{ ...requirement, articleReference: "7.1", verifiedArticleReference: true }],
  });
  assert.equal(verifiedReference.findings[0].requirement?.articleReference, "7.1");
  assert.equal(verifiedReference.legalBasisVerified, true);
});

test("editable information-request draft cites stored URLs without unsupported allegations", () => {
  const report = build({ scan: makeScan({ status: "failed" }), evidence: [] });
  const draft = buildInformationRequestDraft(report);
  assert.match(draft, new RegExp(sourceUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(draft, /автомат шалгалтын үр дүн нь мэдээлэл нийтлэгдээгүй.*дангаараа нотлохгүй/iu);
  assert.doesNotMatch(draft, /авлига|авлигач|хууль зөрчсөн байна/iu);
  assert.match(draft, /илгээхэд бэлэн бус төсөл/iu);
});

test("generated PDF contains readable Mongolian Cyrillic and preserves clickable source URLs", async () => {
  const report = build();
  const pdf = await generateReportPdf(report);
  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");

  const loadingTask = getDocument({ data: new Uint8Array(pdf), verbosity: 0 });
  const document = await loadingTask.promise;
  try {
    const extracted: string[] = [];
    const urls: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      extracted.push(...content.items.flatMap((item) => "str" in item ? [item.str] : []));
      const annotations = await page.getAnnotations();
      urls.push(...annotations.flatMap((annotation) => typeof annotation.url === "string" ? [annotation.url] : []));
    }
    const text = extracted.join(" ");
    assert.match(text, /Ил тод байдлын скан тайлан/u);
    assert.match(text, /Эрчим хүчний яам Өр Үү/u);
    assert.ok(urls.includes(sourceUrl));
    assert.ok(urls.includes(documentUrl));
  } finally {
    await loadingTask.destroy();
  }
});
