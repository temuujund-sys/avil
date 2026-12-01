import { createRequire } from "node:module";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createCanvas, DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import { createWorker } from "tesseract.js";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import { extractDocumentFacts } from "@/lib/documents/fact-extractor";
import { getPageTextForAnalysis, shouldOcrPdfPage } from "@/lib/documents/pdf-page-text";
import {
  readUploadedAnalysisDocuments,
  updateUploadedAnalysisDocument,
} from "@/lib/crawler/storage";
import type { ExtractedPdfPage, UploadedAnalysisDocument } from "@/types";

const projectRequire = createRequire(path.join(process.cwd(), "package.json"));
GlobalWorkerOptions.workerSrc = pathToFileURL(
  projectRequire.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs"),
).href;

const PDF_UPLOAD_DIRECTORY = path.join(process.cwd(), "data", "uploads");
const OCR_RENDER_SCALE = 2;
const OCR_CONFIDENCE_REVIEW_THRESHOLD = 65;
const MIN_OCR_TEXT_CHARACTERS = 40;
const MAX_OCR_TEXT_LENGTH = 1_000_000;

type PdfDocument = Awaited<ReturnType<typeof getDocument>["promise"]>;

export interface LocalOcrProgress {
  stage: "loading_model" | "processing_page" | "page_complete";
  processedPages: number;
  totalPages: number;
  pageNumber?: number;
  pageStatus?: NonNullable<ExtractedPdfPage["ocrStatus"]>;
  confidence?: number;
  ocrText?: string;
}

function normalizeOcrText(value: string): string {
  return value
    .replace(/\r\n?/gu, "\n")
    .replace(/[ \t]+/gu, " ")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

export function classifyOcrResult(
  text: string,
  confidence: number,
): NonNullable<ExtractedPdfPage["ocrStatus"]> {
  if (text.trim().length < MIN_OCR_TEXT_CHARACTERS) return "failed";
  return confidence >= OCR_CONFIDENCE_REVIEW_THRESHOLD ? "success" : "needs_review";
}

async function getLocalLanguageModelDirectory(): Promise<string> {
  const modelDirectory = path.join(os.tmpdir(), "transparency-gap-ai-tessdata");
  await mkdir(modelDirectory, { recursive: true });

  for (const language of ["eng", "mon"]) {
    const packageRoot = path.dirname(projectRequire.resolve(`@tesseract.js-data/${language}`));
    const source = path.join(packageRoot, "4.0.0", `${language}.traineddata.gz`);
    const target = path.join(modelDirectory, `${language}.traineddata.gz`);
    await copyFile(source, target);
  }

  return modelDirectory;
}

function installCanvasGlobals(): void {
  Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
}

async function renderPageToPng(pdf: PdfDocument, pageNumber: number): Promise<Buffer> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: OCR_RENDER_SCALE });
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
  const context = canvas.getContext("2d");
  await page.render({
    canvas: canvas as unknown as HTMLCanvasElement,
    canvasContext: context as unknown as CanvasRenderingContext2D,
    viewport,
  }).promise;
  return canvas.toBuffer("image/png");
}

function getAnalysisPages(pages: ExtractedPdfPage[]): ExtractedPdfPage[] {
  return pages.map((page) => ({
    ...page,
    text: getPageTextForAnalysis(page),
  }));
}

function getFinalExtractionStatus(
  document: UploadedAnalysisDocument,
  pages: ExtractedPdfPage[],
): UploadedAnalysisDocument["extractionStatus"] {
  const hasUsableText = pages.some((page) =>
    getPageTextForAnalysis(page).length >= MIN_OCR_TEXT_CHARACTERS,
  );
  if (!hasUsableText) return "unreadable";
  if (pages.length < document.pageCount || pages.some((page) => page.ocrStatus === "failed")) {
    return "incomplete";
  }
  return "parsed";
}

async function updateDocument(
  documentId: string,
  update: (document: UploadedAnalysisDocument) => UploadedAnalysisDocument,
): Promise<UploadedAnalysisDocument> {
  const document = await updateUploadedAnalysisDocument(documentId, update);
  if (!document) throw new Error("OCR хийх баримт хадгалах сангаас олдсонгүй.");
  return document;
}

