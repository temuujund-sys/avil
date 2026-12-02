import assert from "node:assert/strict";
import { test } from "node:test";
import type { LegalRequirement } from "@/types";
import { POST as scanApiPost } from "@/app/api/scan/route";
import { POST as availabilityApiPost } from "@/app/api/availability/route";
import { deriveFindingStatus, scanOrganization } from "@/lib/crawler/scan-service";
import { matchRequirements } from "@/lib/crawler/requirement-matcher";
import { checkWebsiteAvailability, scanWebsite, scannerLimits, type ScannerDependencies } from "@/lib/crawler/website-scanner";
import { legalRequirements } from "@/lib/data";
import type { Organization } from "@/types";

const publicAddress = "93.184.216.34";
const organization: Organization = {
  id: "test-org",
  name: "Туршилтын байгууллага",
  website: "https://example.com/",
  transparencyUrl: "https://example.com/transparency",
  createdAt: "2026-01-01",
};
const requirement: LegalRequirement = {
  id: "budget",
  lawTitle: "Бүртгэгдсэн хуулийн эх сурвалж",
  articleReference: "",
  category: "Төсөв",
  keywords: ["төсөв", "төсвийн гүйцэтгэл"],
  sourceUrl: "https://legalinfo.mn/mn/detail?lawId=16390263044601",
};

function response(body: string, status = 200, contentType = "text/html; charset=utf-8"): Response {
  return new Response(body, { status, headers: { "content-type": contentType } });
}

function dependencies(fetchImpl: typeof fetch, addresses: string[] = [publicAddress]): ScannerDependencies {
  return { fetch: fetchImpl, lookup: async () => addresses };
}

function makePdf(content: string): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(content, "binary")} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Title (Budget execution report) >>",
  ];
  let document = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(document, "binary"));
    document += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(document, "binary");
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) document += `${String(offset).padStart(10, "0")} 00000 n \n`;
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Uint8Array(Buffer.from(document, "binary"));
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

test("valid public page is fetched and its evidence fields are extracted", async () => {
  const fetched: string[] = [];
  const scan = await scanWebsite("https://example.com/transparency", dependencies(async (input) => {
    const url = String(input);
    fetched.push(url);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response(`<html><head><title>Төсвийн мэдээлэл</title><meta name="description" content="Төсвийн тайлан"><meta name="datePublished" content="2026-04-12"></head><body><h1>Төсвийн гүйцэтгэл</h1><p>Төсвийн зарлагын тайлан нийтлэв.</p><a href="/files/budget.xlsx">Төсвийн файл</a><script>Төсвийн хуурамч текст</script></body></html>`);
  }));
  assert.equal(scan.pages.length, 1);
  assert.equal(scan.pages[0].title, "Төсвийн мэдээлэл");
  assert.equal(scan.pages[0].httpStatus, 200);
  assert.equal(scan.pages[0].headings[0], "Төсвийн гүйцэтгэл");
  assert.equal(scan.pages[0].links[0].isDocument, true);
  assert.equal(scan.pages[0].publishedAt, "2026-04-12T00:00:00.000Z");
  assert.equal(scan.scopeComplete, false);
  assert.equal(scan.linkChecks.find((check) => check.isDocument)?.extractionStatus, "failed");
  assert.ok(fetched.includes("https://example.com/robots.txt"));
});

test("invalid and private destinations are rejected before making a request", async () => {
  let fetchCount = 0;
  const fetchImpl: typeof fetch = async () => {
    fetchCount += 1;
    return response("", 404);
  };
  const local = await scanWebsite("http://127.0.0.1/admin", dependencies(fetchImpl, ["127.0.0.1"]));
  const invalid = await scanWebsite("file:///etc/passwd", dependencies(fetchImpl));
  const privateDns = await scanWebsite("https://example.com/", dependencies(fetchImpl, ["10.0.0.8"]));
  const mixedDns = await scanWebsite("https://example.com/", dependencies(fetchImpl, [publicAddress, "192.168.1.1"]));
  assert.equal(local.scopeComplete, false);
  assert.equal(invalid.scopeComplete, false);
  assert.equal(privateDns.scopeComplete, false);
  assert.equal(mixedDns.scopeComplete, false);
  assert.equal(fetchCount, 0);
});

