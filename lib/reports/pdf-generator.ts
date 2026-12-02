import { createRequire } from "node:module";
import path from "node:path";
import PDFDocument from "pdfkit";
import {
  complianceClassificationLabels,
  complianceIssueTypeLabels,
  complianceSeverityLabels,
  findingStatusLabels,
} from "@/lib/data";
import type { ContractLegalAnalysisReport, ScanReport } from "@/types";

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

const CONTRACT_FACT_LABELS: Record<ContractLegalAnalysisReport["extracted_facts"][number]["type"], string> = {
  party: "Гэрээлэгч тал",
  contract_number: "Гэрээний дугаар",
  registration_number: "Бүртгэлийн дугаар",
  signing_date: "Байгуулсан огноо",
  effective_date: "Хүчин төгөлдөр огноо",
  expiry_date: "Дуусах огноо",
  contract_duration: "Гэрээний хугацаа",
  relevant_date: "Холбогдох огноо",
  amount: "Гэрээний дүн",
  obligation: "Үүрэг",
  payment_condition: "Төлбөрийн нөхцөл",
  delivery_schedule: "Хүргэлт, гүйцэтгэл",
  penalty: "Алданги, торгууль",
  liability: "Хариуцлага",
  termination: "Цуцлалт",
  extension: "Хугацаа сунгалт",
  approval: "Зөвшөөрөл, баталгаа",
  supporting_document: "Дэмжих баримт",
  amendment: "Нэмэлт, өөрчлөлт",
};

const CONTRACT_STATUS_LABELS: Record<ContractLegalAnalysisReport["status"], string> = {
  completed: "Шинжилгээ дууссан",
  not_called: "Gemini дуудагдаагүй",
  possible_risk: "Болзошгүй эрсдэл",
  potential_legal_violation: "Хүний эрх зүйн нягтлал шаардлагатай",
  insufficient_evidence: "Нотолгоо хангалтгүй",
  unverified: "Баталгаажаагүй",
  no_issue_identified: "Энэ хүрээнд асуудал илрээгүй",
};

const CONTRACT_RISK_LABELS: Record<ContractLegalAnalysisReport["findings"][number]["risk_level"], string> = {
  low: "Бага",
  medium: "Дунд",
  high: "Өндөр",
};

const CONTRACT_FINDING_STATUS_LABELS: Record<ContractLegalAnalysisReport["findings"][number]["finding_status"], string> = {
  possible_risk: "Болзошгүй эрсдэл",
  potential_legal_violation: "Хүний эрх зүйн нягтлал шаардлагатай",
  insufficient_evidence: "Нотолгоо хангалтгүй",
  unverified: "Баталгаажаагүй",
  no_issue_identified: "Энэ хүрээнд асуудал илрээгүй",
};

const CONTRACT_CONTENT_RISK_CATEGORY_LABELS: Record<
  NonNullable<ContractLegalAnalysisReport["content_risks"]>[number]["risk_category"],
  string
> = {
  duration_delivery_mismatch: "Гэрээний хугацаа ба хүргэлтийн хуваарь",
  payment_ambiguity: "Төлбөрийн нөхцөл",
  price_change_unclear: "Үнийн өөрчлөлт",
  extension_or_approval_unclear: "Сунгалт, зөвшөөрөл",
  termination_unclear: "Гэрээ цуцлах нөхцөл",
  liability_or_penalty_unclear: "Хариуцлага, алданги",
  acceptance_delivery_unclear: "Хүргэлт, хүлээн авалт",
  unbalanced_obligations: "Талуудын үүргийн тэнцвэр",
  amendment_inconsistency: "Нэмэлт гэрээний өөрчлөлт",
  supporting_documents_missing: "Дэмжих баримт",
  conflicting_clauses: "Заалтуудын зөрүү",
  conflict_of_interest_indicators: "Ашиг сонирхлын зөрчлийн шалгах сэжүүр",
  unusual_financial_arrangement: "Ер бусын санхүүгийн зохицуулалт",
  integrity_risk_indicators: "Шударга байдлын эрсдэлийн шалгах сэжүүр",
  other: "Бусад нөхцөл",
};

