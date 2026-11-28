import { createRequire } from "node:module";
import path from "node:path";
import PDFDocument from "pdfkit";
import {
  complianceClassificationLabels,
  complianceIssueTypeLabels,
  complianceSeverityLabels,
  findingStatusLabels,
} from "@/lib/data";
import type { ScanReport } from "@/types";

const projectRequire = createRequire(path.join(process.cwd(), "package.json"));
const REGULAR_FONT = projectRequire.resolve("@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf");
const BOLD_FONT = projectRequire.resolve("@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf");

type PdfTextOptions = PDFKit.Mixins.TextOptions & {
  x?: number;
  y?: number;
  fontSize?: number;
  fontName?: "NotoRegular" | "NotoBold";
};

interface TableCell {
  text: string;
  link?: string;
}

function drawText(doc: PDFKit.PDFDocument, value: string, options: PdfTextOptions = {}): void {
  const { fontSize = 9, fontName = "NotoRegular", ...textOptions } = options;
  doc.font(fontName).fontSize(fontSize).text(value, textOptions);
}

function ensureSpace(doc: PDFKit.PDFDocument, needed: number): void {
  if (doc.y + needed > doc.page.height - doc.page.margins.bottom) doc.addPage();
}

function addSection(doc: PDFKit.PDFDocument, title: string): void {
  ensureSpace(doc, 42);
  doc.moveDown(0.7);
  drawText(doc, title, { fontName: "NotoBold", fontSize: 13, lineGap: 2 });
  const y = doc.y + 4;
  doc.moveTo(doc.page.margins.left, y)
    .lineTo(doc.page.width - doc.page.margins.right, y)
    .strokeColor("#dbe3eb")
    .lineWidth(0.7)
    .stroke();
  doc.y = y + 9;
}

function addParagraph(
  doc: PDFKit.PDFDocument,
  text: string,
  options: { size?: number; link?: string; indent?: number } = {},
): void {
  const fontSize = options.size ?? 9;
  drawText(doc, text, {
    width: doc.page.width - doc.page.margins.left - doc.page.margins.right - (options.indent ?? 0),
    fontSize,
    lineGap: 2,
    ...(options.link ? { link: options.link } : {}),
    ...(options.indent ? { indent: options.indent } : {}),
  });
  doc.moveDown(0.25);
}

function cellHeight(doc: PDFKit.PDFDocument, cell: TableCell, width: number): number {
  doc.font("NotoRegular").fontSize(8);
  return Math.max(26, doc.heightOfString(cell.text || "-", {
    width: width - 12,
    lineGap: 1.5,
  }) + 12);
}

function drawTable(
  doc: PDFKit.PDFDocument,
  headers: string[],
  rows: TableCell[][],
  widths: number[],
): void {
  const drawRow = (cells: TableCell[], header: boolean): void => {
    const height = header
      ? 28
      : Math.max(...cells.map((cell, index) => cellHeight(doc, cell, widths[index])));
    ensureSpace(doc, height + 1);
    const top = doc.y;
    let left = doc.page.margins.left;

    cells.forEach((cell, index) => {
      const width = widths[index];
      doc.save();
      doc.rect(left, top, width, height)
        .fillAndStroke(header ? "#eef3f8" : "#ffffff", "#e0e6ed");
      doc.restore();
      doc.fillColor(header ? "#3c5068" : "#4c5a6c");
      drawText(doc, cell.text || "-", {
        x: left + 6,
        y: top + 5,
        width: width - 12,
        height: height - 8,
        fontSize: header ? 8 : 7.5,
        fontName: header ? "NotoBold" : "NotoRegular",
        lineGap: 1.5,
        ...(cell.link ? { link: cell.link } : {}),
      });
      left += width;
    });
    doc.y = top + height;
    doc.x = doc.page.margins.left;
  };

  drawRow(headers.map((text) => ({ text })), true);
  if (rows.length === 0) {
    drawRow([{ text: "Энэ хэсэгт хадгалсан мэдээлэл байхгүй." }, ...widths.slice(1).map(() => ({ text: "" }))], false);
    return;
  }
  for (const row of rows) drawRow(row, false);
}

