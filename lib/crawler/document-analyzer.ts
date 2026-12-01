import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";
import { getDocument, GlobalWorkerOptions, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { parseExplicitDate, parseExplicitPublishedDate } from "@/lib/crawler/publication-date";
import { containsOnlyRepeatedShortPageText } from "@/lib/documents/pdf-page-text";
import type { ExtractedPdfPage, PdfAccessibilityResult } from "@/types";

const projectRequire = createRequire(path.join(process.cwd(), "package.json"));
GlobalWorkerOptions.workerSrc = pathToFileURL(
  projectRequire.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs"),
).href;

const PDF_PROCESSING_TIMEOUT_MS = 3_500;
const MAX_PDF_PAGES = 20;
const MAX_EXTRACTED_TEXT_LENGTH = 5_000;
const MAX_WORKBOOK_SHEETS = 20;
const MAX_WORKBOOK_ROWS = 500;
const MAX_WORKBOOK_CELLS = 10_000;
const MAX_WORKBOOK_PARSE_MS = 8_000;
const IMAGE_OPERATIONS = new Set<number>([
  OPS.paintImageXObject,
  OPS.paintImageXObjectRepeat,
  OPS.paintInlineImageXObject,
  OPS.paintInlineImageXObjectGroup,
  OPS.paintImageMaskXObject,
  OPS.paintImageMaskXObjectGroup,
  OPS.paintImageMaskXObjectRepeat,
]);

export type PdfAnalysis = PdfAccessibilityResult;

export interface PdfPagesExtraction {
  pages: ExtractedPdfPage[];
  pageCount: number;
  extractedPageCount: number;
  textLength: number;
  hasExtractableText: boolean;
  hasImages: boolean;
  likelyScanned: boolean;
  truncated: boolean;
  title?: string;
  publishedAt?: string;
  extractionError?: string;
}

export interface PdfPagesExtractionLimits {
  maxPages?: number;
  maxTextLength?: number;
  timeoutMs?: number;
}

export interface SpreadsheetAnalysis {
  textLength: number;
  textSnippet: string;
  sheetCount: number;
  truncated: boolean;
  publishedAt?: string;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : "PDF задлах тодорхойгүй алдаа.";
}

function failedAnalysis(error: unknown): PdfAnalysis {
  return {
    textLength: 0,
    textSnippet: "",
    hasExtractableText: false,
    hasImages: false,
    likelyScanned: false,
    pageCount: 0,
    scannedPages: 0,
    truncated: false,
    extractionError: describeError(error),
  };
}

export async function analyzePdf(data: Uint8Array): Promise<PdfAnalysis> {
  let loadingTask: ReturnType<typeof getDocument>;
  try {
    loadingTask = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  } catch (error) {
    return failedAnalysis(error);
  }
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let analysis: PdfAnalysis | undefined;

  try {
    const extraction = (async (): Promise<PdfAnalysis> => {
      const document = await loadingTask.promise;
      const pageCount = document.numPages;
      const scannedPages = Math.min(pageCount, MAX_PDF_PAGES);
      let textLength = 0;
      let textSnippet = "";

      for (let pageNumber = 1; pageNumber <= scannedPages; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const textContent = await page.getTextContent();
        for (const item of textContent.items) {
          if (!("str" in item)) continue;
          const value = item.str.trim();
          if (!value) continue;
          textLength += value.length + (textLength > 0 ? 1 : 0);
          if (textSnippet.length < MAX_EXTRACTED_TEXT_LENGTH) {
            textSnippet = `${textSnippet}${textSnippet ? " " : ""}${value}`.slice(0, MAX_EXTRACTED_TEXT_LENGTH);
          }
        }
      }

      let hasImages = false;
      if (textLength === 0 && pageCount <= MAX_PDF_PAGES) {
        for (let pageNumber = 1; pageNumber <= scannedPages; pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          const operatorList = await page.getOperatorList();
          if (operatorList.fnArray.some((operation) => IMAGE_OPERATIONS.has(operation))) {
            hasImages = true;
            break;
          }
        }
      }

      const metadata = await document.getMetadata();
      const info = metadata.info as Record<string, unknown>;
      const title = typeof info.Title === "string" ? info.Title.trim() || undefined : undefined;
      const publishedEntry = Object.entries(info).find(([key, value]) =>
        /^(published|publicationdate|datepublished)$/i.test(key) && typeof value === "string",
      );
      const metadataDate = publishedEntry ? parseExplicitDate(String(publishedEntry[1])) : undefined;
      const publishedAt = metadataDate ?? parseExplicitPublishedDate(textSnippet);

      return {
        textLength,
        textSnippet,
        hasExtractableText: textLength > 0,
        hasImages,
        likelyScanned: textLength === 0 && hasImages,
        pageCount,
        scannedPages,
        truncated: pageCount > MAX_PDF_PAGES,
        title,
        publishedAt,
      };
    })();

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        void loadingTask.destroy();
        reject(new Error(`PDF задлах хугацаа ${PDF_PROCESSING_TIMEOUT_MS} мс-ээс хэтэрлээ.`));
      }, PDF_PROCESSING_TIMEOUT_MS);
    });
    analysis = await Promise.race([extraction, timeoutPromise]);
  } catch (error) {
    analysis = failedAnalysis(error);
  } finally {
    if (timeout) clearTimeout(timeout);
    try {
      await loadingTask.destroy();
    } catch (error) {
      analysis = analysis
        ? { ...analysis, extractionError: analysis.extractionError ?? `PDF боловсруулах нөөцийг чөлөөлж чадсангүй: ${describeError(error)}` }
        : failedAnalysis(error);
    }
  }

  return analysis ?? failedAnalysis("PDF задлалтын үр дүн үүссэнгүй.");
}