test("inaccessible source is an error and does not become not_found", async () => {
  const scan = await scanOrganization(organization, [requirement], dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    throw new Error("Сүлжээний холболт амжилтгүй.");
  }), new Date("2026-11-28T00:00:00.000Z"));
  assert.equal(scan.scan.status, "failed");
  assert.equal(scan.findings[0].status, "unverified");
  assert.equal(scan.findings[0].evidence, undefined);
  assert.match(scan.findings[0].explanation, /баталгаажаагүй/);
});

test("keyword matches return source reasons, while unrelated pages do not match", async () => {
  const scan = await scanWebsite("https://example.com/transparency", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response("<title>Санхүүгийн мэдээлэл</title><h2>Төсвийн гүйцэтгэл</h2><p>Жилийн тайлан.</p>");
  }));
  const matched = matchRequirements(scan.pages, [requirement]);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].sourceUrl, "https://example.com/transparency");
  assert.ok(matched[0].matchReasons.some((reason) => reason.includes("гарчиг")));
  assert.ok(matched[0].matchReasons.some((reason) => reason.includes("Дэд гарчиг")));

  const unrelated = await scanWebsite("https://example.com/transparency", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response("<title>Байгууллагын тухай</title><h1>Холбоо барих</h1><p>Танилцуулга.</p>");
  }));
  assert.equal(matchRequirements(unrelated.pages, [requirement]).length, 0);
});

test("an unreadable document's filename or link label is not publication evidence", async () => {
  const scan = await scanOrganization(organization, [requirement], dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    if (url.pathname === "/transparency") {
      return response('<a href="/files/audit-report.pdf">Аудитын тайлан</a>');
    }
    return response("", 500, "application/pdf");
  }));
  assert.equal(scan.evidence.length, 0);
  assert.equal(scan.findings[0].status, "unverified");
  assert.equal(scan.websiteScan.coverage.sufficientForNotFound, false);
});

test("internal links are deduplicated and transparency pages are crawled first", async () => {
  const requestedPages: string[] = [];
  const scan = await scanWebsite("https://example.com/", dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    requestedPages.push(`${url.pathname}${url.search}`);
    if (url.pathname === "/") {
      return response(`<a href="/news">Мэдээ</a><a href="/finance?z=2&amp;a=1#top">Санхүү</a><a href="/finance?a=1&amp;z=2">Санхүүгийн хуудас</a>`);
    }
    return response(`<title>${url.pathname}</title><p>Нийтэд нээлттэй мэдээлэл.</p>`);
  }));
  assert.deepEqual(requestedPages.slice(0, 3), ["/", "/finance?z=2&a=1", "/news"]);
  assert.equal(requestedPages.filter((url) => url.startsWith("/finance")).length, 1);
  assert.equal(scan.coverage.pagesDiscovered, 3);
  assert.equal(scan.coverage.pagesSuccessfullyFetched, 3);
  assert.equal(scan.coverage.crawlDepth, 1);
});

test("high-priority internal links beyond the page link cap are still discovered", async () => {
  const requestedPages: string[] = [];
  const lowPriorityLinks = Array.from({ length: 500 }, (_, index) =>
    `<a href="/news-${index}">Мэдээ ${index}</a>`,
  ).join("");
  const scan = await scanWebsite("https://example.com/", dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    requestedPages.push(url.pathname);
    if (url.pathname === "/") {
      return response(`${lowPriorityLinks}<a href="/reports">Санхүүгийн тайлан</a>`);
    }
    return response(`<title>${url.pathname}</title><p>Нийтэд нээлттэй мэдээлэл.</p>`);
  }));
  assert.ok(requestedPages.includes("/reports"));
  assert.equal(scan.coverage.pagesSuccessfullyFetched, scannerLimits.maxPages);
});

