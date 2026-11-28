import { UploadedDocumentInputError, isUploadedDocumentCategory, listUploadedDocuments, uploadAnalysisPdf, validateAnalysisPdfSize } from "@/lib/documents/document-analysis";
import {
  DOCUMENT_ANALYSIS_MULTIPART_MAX_BYTES,
  DOCUMENT_ANALYSIS_PDF_MAX_BYTES,
} from "@/lib/documents/document-analysis-limits";
import type { UploadedAnalysisDocument } from "@/types";

const MAX_MULTIPART_BYTES = DOCUMENT_ANALYSIS_MULTIPART_MAX_BYTES;
const NO_STORE = { "Cache-Control": "no-store" };

class MultipartRequestTooLargeError extends Error {
  constructor(readonly observedBytes: number) {
    super("Multipart request exceeds its size limit.");
  }
}

async function parseBoundedMultipart(request: Request): Promise<FormData> {
  if (!request.body) throw new Error("Multipart request body is missing.");

  let receivedBytes = 0;
  let exceededLimit = false;
  const boundedBody = request.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      receivedBytes += chunk.byteLength;
      if (receivedBytes > MAX_MULTIPART_BYTES) {
        exceededLimit = true;
        controller.error(new MultipartRequestTooLargeError(receivedBytes));
        return;
      }
      controller.enqueue(chunk);
    },
  }));

  try {
    return await new Response(boundedBody, { headers: request.headers }).formData();
  } catch (error) {
    if (exceededLimit) {
      throw error instanceof MultipartRequestTooLargeError
        ? error
        : new MultipartRequestTooLargeError(receivedBytes);
    }
    throw error;
  }
}

function documentSummary(document: UploadedAnalysisDocument) {
  const { pages, ...summary } = document;
  return {
    ...summary,
    textPreview: pages.map((page) => page.text).join("\n").slice(0, 320),
  };
}

export async function GET(): Promise<Response> {
  try {
    return Response.json({ documents: await listUploadedDocuments() }, { headers: NO_STORE });
  } catch (error) {
    console.error("Uploaded document list could not be read.", error);
    return Response.json({ error: "Баримтын жагсаалтыг уншиж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: Request): Promise<Response> {
  const rawContentLength = request.headers.get("content-length");
  const contentType = request.headers.get("content-type");
  const declaredLength = rawContentLength === null ? null : Number(rawContentLength);
  const requestDiagnostics = {
    contentType: contentType?.split(";", 1)[0] ?? null,
    contentLength: rawContentLength,
    configuredMaxMultipartBytes: MAX_MULTIPART_BYTES,
    configuredMaxPdfBytes: DOCUMENT_ANALYSIS_PDF_MAX_BYTES,
    routeHandlerReached: true,
  };
  console.info("Document analysis upload request received.", requestDiagnostics);

  if (declaredLength !== null && Number.isFinite(declaredLength) && declaredLength > MAX_MULTIPART_BYTES) {
    console.warn("Document analysis upload rejected by multipart request limit.", {
      ...requestDiagnostics,
      rejection: "multipart_request_too_large",
    });
    return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await parseBoundedMultipart(request);
  } catch (error) {
    if (error instanceof MultipartRequestTooLargeError) {
      console.warn("Document analysis upload rejected by streamed multipart request limit.", {
        ...requestDiagnostics,
        observedRequestBytes: error.observedBytes,
        rejection: "multipart_request_too_large",
      });
      return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413 });
    }
    return Response.json({ error: "PDF файлтай multipart хүсэлт шаардлагатай." }, { status: 400 });
  }
  const file = formData.get("file");
  const category = formData.get("category");
  if (typeof File === "undefined" || !(file instanceof File) || typeof category !== "string") {
    return Response.json({ error: "PDF файл болон баримтын төрөл шаардлагатай." }, { status: 400 });
  }
  try {
    validateAnalysisPdfSize(file.size);
  } catch (error) {
    if (!(error instanceof UploadedDocumentInputError)) throw error;
    console.warn("Document analysis upload rejected by PDF file limit.", {
      ...requestDiagnostics,
      observedPdfBytes: file.size,
      rejection: "pdf_file_too_large",
    });
    return Response.json({ error: error.message }, { status: error.status });
  }
  if (!isUploadedDocumentCategory(category)) {
    return Response.json({ error: "Баримтын төрөл буруу байна." }, { status: 400 });
  }

  try {
    const document = await uploadAnalysisPdf(file.name, category, new Uint8Array(await file.arrayBuffer()));
    return Response.json({ document: documentSummary(document) }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof UploadedDocumentInputError) {
      if (error.status === 413) {
        console.warn("Document analysis upload rejected by PDF processing limit.", {
          ...requestDiagnostics,
          rejection: "pdf_processing_size_limit",
        });
      }
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Uploaded PDF analysis failed.", error);
    return Response.json({ error: "Баримтын PDF файлыг хадгалж, задлаж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}