function emptyPdfPagesExtraction(error?: unknown): PdfPagesExtraction {
  return {
    pages: [],
    pageCount: 0,
    extractedPageCount: 0,
    textLength: 0,
    hasExtractableText: false,
    hasImages: false,
    likelyScanned: false,
    truncated: false,
    ...(error === undefined ? {} : { extractionError: describeError(error) }),
  };
}

function extractPageText(items: unknown[]): { text: string; truncated: boolean } {
  const lines: string[] = [];
  let lineParts: string[] = [];
  let itemCount = 0;
  let truncated = false;

  for (const item of items) {
    if (typeof item !== "object" || item === null || !("str" in item) || typeof item.str !== "string") continue;
    itemCount += 1;
    if (itemCount > 20_000) {
      truncated = true;
      break;
    }
    if (item.str.trim()) lineParts.push(item.str);
    if ("hasEOL" in item && item.hasEOL === true) {
      if (lineParts.length > 0) lines.push(lineParts.join(" ").trim());
      lineParts = [];
    }
  }
  if (lineParts.length > 0) lines.push(lineParts.join(" ").trim());
  return { text: lines.join("\n").trim(), truncated };
}

export async function extractPdfPages(
  data: Uint8Array,
  limits: PdfPagesExtractionLimits = {},
): Promise<PdfPagesExtraction> {
  const maxPages = Math.max(1, Math.floor(limits.maxPages ?? MAX_PDF_PAGES));
  const maxTextLength = Math.max(1, Math.floor(limits.maxTextLength ?? 1_000_000));
  const timeoutMs = Math.max(1, Math.floor(limits.timeoutMs ?? PDF_PROCESSING_TIMEOUT_MS));
  let loadingTask: ReturnType<typeof getDocument>;
  try {
    loadingTask = getDocument({ data: new Uint8Array(data), verbosity: 0 });
  } catch (error) {
    return emptyPdfPagesExtraction(error);
  }

  let timeout: ReturnType<typeof setTimeout> | undefined;
  let result: PdfPagesExtraction | undefined;
  try {
    const extraction = (async (): Promise<PdfPagesExtraction> => {
      const document = await loadingTask.promise;
      const pageCount = document.numPages;
      const extractedPageCount = Math.min(pageCount, maxPages);
      const pages: ExtractedPdfPage[] = [];
      let textLength = 0;
      let storedTextLength = 0;
      let truncated = pageCount > maxPages;

      for (let pageNumber = 1; pageNumber <= extractedPageCount; pageNumber += 1) {
        const page = await document.getPage(pageNumber);
        const extracted = extractPageText((await page.getTextContent()).items);
        const remainingTextLength = Math.max(0, maxTextLength - storedTextLength);
        const text = extracted.text.slice(0, remainingTextLength);
        textLength += extracted.text.length;
        storedTextLength += text.length;
        if (text.length < extracted.text.length || extracted.truncated) truncated = true;
        pages.push({ pageNumber, text });
      }

      const repeatedBoilerplateOnly = containsOnlyRepeatedShortPageText(pages);
      let hasImages = false;
      if ((textLength === 0 || repeatedBoilerplateOnly) && pageCount <= maxPages) {
        for (let pageNumber = 1; pageNumber <= extractedPageCount; pageNumber += 1) {
          const page = await document.getPage(pageNumber);
          const operatorList = await page.getOperatorList();
          if (operatorList.fnArray.some((operation) => IMAGE_OPERATIONS.has(operation))) {
            hasImages = true;
            break;
          }
        }
      }

      const metadata = await document.getMetadata();
      const info = metadata.info as Record<string, unknown>;
      const title = typeof info.Title === "string" ? info.Title.trim() || undefined : undefined;
      const publishedAt = parseExplicitPublishedDate(pages.map((page) => page.text).join("\n").slice(0, 5_000));

      return {
        pages,
        pageCount,
        extractedPageCount,
        textLength,
        hasExtractableText: textLength > 0 && !repeatedBoilerplateOnly,
        hasImages,
        likelyScanned: repeatedBoilerplateOnly || (textLength === 0 && hasImages),
        truncated,
        title,
        publishedAt,
      };
    })();

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        void loadingTask.destroy();
        reject(new Error(`PDF задлах хугацаа ${timeoutMs} мс-ээс хэтэрлээ.`));
      }, timeoutMs);
    });
    result = await Promise.race([extraction, timeoutPromise]);
  } catch (error) {
    result = emptyPdfPagesExtraction(error);
  } finally {
    if (timeout) clearTimeout(timeout);
    try {
      await loadingTask.destroy();
    } catch (error) {
      result = result
        ? { ...result, extractionError: result.extractionError ?? `PDF боловсруулах нөөцийг чөлөөлж чадсангүй: ${describeError(error)}` }
        : emptyPdfPagesExtraction(error);
    }
  }

  return result ?? emptyPdfPagesExtraction("PDF задлалтын үр дүн үүссэнгүй.");
}