export async function generateContractAnalysisPdf(report: ContractLegalAnalysisReport): Promise<Buffer> {
  const doc = new PDFDocument({
    size: "A4",
    bufferPages: true,
    margins: { top: 46, right: 48, bottom: 46, left: 48 },
    info: {
      Title: `Гэрээний эрх зүйн шинжилгээ - ${report.document_title}`,
      Author: "Transparency Gap AI",
      CreationDate: new Date(report.createdAt),
    },
  });
  doc.registerFont("NotoRegular", REGULAR_FONT);
  doc.registerFont("NotoBold", BOLD_FONT);
  doc.font("NotoRegular").fillColor("#1c2b3d");

  drawText(doc, "TRANSPARENCY GAP AI", { fontName: "NotoBold", fontSize: 18 });
  doc.moveDown(0.2);
  drawText(doc, "Гэрээний эрх зүйн AI шинжилгээ", { fontName: "NotoBold", fontSize: 15 });
  addParagraph(doc, `Тайлан үүсгэсэн: ${formatDate(report.createdAt)}`, { size: 8 });

  addSection(doc, "Гэрээний тойм");
  addParagraph(doc, `Гэрээ: ${report.document_title}`);
  addParagraph(doc, `Эх PDF: ${report.original_file_name} | Хуудас: ${report.page_count}`);
  addParagraph(doc, `Ерөнхий төлөв: ${CONTRACT_STATUS_LABELS[report.status]}`);
  addParagraph(doc, `Шинжилгээний үйлчилгээ: ${report.provider}`);
  addParagraph(doc, `Gemini дуудагдсан эсэх: ${report.ai_called ?? report.provider !== "not_called" ? "тийм" : "үгүй"}`);
  if (report.not_called_reason) addParagraph(doc, `Дуудагдаагүй шалтгаан: ${report.not_called_reason}`);
  for (const date of report.event_dates) {
    addParagraph(doc, `${date.fact_type === "signing_date" ? "Байгуулсан" : "Хүчин төгөлдөр болсон"} огноо: ${date.date} | Хуудас ${date.page_number} | ${date.exact_text}`, { size: 8 });
  }
  if (report.confirmed_signing_date) {
    addParagraph(doc, `Хэрэглэгч баталгаажуулсан гарын үсгийн огноо: ${report.confirmed_signing_date.date} | Эх: user_confirmed. PDF-ээс ялгасан огноо тусад нь хадгалагдсан.`, { size: 8 });
  }

  addSection(doc, "PDF-ээс ялгасан баримтууд");
  if (report.extracted_facts.length === 0) {
    addParagraph(doc, "Баталгаажуулж болох баримтын талбар автоматаар ялгараагүй.");
  }
  for (const fact of report.extracted_facts) {
    addParagraph(doc, `${CONTRACT_FACT_LABELS[fact.type]} (хуудас ${fact.pageNumber}): ${fact.exactText}`, { size: 8 });
  }

  addSection(doc, "A. Гэрээний агуулгын ажиглалт");
  if (!report.content_observations?.length) {
    addParagraph(doc, "Хуудастай эх эшлэлд тулгуурласан агуулгын ажиглалт үүсээгүй.");
  }
  for (const observation of report.content_observations ?? []) {
    addParagraph(doc, `${observation.title} | Итгэлцэл: ${observation.confidence}`);
    addParagraph(doc, observation.observation);
    addParagraph(doc, `Гэрээний яг эшлэл (хуудас ${observation.contract_page}): ${observation.contract_quote}`, { size: 8 });
  }

  addSection(doc, "B. Болзошгүй эрсдэл — шалгах сэжүүр болохоос зөрчлийн дүгнэлт биш");
  if (!report.content_risks?.length) {
    addParagraph(doc, "Эх PDF-ийн эшлэлээр баталгаажсан агуулгын эрсдэл үүсээгүй. Энэ нь гэрээнд асуудал байхгүй гэсэн баталгаа биш.");
  }
  for (const risk of report.content_risks ?? []) {
    addSection(doc, `${CONTRACT_RISK_LABELS[risk.risk_level]} эрсдэл · ${risk.finding_title}`);
    addParagraph(doc, `Төрөл: ${CONTRACT_CONTENT_RISK_CATEGORY_LABELS[risk.risk_category]} | Төлөв: Болзошгүй эрсдэл | Итгэлцэл: ${risk.confidence}`, { size: 8 });
    addParagraph(doc, risk.explanation);
    for (const evidence of risk.contract_evidence) {
      addParagraph(doc, `Гэрээний заалт: ${evidence.clause_number ?? "эх эшлэлд дугаар тусгагдаагүй"} | Хуудас ${evidence.page_number}: ${evidence.exact_text}`, { size: 8 });
    }
    addParagraph(doc, `Шалгах шаардлагатай баримт: ${risk.required_additional_evidence.join("; ") || "Тодорхойлоогүй."}`);
  }

  addSection(doc, "C. Хуультай холбоотой эрсдэл");
  if (report.findings.length === 0) {
    addParagraph(doc, "Хадгалсан, хамааралтай хуулийн заалттай холбосон эрсдэл үүсээгүй. Энэ нь гэрээний агуулгын асуудал байхгүй гэсэн баталгаа биш.");
  }
  const orderedFindings = [...report.findings].sort((left, right) =>
    ["high", "medium", "low"].indexOf(left.risk_level) - ["high", "medium", "low"].indexOf(right.risk_level),
  );
  for (const finding of orderedFindings) {
    addSection(doc, `${CONTRACT_RISK_LABELS[finding.risk_level]} эрсдэл · ${finding.finding_title}`);
    addParagraph(doc, `Төлөв: ${CONTRACT_FINDING_STATUS_LABELS[finding.finding_status]} | Итгэлцэл: ${finding.confidence} | Хүний нягтлал шаардлагатай: тийм`, { size: 8 });
    addParagraph(doc, "Эрсдэлийн төрөл: Хуультай харьцуулах шаардлагатай.", { size: 8 });
    addParagraph(doc, `Тайлбар: ${finding.explanation}`);
    addParagraph(doc, `Гэрээний яг эшлэл (хуудас ${finding.contract_page}): ${finding.contract_quote}`);
    addParagraph(doc, `Хууль: ${finding.law_name}, ${finding.article_number}-р зүйл. Баталгаажуулалт: ${finding.legal_verification_status}; хувилбар: ${finding.legal_version ?? "тодорхойгүй"}; хүчинтэй хугацаа: ${formatDate(finding.legal_effective_from ?? undefined)}–${formatDate(finding.legal_effective_to ?? undefined)}; үйл явдлын огноо: ${formatDate(finding.applicable_event_date ?? undefined)}; хуулийн PDF хуудас: ${finding.legal_page ?? "тодорхойгүй"}.`);
    addParagraph(doc, `Яг хуулийн эх: ${finding.exact_legal_text}`);
    addParagraph(doc, `Legalinfo эх сурвалж: ${finding.legal_source_url}`, { link: finding.legal_source_url, size: 8 });
    if (finding.legal_notes) addParagraph(doc, `Эх сурвалжийн тэмдэглэл: ${finding.legal_notes}`, { size: 8 });
    addParagraph(doc, `Харьцуулалтын тайлбар: ${finding.legal_comparison_explanation}`);
    addParagraph(doc, `Нэмэлтээр шаардагдах нотолгоо: ${finding.required_additional_evidence.join("; ") || "Тодорхойлоогүй."}`);
  }

  addSection(doc, "D. Нотолгоо дутуу асуудал");
  for (const item of report.missing_evidence) addParagraph(doc, `- ${item}`, { indent: 8 });

  addSection(doc, "E. Шалгах шаардлагатай баримт, алхам");
  const requiredChecks = [...new Set([
    ...(report.content_risks ?? []).flatMap((risk) => risk.required_additional_evidence),
    ...report.findings.flatMap((finding) => finding.required_additional_evidence),
    ...report.verification_steps,
  ])];
  for (const item of requiredChecks) addParagraph(doc, `- ${item}`, { indent: 8 });

  addSection(doc, "Хязгаарлалт");
  for (const item of report.limitations) addParagraph(doc, `- ${item}`, { indent: 8 });
  addParagraph(doc, "Энэ нь хүний эрх зүйн хяналт шаардсан туслах шинжилгээ бөгөөд хууль зүйн эцсийн дүгнэлт, зөрчил, авлигын нотолгоо биш.", { size: 8 });

  addPageNumbers(doc);
  return collectPdf(doc);
}
