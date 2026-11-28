import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  LegalLibraryDocument,
  LegalVerificationStatus,
} from "@/types";
import { extractPdfPages } from "@/lib/crawler/document-analyzer";
import { indexLegalProvisions } from "@/lib/documents/legal-provision-indexer";
import { getDocumentExtractionStatus } from "@/lib/documents/pdf-status";
import {
  persistLegalLibraryDocument,
  persistLegalLibrarySeedRecords,
  readLegalLibraryData,
  updateLegalLibraryDocument,
  type LegalLibraryData,
} from "@/lib/crawler/storage";
import { parseExplicitDate } from "@/lib/crawler/publication-date";
import {
  LEGAL_LIBRARY_SEED_DOCUMENTS,
  LEGAL_LIBRARY_SEED_PROVISIONS,
} from "@/lib/documents/legal-library-seed";

export const LEGAL_PDF_UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
const PDF_UPLOAD_DIRECTORY = path.join(process.cwd(), "data", "uploads");

export class LegalDocumentInputError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "LegalDocumentInputError";
    this.status = status;
  }
}

export interface LegalDocumentUploadMetadata {
  title: string;
  documentType: string;
  effectiveDate: string | null;
  replacementDate: string | null;
  sourceUrl: string | null;
}

export interface LegalDocumentMetadataUpdate {
  documentId: string;
  title: string;
  documentType: string;
  effectiveDate: string | null;
  replacementDate: string | null;
  sourceUrl: string | null;
  verificationStatus: LegalVerificationStatus;
  verificationNote: string;
}

export async function importLegalLibrarySeeds(
  read: () => Promise<LegalLibraryData> = readLegalLibraryData,
  persist: (documents: LegalLibraryDocument[], provisions: LegalLibraryData["provisions"]) => Promise<void> = persistLegalLibrarySeedRecords,
): Promise<void> {
  const data = await read();
  const documentIds = new Set(data.documents.map((document) => document.id));
  const provisionIds = new Set(data.provisions.map((provision) => provision.id));
  const documentsToImport = LEGAL_LIBRARY_SEED_DOCUMENTS.filter((document) => !documentIds.has(document.id));
  const provisionsToImport = LEGAL_LIBRARY_SEED_PROVISIONS.filter((provision) => !provisionIds.has(provision.id));
  if (documentsToImport.length === 0 && provisionsToImport.length === 0) return;
  await persist(documentsToImport, provisionsToImport);
}

function normalizedDate(value: string | null): string | null {
  if (value === null || value.trim() === "") return null;
  const parsed = parseExplicitDate(value);
  if (!parsed) throw new LegalDocumentInputError("Огноог YYYY-MM-DD хэлбэрээр оруулна уу.");
  return parsed;
}

function normalizedSourceUrl(value: string | null): string | null {
  if (value === null || value.trim() === "") return null;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new LegalDocumentInputError("Эх сурвалжийн URL буруу байна.");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new LegalDocumentInputError("Эх сурвалжийн URL зөвхөн HTTP эсвэл HTTPS байх ёстой.");
  }
  return value.trim();
}

function requiredText(value: string, label: string, maxLength: number): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new LegalDocumentInputError(`${label} шаардлагатай бөгөөд ${maxLength} тэмдэгтээс уртгүй байна.`);
  }
  return normalized;
}

export function sanitizeOriginalFileName(value: string): string {
  return value.replace(/[\\/\0]/gu, "_").trim().slice(0, 180) || "uploaded.pdf";
}

export async function listLegalLibraryDocuments() {
  const data = await readLegalLibraryData();
  const provisionCounts = new Map<string, number>();
  for (const provision of data.provisions) {
    provisionCounts.set(provision.legalDocumentId, (provisionCounts.get(provision.legalDocumentId) ?? 0) + 1);
  }
  return data.documents.map(({ pages, ...document }) => ({
    ...document,
    textPreview: pages.map((page) => page.text).join("\n").slice(0, 280),
    provisionCount: provisionCounts.get(document.id) ?? 0,
  }));
}

export async function searchLegalProvisions(query: string, documentId?: string) {
  const data = await readLegalLibraryData();
  const normalizedQuery = query.trim().toLocaleLowerCase("mn");
  return data.provisions
    .filter((provision) => {
      if (documentId && provision.legalDocumentId !== documentId) return false;
      if (!normalizedQuery) return Boolean(documentId);
      return provision.sourceText.toLocaleLowerCase("mn").includes(normalizedQuery) ||
        (provision.heading?.toLocaleLowerCase("mn").includes(normalizedQuery) ?? false) ||
        (provision.articleNumber?.includes(normalizedQuery) ?? false);
    })
    .slice(0, 200);
}