function addPageNumbers(doc: PDFKit.PDFDocument): void {
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index += 1) {
    doc.switchToPage(index);
    const currentX = doc.x;
    const currentY = doc.y;
    const y = doc.page.height - 30;
    doc.font("NotoRegular")
      .fontSize(7)
      .fillColor("#8692a1")
      .text(`Transparency Gap AI | Хуудас ${index - range.start + 1} / ${range.count}`, doc.page.margins.left, y, {
        width: doc.page.width - doc.page.margins.left - doc.page.margins.right,
        align: "right",
      });
    doc.x = currentX;
    doc.y = currentY;
  }
  doc.switchToPage(range.start + range.count - 1);
}

function formatDate(value?: string): string {
  if (!value) return "Бүртгэгдээгүй";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

function formatScanStatus(status: ScanReport["scan"]["status"]): string {
  const labels: Record<ScanReport["scan"]["status"], string> = {
    queued: "Дараалалд хүлээж байна",
    running: "Ажиллаж байна",
    completed: "Дууссан",
    failed: "Амжилтгүй",
  };
  return labels[status];
}

function createFindingRows(report: ScanReport): TableCell[][] {
  return report.findings.map(({ finding, requirement }) => {
    const sources = finding.sourceUrls.map((url) => url).join("\n");
    const category = requirement?.category ?? finding.legalRequirementId;
    const reference = requirement?.articleReference ? `\n${requirement.articleReference}` : "";
    return [
      { text: `${category}${reference}` },
      { text: findingStatusLabels[finding.status] },
      { text: finding.explanation },
      ...(sources ? [{ text: sources, link: finding.sourceUrls[0] }] : [{ text: "Эх сурвалж бүртгэгдээгүй." }]),
    ];
  });
}

function createIssueRows(report: ScanReport): TableCell[][] {
  return report.complianceIssues.map((issue) => [
    { text: complianceIssueTypeLabels[issue.type] },
    { text: `${complianceClassificationLabels[issue.classification]} / ${complianceSeverityLabels[issue.severity]}` },
    { text: issue.explanation },
    { text: issue.sourceUrl, link: issue.sourceUrl },
  ]);
}

function createEvidenceRows(report: ScanReport): TableCell[][] {
  const evidenceRows = report.evidence.map((item) => [
    { text: `${item.id}\n${item.pageTitle || "Гарчиг бүртгэгдээгүй"}` },
    { text: item.url, link: item.url },
    { text: item.documentUrl ?? "Баримтын URL бүртгэгдээгүй", ...(item.documentUrl ? { link: item.documentUrl } : {}) },
    { text: `HTTP ${item.httpStatus}\nБаримтын төрөл: ${item.documentType ?? "бүртгэгдээгүй"}\n${formatDate(item.capturedAt)}\n${item.publishedAt ? `Нийтэлсэн: ${formatDate(item.publishedAt)}` : "Нийтэлсэн огноо: бүртгэгдээгүй"}\n${item.snippet}` },
  ]);
  const issueRows = report.complianceIssues.map((item) => [
    { text: `${item.id}\n${complianceIssueTypeLabels[item.type]}` },
    { text: item.sourceUrl, link: item.sourceUrl },
    { text: item.documentUrl ?? "Баримтын URL бүртгэгдээгүй", ...(item.documentUrl ? { link: item.documentUrl } : {}) },
    { text: `${item.httpStatus === undefined ? "HTTP төлөв бүртгэгдээгүй" : `HTTP ${item.httpStatus}`}\n${formatDate(item.scannedAt)}\n${item.contentType ?? "Content-Type бүртгэгдээгүй"}\nЭцсийн URL: ${item.finalUrl ?? "Бүртгэгдээгүй"}\nШилжүүлэг: ${item.redirects.join(" -> ") || "Бүртгэгдээгүй"}\n${item.snippet}\nДүрэм: ${item.detectionRule}` },
  ]);
  return [...evidenceRows, ...issueRows];
}

async function collectPdf(doc: PDFKit.PDFDocument): Promise<Buffer> {
  const chunks: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer | Uint8Array) => chunks.push(Buffer.from(chunk)));
    doc.once("error", reject);
    doc.once("end", () => resolve(Buffer.concat(chunks)));
  });
  doc.end();
  return completed;
}

