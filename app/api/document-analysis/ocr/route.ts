import { readUploadedAnalysisDocuments } from "@/lib/crawler/storage";
import { summarizeUploadedDocument } from "@/lib/documents/document-analysis";
import { runLocalPdfOcr, type LocalOcrProgress } from "@/lib/documents/local-pdf-ocr";
import type { UploadedAnalysisDocumentSummary } from "@/types";

// export const runtime = "nodejs";
export const maxDuration = 900;

const NO_STORE = { "Cache-Control": "no-store, no-transform" };
const activeOcrDocuments = new Set<string>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function encodeEvent(
  controller: ReadableStreamDefaultController<Uint8Array>,
  event: Record<string, unknown>,
): void {
  controller.enqueue(new TextEncoder().encode(`${JSON.stringify(event)}\n`));
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "JSON хүсэлтийн бие шаардлагатай." }, { status: 400, headers: NO_STORE });
  }
  if (!isRecord(payload) || typeof payload.documentId !== "string" ||
    !payload.documentId.trim() || payload.documentId.length > 120) {
    return Response.json({ error: "documentId талбарыг зөв оруулна уу." }, { status: 400, headers: NO_STORE });
  }

  const documentId = payload.documentId.trim();
  if (activeOcrDocuments.has(documentId)) {
    return Response.json({ error: "Энэ баримтын OCR боловсруулалт аль хэдийн явагдаж байна." }, { status: 409, headers: NO_STORE });
  }
  try {
    const documents = await readUploadedAnalysisDocuments();
    if (!documents.some((document) => document.id === documentId)) {
      return Response.json({ error: "OCR хийх баримт олдсонгүй." }, { status: 404, headers: NO_STORE });
    }
  } catch (error) {
    console.error("OCR document lookup failed.", error);
    return Response.json({ error: "Баримтын жагсаалтыг уншиж чадсангүй." }, { status: 500, headers: NO_STORE });
  }

  activeOcrDocuments.add(documentId);
  let disconnected = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: Record<string, unknown>): void => {
        if (disconnected) return;
        try {
          encodeEvent(controller, event);
        } catch {
          disconnected = true;
        }
      };
      const forwardProgress = (progress: LocalOcrProgress): void => {
        send({ type: "progress", ...progress });
      };

      void runLocalPdfOcr(documentId, forwardProgress)
        .then((document) => {
          const summary: UploadedAnalysisDocumentSummary = summarizeUploadedDocument(document);
          send({ type: "complete", document: summary });
        })
        .catch((error: unknown) => {
          console.error("Local PDF OCR failed.", {
            documentId,
            errorName: error instanceof Error ? error.name : typeof error,
            message: error instanceof Error ? error.message : "Unknown OCR error",
          });
          send({ type: "error", error: "Локал OCR боловсруулахад алдаа гарлаа. PDF-ийн эх файлыг шалгана уу." });
        })
        .finally(() => {
          activeOcrDocuments.delete(documentId);
          if (!disconnected) controller.close();
        });
    },
    cancel() {
      disconnected = true;
    },
  });

  return new Response(stream, {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
