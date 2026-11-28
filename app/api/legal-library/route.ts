import { LegalDocumentInputError, importLegalLibrarySeeds, listLegalLibraryDocuments, searchLegalProvisions, updateLegalDocumentMetadata, uploadLegalPdf } from "@/lib/documents/legal-library";
import { readLegalLibraryData } from "@/lib/crawler/storage";
import type { LegalLibraryDocument, LegalVerificationStatus } from "@/types";

const MAX_MULTIPART_BYTES = 21 * 1024 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };

function documentSummary(document: LegalLibraryDocument) {
  const { pages, ...summary } = document;
  return {
    ...summary,
    textPreview: pages.map((page) => page.text).join("\n").slice(0, 280),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nullableText(value: unknown): string | null | undefined {
  if (value === null || typeof value === "string") return value;
  return undefined;
}

function formText(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function isLegalVerificationStatus(value: unknown): value is LegalVerificationStatus {
  return value === "verified" || value === "requires_review" || value === "needs_review" || value === "unverified";
}

export async function GET(request: Request): Promise<Response> {
  try {
    await importLegalLibrarySeeds();
    const url = new URL(request.url);
    const documentId = url.searchParams.get("documentId") ?? undefined;
    const query = url.searchParams.get("q") ?? "";
    const [documents, provisions, data] = await Promise.all([
      listLegalLibraryDocuments(),
      searchLegalProvisions(query, documentId),
      readLegalLibraryData(),
    ]);
    const documentById = new Map(data.documents.map((document) => [document.id, document]));
    const counts = {
      laws: data.documents.filter((document) => document.documentType === "law").length,
      provisions: data.provisions.length,
      verifiedLaws: data.documents.filter((document) => document.documentType === "law" && document.verificationStatus === "verified").length,
      needsReviewLaws: data.documents.filter((document) => document.documentType === "law" && document.verificationStatus === "needs_review").length,
      verifiedProvisions: data.provisions.filter((provision) =>
        (provision.verificationStatus ?? documentById.get(provision.legalDocumentId)?.verificationStatus) === "verified",
      ).length,
      needsReviewProvisions: data.provisions.filter((provision) =>
        (provision.verificationStatus ?? documentById.get(provision.legalDocumentId)?.verificationStatus) === "needs_review",
      ).length,
    };
    return Response.json({ documents, provisions, counts }, { headers: NO_STORE });
  } catch (error) {
    console.error("Legal PDF library could not be read.", error);
    return Response.json({ error: "Хуулийн санг уншиж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: Request): Promise<Response> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_MULTIPART_BYTES) {
    return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json({ error: "PDF файлтай multipart хүсэлт шаардлагатай." }, { status: 400 });
  }
  const file = formData.get("file");
  if (typeof File === "undefined" || !(file instanceof File)) {
    return Response.json({ error: "PDF файл шаардлагатай." }, { status: 400 });
  }
  if (file.size > MAX_MULTIPART_BYTES) {
    return Response.json({ error: "PDF файл 20 MB хэмжээнээс их байна." }, { status: 413 });
  }

  try {
    const document = await uploadLegalPdf(file.name, new Uint8Array(await file.arrayBuffer()), {
      title: formText(formData, "title"),
      documentType: formText(formData, "documentType"),
      effectiveDate: formText(formData, "effectiveDate") || null,
      replacementDate: formText(formData, "replacementDate") || null,
      sourceUrl: formText(formData, "sourceUrl") || null,
    });
    return Response.json({ document: documentSummary(document) }, { status: 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof LegalDocumentInputError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Legal PDF upload failed.", error);
    return Response.json({ error: "Хуулийн PDF файлыг хадгалж, задлаж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}

export async function PATCH(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "JSON хүсэлтийн бие шаардлагатай." }, { status: 400 });
  }
  if (!isRecord(payload)) return Response.json({ error: "Хуулийн баримтын мэдээлэл буруу байна." }, { status: 400 });

  const effectiveDate = nullableText(payload.effectiveDate);
  const replacementDate = nullableText(payload.replacementDate);
  const sourceUrl = nullableText(payload.sourceUrl);
  if (
    typeof payload.documentId !== "string" ||
    typeof payload.title !== "string" ||
    typeof payload.documentType !== "string" ||
    effectiveDate === undefined ||
    replacementDate === undefined ||
    sourceUrl === undefined ||
    !isLegalVerificationStatus(payload.verificationStatus) ||
    typeof payload.verificationNote !== "string"
  ) {
    return Response.json({ error: "Хуулийн баримтын талбарууд буруу байна." }, { status: 400 });
  }

  try {
    const document = await updateLegalDocumentMetadata({
      documentId: payload.documentId,
      title: payload.title,
      documentType: payload.documentType,
      effectiveDate,
      replacementDate,
      sourceUrl,
      verificationStatus: payload.verificationStatus,
      verificationNote: payload.verificationNote,
    });
    return Response.json({ document: documentSummary(document) }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof LegalDocumentInputError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Legal PDF metadata update failed.", error);
    return Response.json({ error: "Хуулийн баримтын мэдээллийг хадгалж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}