export async function generateReportPdf(report: ScanReport): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    bufferPages: true,
    margins: { top: 46, right: 48, bottom: 46, left: 48 },
    info: {
      Title: `Transparency Gap AI - ${report.scan.id}`,
      Author: "Transparency Gap AI",
      CreationDate: new Date(report.generatedAt),
    },
  });
  doc.registerFont("NotoRegular", REGULAR_FONT);
  doc.registerFont("NotoBold", BOLD_FONT);
  doc.font("NotoRegular").fillColor("#1c2b3d");

  drawText(doc, "TRANSPARENCY GAP AI", { fontName: "NotoBold", fontSize: 18 });
  doc.moveDown(0.2);
  drawText(doc, "Ил тод байдлын скан тайлан", { fontName: "NotoBold", fontSize: 15 });
  doc.moveDown(0.25);
  addParagraph(doc, `Тайлан үүсгэсэн: ${formatDate(report.generatedAt)}`, { size: 8 });

  addSection(doc, "Байгууллага ба скан");
  addParagraph(doc, `Байгууллага: ${report.organization.name}`);
  addParagraph(doc, `Вэбсайт: ${report.organization.website}`, { link: report.organization.website });
  addParagraph(doc, `Ил тод байдлын хуудас: ${report.organization.transparencyUrl}`, { link: report.organization.transparencyUrl });
  addParagraph(doc, `Скан ID: ${report.scan.id}`);
  addParagraph(doc, `Скан эхэлсэн: ${formatDate(report.scan.startedAt)} | Дууссан: ${formatDate(report.scan.completedAt)}`);
  addParagraph(doc, `Сканын төлөв: ${formatScanStatus(report.scan.status)} | Шалгасан хуудас: ${report.scan.pagesScanned}`);
  addParagraph(doc, `Хамрах хүрээ: ${report.scan.scope}`);
  if (report.scan.coverage) {
    addParagraph(doc, `Кроулын хамрах хүрээ: хуудас ${report.scan.coverage.pagesSuccessfullyFetched}/${report.scan.coverage.pagesDiscovered}; задласан баримт ${report.scan.coverage.documentsSuccessfullyParsed}/${report.scan.coverage.documentsDiscovered}; гүн ${report.scan.coverage.crawlDepth}/${report.scan.coverage.maxCrawlDepth}.`);
    addParagraph(doc, `Мэдээлэл олдоогүй төлөвт хангалттай: ${report.scan.coverage.sufficientForNotFound ? "тийм" : "үгүй"}`);
  } else {
    addParagraph(doc, "Кроулын хамрах хүрээний нарийвчилсан metadata бүртгэгдээгүй.");
  }
  addParagraph(doc, `Оролдсон URL: ${report.scan.attemptedUrls.join("\n") || "Бүртгэгдээгүй"}`);

  addSection(doc, "Ажиглалтын хураангуй");
  addParagraph(doc, report.summary);
  for (const fact of report.observedFacts) addParagraph(doc, `- ${fact}`, { indent: 8 });

  addSection(doc, "Хуулийн шаардлагын төлөв");
  drawTable(doc, ["Шаардлага", "Төлөв", "Тайлбар", "Эх сурвалж"], createFindingRows(report), [100, 55, 205, 139]);
  if (!report.legalBasisVerified) {
    addParagraph(doc, "Холбогдох эрх зүйн үндэслэлийг баталгаажуулах шаардлагатай.", { size: 8 });
  }

  addSection(doc, "Техникийн олдвор");
  drawTable(doc, ["Шалгалтын төрөл", "Ангилал / ноцтой байдал", "Тайлбар", "Эх сурвалж"], createIssueRows(report), [90, 100, 210, 99]);

  addSection(doc, "Нотолгоо ба эх сурвалж");
  drawTable(doc, ["Гарчиг / төрөл", "Эх хуудас", "Баримтын URL", "Төлөв, цаг, ажиглалт"], createEvidenceRows(report), [80, 120, 120, 179]);

  addSection(doc, "Баримтын хүртээмжийн шалгалт");
  const documentRows = report.documentChecks.map((check) => {
    const analysis = check.pdfAnalysis;
    const observed = analysis
      ? `Гарчиг: ${analysis.title ?? "Бүртгэгдээгүй"}; текстийн хэмжээ: ${analysis.textLength}; хэсэг: ${analysis.textSnippet || "Текстийн хэсэг бүртгэгдээгүй"}; хуудас: ${analysis.pageCount}; зурагт байж болзошгүй: ${analysis.likelyScanned ? "тийм" : "үгүй"}; нийтэлсэн огноо: ${formatDate(analysis.publishedAt)}; алдаа: ${analysis.extractionError ?? "байхгүй"}`
      : `Content-Type: ${check.contentType ?? "бүртгэгдээгүй"}; шалгасан: ${formatDate(check.checkedAt)}; эцсийн URL: ${check.finalUrl ?? "Бүртгэгдээгүй"}; шилжүүлэг: ${check.redirects.join(" -> ") || "байхгүй"}; алдаа: ${check.pdfError ?? check.error ?? "байхгүй"}`;
    return [
      { text: check.label || "Нэргүй холбоос" },
      { text: check.url, link: check.url },
      { text: check.httpStatus === undefined ? "Бүртгэгдээгүй" : String(check.httpStatus) },
      { text: observed },
    ];
  });
  drawTable(doc, ["Нэр", "URL", "HTTP", "Ажиглалт ба хязгаарлалт"], documentRows, [76, 137, 42, 244]);

  if (report.aiAnalysis) {
    addSection(doc, "AI тайлбар - баталгаатай нотолгооны хүрээнд");
    addParagraph(doc, `Хураангуй: ${report.aiAnalysis.summary.text}`);
    for (const fact of report.aiAnalysis.observedFacts) {
      addParagraph(doc, `Ажигласан баримт: ${fact.text} (Нотолгооны ID: ${fact.evidenceIds.join(", ")})`);
    }
    for (const interpretation of report.aiAnalysis.interpretations) {
      addParagraph(doc, `Тайлбар: ${interpretation.text} (Нотолгооны ID: ${interpretation.evidenceIds.join(", ")})`);
    }
    for (const risk of report.aiAnalysis.potentialRisks) {
      addParagraph(doc, `Болзошгүй эрсдэл: ${risk.text} (Нотолгооны ID: ${risk.evidenceIds.join(", ")})`);
    }
    if (report.aiAnalysis.verificationNeeded.length > 0) {
      addParagraph(doc, `Нэмэлт нягтлалт: ${report.aiAnalysis.verificationNeeded.join("; ")}`);
    }
    if (report.aiAnalysis.followUpActions.length > 0) {
      addParagraph(doc, `Дараагийн алхам: ${report.aiAnalysis.followUpActions.join("; ")}`);
    }
    for (const source of report.aiAnalysis.evidenceSources) {
      addParagraph(doc, `AI эшлэл ${source.id}: ${source.label} - ${source.url}`, { link: source.url, size: 8 });
    }
    addParagraph(doc, `Хязгаарлалт: ${report.aiAnalysis.legalLimitation}`);
  } else {
    addSection(doc, "AI тайлбар");
    addParagraph(doc, "Энэ сканд баталгаажсан, нотолгоонд тулгуурласан AI тайлбар хадгалагдаагүй. Тайланд AI-аар шинэ олдвор нэмээгүй.");
  }

  addSection(doc, "Гар нягтлалт ба зөвлөмж");
  for (const recommendation of report.recommendations) addParagraph(doc, `- ${recommendation}`, { indent: 8 });

  addSection(doc, "Техникийн хязгаарлалт ба баталгаажаагүй хэсэг");
  for (const limitation of report.limitations) addParagraph(doc, `- ${limitation}`, { indent: 8 });
  addParagraph(doc, "Тайлан нь автомат ажиглалтын бүртгэл бөгөөд хууль зүйн дүгнэлт, зөрчил, авлигын нотолгоо биш.", { size: 8 });

  addPageNumbers(doc);
  return collectPdf(doc);
}
