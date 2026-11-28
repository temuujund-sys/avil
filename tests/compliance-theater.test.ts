import assert from "node:assert/strict";
import { test } from "node:test";
import { scanOrganization } from "@/lib/crawler/scan-service";
import { scannerLimits, type ScannerDependencies } from "@/lib/crawler/website-scanner";
import type { Organization } from "@/types";

const publicAddress = "93.184.216.34";
const organization: Organization = {
  id: "quality-test-org",
  name: "Туршилтын байгууллага",
  website: "https://example.com/",
  transparencyUrl: "https://example.com/transparency",
  createdAt: "2026-01-01",
};

function response(
  body: BodyInit | null,
  status = 200,
  contentType = "text/html; charset=utf-8",
): Response {
  return new Response(body, { status, headers: { "content-type": contentType } });
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function dependencies(fetchImpl: typeof fetch): ScannerDependencies {
  return { fetch: fetchImpl, lookup: async () => [publicAddress] };
}

function makePdf(content: string): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(content, "binary")} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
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
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Uint8Array(Buffer.from(document, "binary"));
}

function htmlPage(content: string, title = "Төсвийн мэдээлэл"): string {
  return `<html><head><title>${title}</title></head><body><h1>Төсвийн мэдээлэл</h1><p>${content}</p></body></html>`;
}

async function scanWithPdf(pdf: Uint8Array) {
  return scanOrganization(organization, [], dependencies(async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    if (url.endsWith(".pdf")) return response(arrayBuffer(pdf), 200, "application/pdf");
    return response(htmlPage('Энэ хэсэгт байгууллагын ил тод байдлын мэдээлэл болон <a href="/annual-report.pdf">Жилийн тайлан PDF</a> холбоос байна.'));
  }), new Date("2026-11-28T00:00:00.000Z"));
}

test("broken document links are confirmed technical issues with their HTTP evidence", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    if (url.endsWith(".pdf")) return response(null, 404, "application/pdf");
    return response(htmlPage('Тайлангийн холбоосыг энэ хуудаснаас нээж шалгана. <a href="/annual-report.pdf">Жилийн тайлан PDF</a>', "Ил тод тайлан"));
  }));
  const issue = scan.complianceIssues.find((item) => item.type === "broken_link");
  assert.ok(issue);
  assert.equal(issue.classification, "confirmed_technical_issue");
  assert.equal(issue.httpStatus, 404);
  assert.equal(issue.sourceUrl, organization.transparencyUrl);
  assert.equal(issue.documentUrl, "https://example.com/annual-report.pdf");
  assert.match(issue.detectionRule, /link\.http-not-found/);
});

test("403 resources remain unverified and are not treated as missing", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    if (url.endsWith(".pdf")) return response(null, 403, "application/pdf");
    return response(htmlPage('<a href="/annual-report.pdf">Жилийн тайлан PDF</a>'));
  }));
  const issue = scan.complianceIssues.find((item) => item.type === "inaccessible_resource");
  assert.ok(issue);
  assert.equal(issue.classification, "unverified");
  assert.equal(issue.httpStatus, 403);
  assert.match(issue.explanation, /мэдээлэл байхгүй гэсэн нотолгоо биш/);
});

test("redirect loops are recorded as confirmed technical issues", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    if (url.endsWith("/loop")) return new Response(null, { status: 302, headers: { location: "/loop" } });
    return response(htmlPage('Тайлангийн холбоос: <a href="/loop">Тайлан нээх</a>'));
  }));
  const issue = scan.complianceIssues.find((item) => item.type === "redirect_loop");
  assert.ok(issue);
  assert.equal(issue.classification, "confirmed_technical_issue");
  assert.equal(issue.httpStatus, 302);
  assert.deepEqual(issue.redirects, ["https://example.com/loop"]);
});

test("PDF with no extractable text is not claimed to be empty", async () => {
  const scan = await scanWithPdf(makePdf("q 1 0 0 1 10 10 cm 20 20 re f Q"));
  const issue = scan.complianceIssues.find((item) => item.type === "pdf_no_extractable_text");
  assert.ok(issue);
  assert.equal(issue.classification, "manual_review");
  assert.equal(issue.extractedTextLength, 0);
  assert.equal(issue.extractionError, undefined);
  assert.match(issue.explanation, /хоосон эсэхийг энэ шалгалт тогтоохгүй/);
});

test("extractable PDF text and its measured length are preserved", async () => {
  const scan = await scanWithPdf(makePdf("BT /F1 14 Tf 50 700 Td (Budget report) Tj ET"));
  const pdf = scan.scan.linkChecks?.[0].pdfAnalysis;
  assert.ok(pdf);
  assert.equal(pdf.hasExtractableText, true);
  assert.ok(pdf.textLength > 0);
  assert.match(pdf.textSnippet, /Budget report/);
  assert.equal(scan.complianceIssues.some((item) => item.type === "pdf_no_extractable_text"), false);
});