test("coverage metadata records depth limits and prevents unsupported not-found results", async () => {
  const scan = await scanOrganization(organization, [requirement], dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    if (url.pathname === "/transparency") return response('<a href="/reports">Санхүүгийн тайлан</a>');
    if (url.pathname === "/reports") return response('<a href="/reports/archive">Жилийн тайлан</a>');
    if (url.pathname === "/reports/archive") return response('<a href="/reports/archive/2024">2024 оны тайлан</a>');
    return response("<title>Мэдээлэл</title><p>Байгууллагын мэдээлэл.</p>");
  }));
  assert.equal(scan.websiteScan.coverage.pagesDiscovered, 4);
  assert.equal(scan.websiteScan.coverage.pagesSuccessfullyFetched, 3);
  assert.equal(scan.websiteScan.coverage.crawlDepth, 2);
  assert.equal(scan.websiteScan.coverage.sufficientForNotFound, false);
  assert.equal(scan.findings[0].status, "unverified");
  assert.ok(scan.websiteScan.coverage.limitations.some((item) => /гүний хязгаар/iu.test(item)));
});

test("a single successful homepage cannot produce not-found findings", async () => {
  const scan = await scanOrganization(organization, legalRequirements, dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response("<html><head><title>Нүүр хуудас</title></head><body><p>Байгууллагын танилцуулга.</p></body></html>");
  }));
  assert.equal(scan.evidence.length, 0);
  assert.equal(scan.findings.length, legalRequirements.length);
  assert.ok(scan.findings.every((finding) => finding.status === "unverified"));
  assert.equal(scan.websiteScan.coverage.pagesSuccessfullyFetched, 1);
  assert.equal(scan.websiteScan.coverage.sufficientForNotFound, false);
});

test("completed multi-page coverage can classify an unmatched requirement as not_found", async () => {
  const scan = await scanOrganization(organization, [requirement], dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    if (url.pathname === "/transparency") return response('<a href="/about">Байгууллагын тухай</a>');
    return response("<title>Танилцуулга</title><p>Ерөнхий мэдээлэл.</p>");
  }));
  assert.equal(scan.websiteScan.coverage.pagesSuccessfullyFetched, 2);
  assert.equal(scan.websiteScan.coverage.sufficientForNotFound, true);
  assert.equal(scan.findings[0].status, "not_found");
});

test("extractable PDF text is matched as evidence with document metadata", async () => {
  const pdf = makePdf("BT /F1 14 Tf 50 700 Td (Budget execution details) Tj ET");
  const budgetRequirement = { ...requirement, keywords: ["budget"] };
  const scan = await scanOrganization(organization, [budgetRequirement], dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    if (url.pathname === "/transparency") return response('<a href="/reports">Тайлан</a>');
    if (url.pathname === "/reports") return response('<title>Тайлан</title><a href="/files/document.pdf">Эх баримт</a>');
    return new Response(arrayBuffer(pdf), { status: 200, headers: { "content-type": "application/pdf" } });
  }));
  assert.equal(scan.websiteScan.coverage.documentsDiscovered, 1);
  assert.equal(scan.websiteScan.coverage.documentsSuccessfullyParsed, 1);
  assert.equal(scan.evidence.length, 1);
  assert.equal(scan.evidence[0].url, "https://example.com/reports");
  assert.equal(scan.evidence[0].documentUrl, "https://example.com/files/document.pdf");
  assert.equal(scan.evidence[0].documentType, "application/pdf");
  assert.equal(scan.evidence[0].pageTitle, "Budget execution report");
  assert.match(scan.evidence[0].snippet, /Budget execution details/);
});

