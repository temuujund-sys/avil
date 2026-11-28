import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import PDFDocument from "pdfkit";
import { test } from "node:test";
import {
  DOCUMENT_ANALYSIS_MULTIPART_MAX_BYTES,
  DOCUMENT_ANALYSIS_PDF_MAX_BYTES,
} from "@/lib/documents/document-analysis-limits";

const apiBaseUrl = process.env.DOCUMENT_ANALYSIS_API_URL;
const dataDirectory = path.join(process.cwd(), "data");
const documentsPath = path.join(dataDirectory, "uploaded-documents.json");
const uploadDirectory = path.join(dataDirectory, "uploads");
const projectRequire = createRequire(path.join(process.cwd(), "package.json"));
const mongolianFont = projectRequire.resolve("@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createSmallPdf(): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ autoFirstPage: false, margin: 48 });
    const chunks: Buffer[] = [];
    pdf.on("data", (chunk: Buffer) => chunks.push(chunk));
    pdf.once("error", reject);
    pdf.once("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    pdf.registerFont("Mongolian", mongolianFont);
    pdf.addPage();
    pdf.font("Mongolian").fontSize(12).text("Туршилтын гэрээ. Төлбөрийн нөхцөл: хугацаанд төлнө.");
    pdf.end();
  });
}

async function createPaddedValidPdf(targetSize: number): Promise<Uint8Array> {
  const base = Buffer.from(await createSmallPdf());
  const eofMarker = Buffer.from("%%EOF");
  const eofIndex = base.lastIndexOf(eofMarker);
  if (eofIndex < 0) throw new Error("Generated test PDF has no EOF marker.");

  const commentLength = targetSize - base.byteLength;
  if (commentLength < 2) throw new Error("Target PDF size must exceed the generated PDF size.");
  const comment = Buffer.alloc(commentLength, 0x78);
  comment[0] = 0x25;
  comment[comment.byteLength - 1] = 0x0a;
  return new Uint8Array(Buffer.concat([
    base.subarray(0, eofIndex),
    comment,
    base.subarray(eofIndex),
  ]));
}

async function uploadPdfAndClean(pdf: Uint8Array, fileName: string): Promise<void> {
  if (!apiBaseUrl) throw new Error("DOCUMENT_ANALYSIS_API_URL is required for this integration test.");
  let originalDocumentStore: string | null = null;
  try {
    originalDocumentStore = await readFile(documentsPath, "utf8");
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }

  let createdDocumentId: string | undefined;
  let storedFileName: string | undefined;
  try {
    const form = new FormData();
    const pdfBuffer = new ArrayBuffer(pdf.byteLength);
    new Uint8Array(pdfBuffer).set(pdf);
    form.set("file", new Blob([pdfBuffer], { type: "application/pdf" }), fileName);
    form.set("category", "contract");

    const response = await fetch(new URL("/api/document-analysis", apiBaseUrl), {
      method: "POST",
      body: form,
    });
    const payload: unknown = await response.json();
    assert.equal(response.status, 201, `Upload failed with HTTP ${response.status}: ${JSON.stringify(payload)}`);
    assert.ok(isRecord(payload) && isRecord(payload.document));
    const document = payload.document;
    assert.equal(typeof document.id, "string");
    assert.equal(typeof document.storedFileName, "string");
    assert.equal(typeof document.fileSizeBytes, "number");
    createdDocumentId = String(document.id);
    storedFileName = String(document.storedFileName);
    assert.ok(Number(document.fileSizeBytes) > 0);
    assert.equal(Number(document.fileSizeBytes), pdf.byteLength);
    assert.ok(Number(document.pageCount) >= 1, JSON.stringify({
      pageCount: document.pageCount,
      extractionStatus: document.extractionStatus,
      extractionError: document.extractionError,
    }));
    assert.equal(document.extractionStatus, "parsed");
  } finally {
    if (createdDocumentId && storedFileName) {
      const currentDocuments = JSON.parse(await readFile(documentsPath, "utf8")) as Array<{ id: string }>;
      const remainingDocuments = currentDocuments.filter((document) => document.id !== createdDocumentId);
      if (originalDocumentStore === null && remainingDocuments.length === 0) {
        await rm(documentsPath, { force: true });
      } else {
        const temporaryPath = `${documentsPath}.${process.pid}.upload-test.tmp`;
        await writeFile(temporaryPath, `${JSON.stringify(remainingDocuments, null, 2)}\n`, "utf8");
        await rename(temporaryPath, documentsPath);
      }
      await rm(path.join(uploadDirectory, storedFileName), { force: true });
    }
  }
}

test("uploads a generated PDF through the local document-analysis API", {
  skip: apiBaseUrl ? false : "Set DOCUMENT_ANALYSIS_API_URL to a running local Next.js server.",
}, async () => {
  await uploadPdfAndClean(await createSmallPdf(), "local-api-upload-test.pdf");
});

test("uploads and parses a valid 30 MiB PDF through the local API", {
  skip: apiBaseUrl ? false : "Set DOCUMENT_ANALYSIS_API_URL to a running local Next.js server.",
}, async () => {
  await uploadPdfAndClean(
    await createPaddedValidPdf(30 * 1024 * 1024),
    "local-api-30-mib-upload-test.pdf",
  );
});

test("the local API reports oversized PDF rejection from the route handler", {
  skip: apiBaseUrl ? false : "Set DOCUMENT_ANALYSIS_API_URL to a running local Next.js server.",
}, async () => {
  if (!apiBaseUrl) throw new Error("DOCUMENT_ANALYSIS_API_URL is required for this integration test.");
  const bytes = new Uint8Array(DOCUMENT_ANALYSIS_PDF_MAX_BYTES + 1);
  bytes.set(new TextEncoder().encode("%PDF-"));
  const arrayBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayBuffer).set(bytes);
  const form = new FormData();
  form.set("file", new Blob([arrayBuffer], { type: "application/pdf" }), "oversized-upload-test.pdf");
  form.set("category", "contract");

  const response = await fetch(new URL("/api/document-analysis", apiBaseUrl), {
    method: "POST",
    body: form,
  });
  const payload: unknown = await response.json();
  assert.equal(response.status, 413);
  assert.ok(isRecord(payload) && typeof payload.error === "string");
  assert.match(payload.error, /50 MiB/u);
});

test("the local API rejects multipart requests larger than 52 MiB", {
  skip: apiBaseUrl ? false : "Set DOCUMENT_ANALYSIS_API_URL to a running local Next.js server.",
}, async () => {
  if (!apiBaseUrl) throw new Error("DOCUMENT_ANALYSIS_API_URL is required for this integration test.");
  const bytes = new Uint8Array(DOCUMENT_ANALYSIS_MULTIPART_MAX_BYTES + 1);
  bytes.set(new TextEncoder().encode("%PDF-"));
  const arrayBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayBuffer).set(bytes);
  const form = new FormData();
  form.set("file", new Blob([arrayBuffer], { type: "application/pdf" }), "oversized-multipart-test.pdf");
  form.set("category", "contract");

  const response = await fetch(new URL("/api/document-analysis", apiBaseUrl), {
    method: "POST",
    body: form,
  });
  const payload: unknown = await response.json();
  assert.equal(response.status, 413);
  assert.ok(isRecord(payload) && typeof payload.error === "string");
  assert.equal(payload.error, "Хүсэлтийн хэмжээ хэтэрсэн.");
});