function isSpreadsheetAnalysis(value: unknown): value is SpreadsheetAnalysis {
  if (typeof value !== "object" || value === null) return false;
  const analysis = value as Partial<SpreadsheetAnalysis>;
  return typeof analysis.textLength === "number" &&
    typeof analysis.textSnippet === "string" &&
    typeof analysis.sheetCount === "number" &&
    typeof analysis.truncated === "boolean" &&
    (analysis.publishedAt === undefined || typeof analysis.publishedAt === "string");
}

function spreadsheetWorkerSource(): string {
  return `
    const { parentPort, workerData } = require("node:worker_threads");
    const XLSX = require("@e965/xlsx");
    const MAX_EXTRACTED_TEXT_LENGTH = ${MAX_EXTRACTED_TEXT_LENGTH};
    const MAX_WORKBOOK_SHEETS = ${MAX_WORKBOOK_SHEETS};
    const MAX_WORKBOOK_ROWS = ${MAX_WORKBOOK_ROWS};
    const MAX_WORKBOOK_CELLS = ${MAX_WORKBOOK_CELLS};
    const MAX_WORKBOOK_PARSE_MS = ${MAX_WORKBOOK_PARSE_MS};
    function parseSpreadsheetSync(data, extension) {
      const startedAt = Date.now();
      let workbook;
      if (extension === "csv") {
        let text;
        try {
          text = new TextDecoder("utf-8", { fatal: true }).decode(data);
        } catch {
          text = new TextDecoder("windows-1251").decode(data);
        }
        workbook = XLSX.read(text, {
          type: "string",
          raw: true,
          sheetRows: MAX_WORKBOOK_ROWS,
          cellFormula: false,
          cellHTML: false,
          cellStyles: false,
          cellText: false,
          WTF: false,
        });
      } else {
        workbook = XLSX.read(data, {
          type: "array",
          sheetRows: MAX_WORKBOOK_ROWS,
          cellFormula: false,
          cellHTML: false,
          cellStyles: false,
          cellText: false,
          WTF: false,
        });
      }

      if (Date.now() - startedAt > MAX_WORKBOOK_PARSE_MS) {
        throw new Error("Хүснэгт задлах хугацаа " + MAX_WORKBOOK_PARSE_MS + " мс-ээс хэтэрлээ.");
      }
      const sheetNames = workbook.SheetNames.slice(0, MAX_WORKBOOK_SHEETS);
      const excerpts = [];
      let textLength = 0;
      let excerptLength = 0;
      let visitedCells = 0;
      let truncated = workbook.SheetNames.length > MAX_WORKBOOK_SHEETS;
      for (const sheetName of sheetNames) {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet || typeof sheet["!ref"] !== "string") continue;
        const range = XLSX.utils.decode_range(sheet["!ref"]);
        const endRow = Math.min(range.e.r, range.s.r + MAX_WORKBOOK_ROWS - 1);
        const endColumn = Math.min(range.e.c, range.s.c + MAX_WORKBOOK_CELLS - 1);
        if (endRow < range.e.r || endColumn < range.e.c) truncated = true;
        for (let row = range.s.r; row <= endRow; row += 1) {
          for (let column = range.s.c; column <= endColumn; column += 1) {
            visitedCells += 1;
            if (visitedCells > MAX_WORKBOOK_CELLS) {
              truncated = true;
              break;
            }
            const cell = sheet[XLSX.utils.encode_cell({ r: row, c: column })];
            const rawValue = cell && (cell.w ?? cell.v);
            const value = typeof rawValue === "string" ? rawValue.trim() : String(rawValue ?? "").trim();
            if (!value) continue;
            textLength += value.length + (textLength > 0 ? 1 : 0);
            if (excerptLength < MAX_EXTRACTED_TEXT_LENGTH) {
              excerpts.push(value);
              excerptLength += value.length + (excerptLength > 0 ? 1 : 0);
            }
          }
          if (visitedCells > MAX_WORKBOOK_CELLS) break;
        }
        if (visitedCells >= MAX_WORKBOOK_CELLS) {
          truncated = true;
          break;
        }
      }
      if (Date.now() - startedAt > MAX_WORKBOOK_PARSE_MS) {
        throw new Error("Хүснэгт задлах хугацаа " + MAX_WORKBOOK_PARSE_MS + " мс-ээс хэтэрлээ.");
      }
      return {
        textLength,
        textSnippet: excerpts.join(" ").slice(0, MAX_EXTRACTED_TEXT_LENGTH),
        sheetCount: workbook.SheetNames.length,
        truncated,
      };
    }
    try {
      parentPort.postMessage({ result: parseSpreadsheetSync(new Uint8Array(workerData.data), workerData.extension) });
    } catch (error) {
      parentPort.postMessage({ error: error instanceof Error ? error.message : "Хүснэгт задлах тодорхойгүй алдаа." });
    }
  `;
}