test("extensionless PDF and CSV downloads are discovered and parsed by declared and response MIME types", async () => {
  const pdf = makePdf("BT /F1 14 Tf 50 700 Td (Audit report source document) Tj ET");
  const csv = new TextEncoder().encode("Ангилал,Мэдээлэл\nТөсвийн гүйцэтгэл,Аудитын тайлан нийтлэв");
  const auditRequirement = { ...requirement, keywords: ["аудитын тайлан", "төсвийн гүйцэтгэл"] };
  const scan = await scanOrganization(organization, [auditRequirement], dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    if (url.pathname === "/transparency") {
      return response('<a href="/download?id=1" download type="application/pdf">Аудитын тайлан</a><a href="/export?format=csv" download type="text/csv">Төсвийн гүйцэтгэл CSV</a>');
    }
    if (url.pathname === "/download") {
      return new Response(arrayBuffer(pdf), { status: 200, headers: { "content-type": "application/pdf" } });
    }
    if (url.pathname === "/export") {
      return new Response(arrayBuffer(csv), { status: 200, headers: { "content-type": "text/csv" } });
    }
    return response("<title>Мэдээлэл</title>");
  }));
  const pdfCheck = scan.websiteScan.linkChecks.find((check) => check.url.includes("/download"));
  const csvCheck = scan.websiteScan.linkChecks.find((check) => check.url.includes("/export"));
  assert.equal(scan.websiteScan.coverage.documentsDiscovered, 2);
  assert.equal(
    scan.websiteScan.coverage.documentsSuccessfullyParsed,
    2,
    JSON.stringify(scan.websiteScan.linkChecks.filter((check) => check.isDocument).map((check) => ({
      url: check.url,
      type: check.documentType,
      status: check.extractionStatus,
      error: check.extractionError ?? check.pdfError,
    }))),
  );
  assert.equal(pdfCheck?.documentType, "application/pdf");
  assert.equal(pdfCheck?.extractionStatus, "parsed");
  assert.equal(csvCheck?.documentType, "text/csv");
  assert.equal(csvCheck?.extractionStatus, "parsed");
  assert.ok(scan.evidence.some((item) => item.documentUrl?.includes("/export") && /Төсвийн гүйцэтгэл/u.test(item.snippet)));
});

test("CSV documents are parsed, matched, and retained as evidence", async () => {
  const csv = new TextEncoder().encode("Ангилал,Мэдээлэл\nТөсвийн гүйцэтгэл,Тайлан нийтлэв");
  const scan = await scanOrganization(organization, [requirement], dependencies(async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/robots.txt") return response("", 404, "text/plain");
    if (url.pathname === "/transparency") return response('<a href="/reports">Тайлан</a>');
    if (url.pathname === "/reports") return response('<title>Санхүүгийн тайлан</title><a href="/files/report.csv">CSV тайлан</a>');
    if (url.pathname === "/files/report.csv") {
      return new Response(arrayBuffer(csv), { status: 200, headers: { "content-type": "text/csv" } });
    }
    return response("<title>Мэдээлэл</title><p>Ерөнхий мэдээлэл.</p>");
  }));
  const documentEvidence = scan.evidence.find((item) => item.documentUrl?.endsWith("report.csv"));
  assert.equal(scan.websiteScan.coverage.documentsSuccessfullyParsed, 1);
  assert.ok(documentEvidence);
  assert.equal(documentEvidence.documentType, "text/csv");
  assert.equal(documentEvidence.extractionStatus, "parsed");
  assert.match(documentEvidence.snippet, /Төсвийн гүйцэтгэл/u);
});