export async function runLocalPdfOcr(
  documentId: string,
  onProgress: (progress: LocalOcrProgress) => void,
): Promise<UploadedAnalysisDocument> {
  const documents = await readUploadedAnalysisDocuments();
  const originalDocument = documents.find((item) => item.id === documentId);
  if (!originalDocument) throw new Error("OCR хийх баримт олдсонгүй.");

  const targetPageNumbers = new Set(
    originalDocument.pages
      .filter((page) => shouldOcrPdfPage(page, originalDocument.pages))
      .map((page) => page.pageNumber),
  );
  if (targetPageNumbers.size === 0) return originalDocument;

  let document = await updateDocument(documentId, (current) => ({
    ...current,
    pages: current.pages.map((page) => targetPageNumbers.has(page.pageNumber)
      ? { ...page, ocrStatus: "pending", ocrError: undefined }
      : { ...page, ocrStatus: page.ocrStatus ?? "skipped" }),
  }));

  onProgress({
    stage: "loading_model",
    processedPages: 0,
    totalPages: targetPageNumbers.size,
  });

  const storedPath = path.join(PDF_UPLOAD_DIRECTORY, path.basename(document.storedFileName));
  let loadingTask: ReturnType<typeof getDocument> | undefined;
  let pdf: PdfDocument | undefined;
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let processedPages = 0;
  let totalOcrCharacters = document.pages.reduce(
    (total, page) => total + (page.ocrText?.length ?? 0),
    0,
  );

  try {
    installCanvasGlobals();
    const pdfBytes = await readFile(storedPath);
    loadingTask = getDocument({ data: new Uint8Array(pdfBytes), verbosity: 0 });
    pdf = await loadingTask.promise;
    if (pdf.numPages !== document.pageCount) {
      throw new Error("OCR хийх үеийн PDF хуудасны тоо хадгалсан мэдээлэлтэй таарсангүй.");
    }

    const langPath = await getLocalLanguageModelDirectory();
    worker = await createWorker("mon+eng", undefined, {
      langPath,
      gzip: true,
      cacheMethod: "none",
    });
    await worker.setParameters({
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });

    for (const pageNumber of targetPageNumbers) {
      document = await updateDocument(documentId, (current) => ({
        ...current,
        pages: current.pages.map((page) => page.pageNumber === pageNumber
          ? { ...page, ocrStatus: "processing", ocrError: undefined }
          : page),
      }));
      onProgress({
        stage: "processing_page",
        processedPages,
        totalPages: targetPageNumbers.size,
        pageNumber,
        pageStatus: "processing",
      });

      try {
        const image = await renderPageToPng(pdf, pageNumber);
        const result = await worker.recognize(image);
        const recognizedText = normalizeOcrText(result.data.text);
        const remainingCharacters = Math.max(0, MAX_OCR_TEXT_LENGTH - totalOcrCharacters);
        const ocrText = recognizedText.slice(0, remainingCharacters);
        const wasTruncated = ocrText.length < recognizedText.length;
        totalOcrCharacters += ocrText.length;
        const pageStatus = wasTruncated
          ? "needs_review"
          : classifyOcrResult(ocrText, result.data.confidence);

        document = await updateDocument(documentId, (current) => ({
          ...current,
          pages: current.pages.map((page) => page.pageNumber === pageNumber
            ? {
                ...page,
                ocrText,
                ocrConfidence: result.data.confidence,
                ocrStatus: pageStatus,
                ...(pageStatus === "failed" ? { ocrError: "Энэ хуудсаас хангалттай текст таньсангүй." } : {}),
                ...(wasTruncated ? { ocrError: "Нийт OCR текстийн хязгаарт багтаан таньсан текстийг таслав." } : {}),
              }
            : page),
        }));
        processedPages += 1;
        onProgress({
          stage: "page_complete",
          processedPages,
          totalPages: targetPageNumbers.size,
          pageNumber,
          pageStatus,
          confidence: result.data.confidence,
          ocrText,
        });
      } catch (error) {
        console.warn("Local OCR failed for a PDF page.", {
          documentId,
          pageNumber,
          message: error instanceof Error ? error.message : "Unknown OCR error",
        });
        document = await updateDocument(documentId, (current) => ({
          ...current,
          pages: current.pages.map((page) => page.pageNumber === pageNumber
            ? {
                ...page,
                ocrStatus: "failed",
                ocrError: "Хуудсыг OCR-оор уншихад алдаа гарлаа.",
              }
            : page),
        }));
        processedPages += 1;
        onProgress({
          stage: "page_complete",
          processedPages,
          totalPages: targetPageNumbers.size,
          pageNumber,
          pageStatus: "failed",
        });
      }
    }
  } catch (error) {
    document = await updateDocument(documentId, (current) => {
      const pages: ExtractedPdfPage[] = current.pages.map((page) => page.ocrStatus === "pending" || page.ocrStatus === "processing"
        ? {
            ...page,
            ocrStatus: "failed",
            ocrError: "OCR хөдөлгүүр эсвэл PDF хуудсыг боловсруулах үед алдаа гарлаа.",
          }
        : page);
      return {
        ...current,
        pages,
        extractionStatus: getFinalExtractionStatus(current, pages),
        extractionError: "Локал OCR боловсруулахад алдаа гарлаа. OCR тэмдэглэгээтэй хуудсуудыг эх PDF-тэй тулгана уу.",
      };
    });
    throw error;
  } finally {
    try {
      await worker?.terminate();
    } finally {
      await loadingTask?.destroy();
    }
  }

  document = await updateDocument(documentId, (current) => {
    const pages = current.pages.map((page) => ({
      ...page,
      ocrStatus: page.ocrStatus ?? "skipped" as const,
    }));
    const failedPages = pages.filter((page) => page.ocrStatus === "failed").length;
    return {
      ...current,
      pages,
      facts: extractDocumentFacts(getAnalysisPages(pages)),
      extractionStatus: getFinalExtractionStatus(current, pages),
      extractionError: failedPages > 0
        ? `${failedPages} хуудасны OCR амжилтгүй. Эх PDF-тэй тулган нягтална уу.`
        : undefined,
    };
  });

  return document;
}
