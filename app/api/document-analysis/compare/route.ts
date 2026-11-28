import { buildLegalComparisonReport } from "@/lib/documents/legal-comparison";
import {
  persistLegalComparisonReport,
  readLegalComparisonReports,
  readLegalLibraryData,
  readUploadedAnalysisDocuments,
} from "@/lib/crawler/storage";
import type { LegalComparisonReport } from "@/types";

const NO_STORE = { "Cache-Control": "no-store" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: Request): Promise<Response> {
  try {
    const documentId = new URL(request.url).searchParams.get("documentId");
    const reports = await readLegalComparisonReports();
    return Response.json({
      reports: documentId ? reports.filter((report) => report.uploadedDocumentId === documentId) : reports,
    }, { headers: NO_STORE });
  } catch (error) {
    console.error("Document comparison reports could not be read.", error);
    return Response.json({ error: "Харьцуулалтын тайлангуудыг уншиж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "JSON хүсэлтийн бие шаардлагатай." }, { status: 400, headers: NO_STORE });
  }
  if (!isRecord(payload) || typeof payload.documentId !== "string" || !payload.documentId.trim()) {
    return Response.json({ error: "Баримтын ID шаардлагатай." }, { status: 400, headers: NO_STORE });
  }

  try {
    const [documents, legalLibrary] = await Promise.all([
      readUploadedAnalysisDocuments(),
      readLegalLibraryData(),
    ]);
    const document = documents.find((item) => item.id === payload.documentId);
    if (!document) {
      return Response.json({ error: "Шинжлэх баримт олдсонгүй." }, { status: 404, headers: NO_STORE });
    }

    const report: LegalComparisonReport = buildLegalComparisonReport(
      document,
      legalLibrary.documents,
      legalLibrary.provisions,
    );
    await persistLegalComparisonReport(report);
    return Response.json({ report }, { status: 201, headers: NO_STORE });
  } catch (error) {
    console.error("Legal document comparison failed.", error);
    return Response.json({ error: "Баримтыг хуулийн сантай харьцуулж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}
