import { executeAndPersistContractAnalysis } from "@/lib/ai/contract-analyzer";
import { configureAiProvider } from "@/lib/ai/configuration";
import { buildPreflightContractAnalysisReport, prepareContractLegalAnalysis } from "@/lib/documents/contract-analysis";
import { parseExplicitDate } from "@/lib/crawler/publication-date";
import { importLegalLibrarySeeds } from "@/lib/documents/legal-library";
import {
  persistContractLegalAnalysisReport,
  readContractLegalAnalysisReports,
  readLegalLibraryData,
  readUploadedAnalysisDocuments,
} from "@/lib/crawler/storage";

const MAX_REQUEST_BYTES = 16 * 1024;
const NO_STORE = { "Cache-Control": "no-store" };
const analysisInProgress = new Set<string>();

function providerUnavailableMessage(reason: "disabled" | "missing_api_key" | "unsupported_provider"): string {
  if (reason === "missing_api_key") return "Gemini API тохиргоо хийгдээгүй байна. Серверийн орчинд GEMINI_API_KEY тохируулна уу.";
  if (reason === "unsupported_provider") return "AI_PROVIDER тохиргоог дэмжихгүй байна.";
  return "AI тайлбарыг тохиргоогоор идэвхгүй болгосон байна.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function GET(request: Request): Promise<Response> {
  const documentId = new URL(request.url).searchParams.get("documentId")?.trim();
  if (documentId && documentId.length > 120) {
    return Response.json({ error: "documentId параметрийг зөв оруулна уу." }, { status: 400, headers: NO_STORE });
  }
  try {
    const reports = await readContractLegalAnalysisReports();
    return Response.json({
      reports: documentId
        ? reports.filter((report) => report.uploadedDocumentId === documentId)
        : reports,
    }, { headers: NO_STORE });
  } catch (error) {
    console.error("Contract analysis reports could not be read.", error);
    return Response.json({ error: "Гэрээний шинжилгээний тайланг уншиж чадсангүй." }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: Request): Promise<Response> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_REQUEST_BYTES) {
    return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413, headers: NO_STORE });
  }

  let payload: unknown;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_REQUEST_BYTES) {
      return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413, headers: NO_STORE });
    }
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "JSON хүсэлтийн бие шаардлагатай." }, { status: 400, headers: NO_STORE });
  }
  if (!isRecord(payload) || typeof payload.documentId !== "string" || !payload.documentId.trim() || payload.documentId.length > 120) {
    return Response.json({ error: "documentId талбарыг зөв оруулна уу." }, { status: 400, headers: NO_STORE });
  }

  const documentId = payload.documentId.trim();
  const rawConfirmedDate = payload.confirmedSigningDate;
  const confirmedDateChecked = payload.confirmedDateChecked === true;
  if (
    (rawConfirmedDate !== undefined && typeof rawConfirmedDate !== "string") ||
    (confirmedDateChecked && typeof rawConfirmedDate !== "string") ||
    (typeof rawConfirmedDate === "string" && (
      !/^\d{4}-\d{2}-\d{2}$/u.test(rawConfirmedDate) ||
      !parseExplicitDate(rawConfirmedDate) ||
      !confirmedDateChecked
    ))
  ) {
    return Response.json({
      error: "Гарын үсэг зурсан огноог оруулсан бол эх гэрээнээс шалгасныг баталгаажуулна уу.",
      code: "CONTRACT_DATE_CONFIRMATION_REQUIRED",
      status: "not_called",
      aiCalled: false,
    }, { status: 400, headers: NO_STORE });
  }
  const confirmedSigningDate = typeof rawConfirmedDate === "string" ? rawConfirmedDate : undefined;
  if (analysisInProgress.has(documentId)) {
    return Response.json({ error: "Энэ гэрээний AI шинжилгээ боловсруулагдаж байна. Түр хүлээнэ үү." }, { status: 409, headers: NO_STORE });
  }
  analysisInProgress.add(documentId);

  try {
    await importLegalLibrarySeeds();
    const [documents, legalLibrary] = await Promise.all([
      readUploadedAnalysisDocuments(),
      readLegalLibraryData(),
    ]);
    const document = documents.find((item) => item.id === documentId);
    if (!document) {
      return Response.json({ error: "Шинжлэх гэрээний баримт олдсонгүй." }, { status: 404, headers: NO_STORE });
    }

    const preparation = prepareContractLegalAnalysis(
      document,
      legalLibrary.documents,
      legalLibrary.provisions,
      { confirmedSigningDate },
    );
    if (preparation.status !== "ready") {
      const report = buildPreflightContractAnalysisReport(document, preparation);
      await persistContractLegalAnalysisReport(report);
      return Response.json({ status: preparation.status, aiCalled: false, report }, {
        status: 201,
        headers: NO_STORE,
      });
    }

    const configuration = configureAiProvider();
    if (!configuration.available) {
      const report = buildPreflightContractAnalysisReport(
        document,
        preparation,
        new Date(),
        providerUnavailableMessage(configuration.reason),
      );
      await persistContractLegalAnalysisReport(report);
      return Response.json({
        error: providerUnavailableMessage(configuration.reason),
        code: "AI_NOT_CONFIGURED",
        status: "not_called",
        aiCalled: false,
        report,
      }, { status: 503, headers: NO_STORE });
    }

    const execution = await executeAndPersistContractAnalysis(
      document,
      preparation,
      configuration.provider,
      persistContractLegalAnalysisReport,
    );
    if (execution.status === "not_called") {
      const report = buildPreflightContractAnalysisReport(
        document,
        preparation,
        new Date(),
        execution.message,
      );
      await persistContractLegalAnalysisReport(report);
      return Response.json({ status: "not_called", aiCalled: false, report }, {
        status: 201,
        headers: NO_STORE,
      });
    }
    if (execution.status === "completed") {
      return Response.json({ status: execution.report.status, aiCalled: true, report: execution.report }, {
        status: 201,
        headers: NO_STORE,
      });
    }
    if (execution.status === "invalid_response") {
      return Response.json({ error: execution.message, code: execution.code, aiCalled: true }, { status: 502, headers: NO_STORE });
    }
    return Response.json({
      error: execution.message,
      code: execution.code,
      aiCalled: true,
    }, { status: execution.httpStatus, headers: NO_STORE });
  } catch (error) {
    console.error("Contract legal analysis request failed.", {
      errorName: error instanceof Error ? error.name : typeof error,
      message: "Analysis details suppressed.",
    });
    return Response.json({ error: "Гэрээний шинжилгээ боловсруулах эсвэл хадгалах үед алдаа гарлаа.", code: "CONTRACT_ANALYSIS_FAILED" }, {
      status: 500,
      headers: NO_STORE,
    });
  } finally {
    analysisInProgress.delete(documentId);
  }
}