export async function uploadLegalPdf(
  originalFileName: string,
  bytes: Uint8Array,
  metadata: LegalDocumentUploadMetadata,
): Promise<LegalLibraryDocument> {
  if (bytes.byteLength === 0 || bytes.byteLength > LEGAL_PDF_UPLOAD_MAX_BYTES) {
    throw new LegalDocumentInputError("PDF файл хоосон эсвэл 20 MB хэмжээнээс их байна.", 413);
  }
  if (Buffer.from(bytes.subarray(0, 5)).toString("ascii") !== "%PDF-") {
    throw new LegalDocumentInputError("Оруулсан файл PDF форматтай биш байна.", 415);
  }

  const submittedTitle = metadata.title.trim();
  if (submittedTitle.length > 200) {
    throw new LegalDocumentInputError("Баримтын нэр 200 тэмдэгтээс уртгүй байна.");
  }
  const documentType = requiredText(metadata.documentType, "Баримтын төрөл", 80);
  const effectiveDate = normalizedDate(metadata.effectiveDate);
  const replacementDate = normalizedDate(metadata.replacementDate);
  const sourceUrl = normalizedSourceUrl(metadata.sourceUrl);
  const id = randomUUID();
  const storedFileName = `${id}.pdf`;
  const storedFilePath = path.join(PDF_UPLOAD_DIRECTORY, storedFileName);
  const extraction = await extractPdfPages(bytes, {
    maxPages: 100,
    maxTextLength: 1_000_000,
    timeoutMs: 20_000,
  });
  const extractionStatus = getDocumentExtractionStatus(extraction);
  const extractedTitle = extraction.title?.slice(0, 200);
  const document: LegalLibraryDocument = {
    id,
    title: submittedTitle || extractedTitle || sanitizeOriginalFileName(originalFileName).replace(/\.pdf$/iu, ""),
    documentType,
    recordOrigin: "uploaded_pdf",
    version: null,
    effectiveDate,
    replacementDate,
    sourceUrl,
    verificationStatus: "unverified",
    verificationNote: "Хуулийн эх сурвалж болон мөрдөх хугацааг хүний нягтлалаар баталгаажуулна.",
    originalFileName: sanitizeOriginalFileName(originalFileName),
    storedFileName,
    fileSizeBytes: bytes.byteLength,
    uploadedAt: new Date().toISOString(),
    pageCount: extraction.pageCount,
    extractedPageCount: extraction.extractedPageCount,
    extractionStatus,
    ...(extraction.extractionError ? { extractionError: extraction.extractionError } : {}),
    pages: extraction.pages,
  };
  const provisions = indexLegalProvisions(id, extraction.pages);

  await mkdir(PDF_UPLOAD_DIRECTORY, { recursive: true });
  await writeFile(storedFilePath, bytes, { flag: "wx" });
  try {
    await persistLegalLibraryDocument(document, provisions);
  } catch (error) {
    try {
      await rm(storedFilePath, { force: true });
    } catch (cleanupError) {
      console.error("Failed to clean up an unregistered legal PDF.", cleanupError);
    }
    throw error;
  }
  return document;
}

export async function updateLegalDocumentMetadata(
  update: LegalDocumentMetadataUpdate,
): Promise<LegalLibraryDocument> {
  if (!["verified", "requires_review", "needs_review", "unverified"].includes(update.verificationStatus)) {
    throw new LegalDocumentInputError("Баталгаажуулалтын төлөв буруу байна.");
  }
  const title = requiredText(update.title, "Баримтын нэр", 200);
  const documentType = requiredText(update.documentType, "Баримтын төрөл", 80);
  const effectiveDate = normalizedDate(update.effectiveDate);
  const replacementDate = normalizedDate(update.replacementDate);
  const sourceUrl = normalizedSourceUrl(update.sourceUrl);
  const verificationNote = update.verificationNote.trim().slice(0, 500);
  const document = await updateLegalLibraryDocument(update.documentId, (existing) => ({
    ...existing,
    title,
    documentType,
    effectiveDate,
    replacementDate,
    sourceUrl,
    verificationStatus: update.verificationStatus,
    verificationNote,
  }));
  if (!document) throw new LegalDocumentInputError("Хуулийн баримт бичиг олдсонгүй.", 404);
  return document;
}