export function analyzeSpreadsheet(
  data: Uint8Array,
  extension: "csv" | "xls" | "xlsx",
): Promise<SpreadsheetAnalysis> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(spreadsheetWorkerSource(), {
      eval: true,
      workerData: { data, extension },
    });
    let settled = false;
    const finish = (error?: Error, analysis?: SpreadsheetAnalysis): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else if (analysis) resolve(analysis);
      else reject(new Error("Хүснэгт задлалтын үр дүн үүссэнгүй."));
    };
    const timeout = setTimeout(() => {
      void worker.terminate();
      finish(new Error(`Хүснэгт задлах хугацаа ${MAX_WORKBOOK_PARSE_MS} мс-ээс хэтэрлээ.`));
    }, MAX_WORKBOOK_PARSE_MS);

    worker.once("message", (message: unknown) => {
      if (typeof message !== "object" || message === null) {
        finish(new Error("Хүснэгт задлагчийн хариу буруу байна."));
        return;
      }
      if ("error" in message && typeof message.error === "string") {
        finish(new Error(message.error));
        return;
      }
      if ("result" in message && isSpreadsheetAnalysis(message.result)) {
        finish(undefined, {
          ...message.result,
          publishedAt: parseExplicitPublishedDate(message.result.textSnippet),
        });
        return;
      }
      finish(new Error("Хүснэгт задлагчийн хариуг шалгаж чадсангүй."));
    });
    worker.once("error", (error: Error) => finish(error));
    worker.once("exit", (code: number) => {
      if (code !== 0) finish(new Error(`Хүснэгт задлагч ажиллах явцад ${code} кодоор дууслаа.`));
      else if (!settled) finish(new Error("Хүснэгт задлагч үр дүн буцаалгүй дууслаа."));
    });
  });
}

export const documentAnalyzerLimits = {
  processingTimeoutMs: PDF_PROCESSING_TIMEOUT_MS,
  maxPages: MAX_PDF_PAGES,
  maxExtractedTextLength: MAX_EXTRACTED_TEXT_LENGTH,
  maxWorkbookSheets: MAX_WORKBOOK_SHEETS,
  maxWorkbookRows: MAX_WORKBOOK_ROWS,
  maxWorkbookCells: MAX_WORKBOOK_CELLS,
  maxWorkbookParseMs: MAX_WORKBOOK_PARSE_MS,
};