test("missing date is not outdated; old explicit dates are", () => {
  const now = new Date("2026-11-28T00:00:00.000Z");
  const sufficientCoverage = {
    pagesDiscovered: 2,
    pagesSuccessfullyFetched: 2,
    documentsDiscovered: 0,
    documentsSuccessfullyParsed: 0,
    crawlDepth: 1,
    maxCrawlDepth: 2,
    failedUrls: [],
    limitations: [],
    sufficientForNotFound: true,
  };
  const insufficientCoverage = { ...sufficientCoverage, pagesDiscovered: 1, pagesSuccessfullyFetched: 1, sufficientForNotFound: false };
  assert.equal(deriveFindingStatus([], sufficientCoverage, true, 365, now), "not_found");
  assert.equal(deriveFindingStatus([], insufficientCoverage, true, 365, now), "unverified");
  assert.equal(deriveFindingStatus([{
    id: "evidence-1",
    scanId: "scan-1",
    organizationId: organization.id,
    requirementId: requirement.id,
    url: organization.transparencyUrl,
    pageTitle: "Төсөв",
    capturedAt: now.toISOString(),
    snippet: "Төсөв",
    httpStatus: 200,
    matchReasons: ["Гарчигт таарсан"],
  }], sufficientCoverage, true, 365, now), "published");
  assert.equal(deriveFindingStatus([{
    id: "evidence-2",
    scanId: "scan-2",
    organizationId: organization.id,
    requirementId: requirement.id,
    url: organization.transparencyUrl,
    pageTitle: "Төсөв",
    capturedAt: now.toISOString(),
    snippet: "Төсөв",
    httpStatus: 200,
    publishedAt: "2024-01-01T00:00:00.000Z",
    matchReasons: ["Гарчигт таарсан"],
  }], sufficientCoverage, true, 365, now), "outdated");
});

test("robots denial and private redirect targets are not crawled", async () => {
  const denied = await scanWebsite("https://example.com/private", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("User-agent: *\nDisallow: /private", 200, "text/plain");
    return response("<title>Төсөв</title>");
  }));
  assert.equal(denied.pages.length, 0);
  assert.equal(denied.scopeComplete, false);

  const redirected = await scanWebsite("https://example.com/", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } });
  }));
  assert.equal(redirected.pages.length, 0);
  assert.equal(redirected.scopeComplete, false);
});

test("availability checks reuse safe fetch rules and distinguish restricted from unavailable", async () => {
  const available = await checkWebsiteAvailability("test-org", "https://example.com/", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response("<title>Public</title>");
  }));
  const restricted = await checkWebsiteAvailability("test-org", "https://example.com/", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response("", 403);
  }));
  const unavailable = await checkWebsiteAvailability("test-org", "https://example.com/", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response("", 404);
  }));

  assert.equal(available.status, "available");
  assert.equal(available.httpStatus, 200);
  assert.equal(restricted.status, "restricted");
  assert.equal(restricted.httpStatus, 403);
  assert.equal(unavailable.status, "unavailable");
  assert.equal(unavailable.httpStatus, 404);
});

test("response byte limit prevents oversized HTML from being parsed", async () => {
  const oversized = "x".repeat(scannerLimits.maxResponseBytes + 1);
  const scan = await scanWebsite("https://example.com/", dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response(oversized);
  }));
  assert.equal(scan.pages.length, 0);
  assert.equal(scan.scopeComplete, false);
  assert.match(scan.errors[0], /хэмжээ зөвшөөрөгдсөн хязгаараас их/);
});

test("scan API rejects malformed and unknown organization requests", async () => {
  const malformed = await scanApiPost(new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "[]",
  }));
  const unknownOrganization = await scanApiPost(new Request("http://localhost/api/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ organizationId: "missing-organization" }),
  }));
  assert.equal(malformed.status, 400);
  assert.equal(unknownOrganization.status, 404);
});

test("availability API validates requests before making external checks", async () => {
  const malformed = await availabilityApiPost(new Request("http://localhost/api/availability", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "[]",
  }));
  const unknownOrganization = await availabilityApiPost(new Request("http://localhost/api/availability", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ organizationId: "missing-organization" }),
  }));
  assert.equal(malformed.status, 400);
  assert.equal(unknownOrganization.status, 404);
});