test("image-only PDF is flagged as likely scanned and requires manual review", async () => {
  const scan = await scanWithPdf(makePdf("q BI /W 1 /H 1 /BPC 8 /CS /RGB ID \u0000\u0000\u0000 EI Q"));
  const issue = scan.complianceIssues.find((item) => item.type === "pdf_likely_scanned");
  assert.ok(issue);
  assert.equal(issue.classification, "manual_review");
  assert.equal(issue.extractedTextLength, 0);
  assert.equal(scan.scan.linkChecks?.[0].pdfAnalysis?.likelyScanned, true);
});

test("placeholder copy is surfaced as a potential gap, not a legal conclusion", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response(htmlPage("Төсвийн тайлан удахгүй нийтлэгдэнэ.", "Төсвийн мэдээлэл удахгүй"));
  }));
  const issue = scan.complianceIssues.find((item) => item.type === "placeholder_content");
  assert.ok(issue);
  assert.equal(issue.classification, "potential_transparency_gap");
  assert.match(issue.explanation, /автоматаар дүгнэхгүй/);
});

test("empty, short, generic, and untitled pages remain reviewable observations", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    if (url.endsWith("/short")) return response("<html><head><title>Home</title></head><body><p>Welcome.</p></body></html>");
    if (url.endsWith("/empty")) return response("<html><head><title>Blank</title></head><body></body></html>");
    return response('<html><body><a href="/short">Төсвийн тайлан</a><a href="/empty">Төсвийн гүйцэтгэл</a></body></html>');
  }));
  assert.ok(scan.complianceIssues.some((item) => item.type === "empty_page"));
  assert.ok(scan.complianceIssues.some((item) => item.type === "short_content"));
  assert.ok(scan.complianceIssues.some((item) => item.type === "generic_page"));
  assert.ok(scan.complianceIssues.some((item) => item.type === "missing_title"));
  assert.ok(scan.complianceIssues.every((item) => item.classification === "manual_review" || item.classification === "confirmed_technical_issue"));
});

test("document-format labels that disagree with the returned media type require review", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    if (url.endsWith("/download")) return response("<html><body>Тайлангийн холбоос.</body></html>", 200, "text/html");
    return response(htmlPage('Холбогдох <a href="/download">Жилийн тайлан PDF</a>'));
  }));
  const issue = scan.complianceIssues.find((item) => item.type === "misleading_link_label");
  assert.ok(issue);
  assert.equal(issue.classification, "manual_review");
  assert.equal(issue.contentType, "text/html");
  assert.match(issue.explanation, /зорилгыг хүн нягтална/);
});

test("missing publication date does not create an outdated-document issue", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response(htmlPage("Төсвийн тайлангийн дэлгэрэнгүй мэдээлэл, тайлбар болон холбогдох эх сурвалж.", "Төсвийн тайлан"));
  }), new Date("2026-11-28T00:00:00.000Z"));
  assert.equal(scan.websiteScan.pages[0].publishedAt, undefined);
  assert.equal(scan.complianceIssues.some((item) => item.type === "outdated_document"), false);
});

test("explicit old publication date is flagged against the configured freshness period", async () => {
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    if (String(input).endsWith("/robots.txt")) return response("", 404, "text/plain");
    return response(`<html><head><title>Төсвийн тайлан</title><meta name="datePublished" content="2020-01-01"></head><body><p>${"Төсвийн тайлангийн баталгаатай мэдээлэл. ".repeat(5)}</p></body></html>`);
  }), new Date("2026-11-28T00:00:00.000Z"));
  const issue = scan.complianceIssues.find((item) => item.type === "outdated_document");
  assert.ok(issue);
  assert.equal(issue.classification, "potential_transparency_gap");
  assert.equal(issue.publishedAt, "2020-01-01T00:00:00.000Z");
});

test("PDF extraction failures stay unverified and retain the extraction error", async () => {
  const scan = await scanWithPdf(new TextEncoder().encode("%PDF-invalid-document"));
  const issue = scan.complianceIssues.find((item) => item.type === "pdf_extraction_failed");
  assert.ok(issue);
  assert.equal(issue.classification, "unverified");
  assert.ok(issue.extractionError);
  assert.equal(scan.complianceIssues.some((item) => item.type === "pdf_no_extractable_text"), false);
});

test("PDF size limits preserve the failure instead of treating the file as empty", async () => {
  const oversizedPdf = new Response(new Uint8Array([37]), {
    status: 200,
    headers: {
      "content-type": "application/pdf",
      "content-length": String(scannerLimits.maxPdfBytes + 1),
    },
  });
  const scan = await scanOrganization(organization, [], dependencies(async (input) => {
    const url = String(input);
    if (url.endsWith("/robots.txt")) return response("", 404, "text/plain");
    if (url.endsWith(".pdf")) return oversizedPdf;
    return response(htmlPage('Тайлан PDF: <a href="/annual-report.pdf">Жилийн тайлан PDF</a>'));
  }));
  const issue = scan.complianceIssues.find((item) => item.type === "pdf_extraction_failed");
  assert.ok(issue);
  assert.equal(issue.classification, "unverified");
  assert.match(issue.extractionError ?? "", /хэмжээ зөвшөөрөгдсөн хязгаараас их/);
  assert.equal(scan.complianceIssues.some((item) => item.type === "pdf_no_extractable_text"), false);
});
