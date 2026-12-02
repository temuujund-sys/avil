import { executeAiAnalysis } from "@/lib/ai/analyzer";
import { configureAiProvider } from "@/lib/ai/configuration";
import { buildAiAnalysisInput } from "@/lib/ai/context";
import {
  persistAiAnalysis,
  readAiAnalyses,
  readLegalRequirements,
  readOrganizations,
  readScanData,
} from "@/lib/crawler/storage";

const MAX_REQUEST_BYTES = 16 * 1024;
const analysisInProgress = new Set<string>();

function providerUnavailableMessage(reason: "disabled" | "missing_api_key" | "unsupported_provider"): string {
  if (reason === "missing_api_key") return "Gemini API тохиргоо хийгдээгүй байна. Серверийн орчинд GEMINI_API_KEY тохируулна уу.";
  if (reason === "unsupported_provider") return "AI_PROVIDER тохиргоог дэмжихгүй байна.";
  return "AI тайлбарыг тохиргоогоор идэвхгүй болгосон байна.";
}

export async function GET(request: Request): Promise<Response> {
  const scanId = new URL(request.url).searchParams.get("scanId")?.trim();
  if (!scanId || scanId.length > 120) {
    return Response.json({ error: "scanId параметрийг зөв оруулна уу." }, { status: 400 });
  }

  try {
    const data = await readScanData();
    const scan = data.scans.find((item) => item.id === scanId);
    if (!scan) return Response.json({ error: "Скан олдсонгүй." }, { status: 404 });

    const analyses = await readAiAnalyses();
    const analysis = analyses.find((item) => item.scanId === scanId) ?? null;
    const hasEvidence = data.evidence.some((item) => item.scanId === scanId) ||
      data.complianceIssues.some((item) => item.scanId === scanId);
    const configuration = configureAiProvider();
    const message = analysis
      ? undefined
      : hasEvidence
        ? configuration.available ? undefined : providerUnavailableMessage(configuration.reason)
        : "Энэ сканд AI-аар тайлбарлах нотолгоо бүртгэгдээгүй. AI нь ажиглалт, эрсдэл зохиохгүй.";

    return Response.json({
      analysis,
      available: configuration.available,
      hasEvidence,
      message,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("AI тайлбарын төлөвийг уншиж чадсангүй.", error);
    return Response.json({ error: "AI тайлбарын төлөвийг уншиж чадсангүй." }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_REQUEST_BYTES) {
    return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413 });
  }

  let payload: unknown;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_REQUEST_BYTES) {
      return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413 });
    }
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "JSON хүсэлтийн бие шаардлагатай." }, { status: 400 });
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    !("scanId" in payload) ||
    typeof payload.scanId !== "string" ||
    payload.scanId.trim().length === 0 ||
    payload.scanId.length > 120
  ) {
    return Response.json({ error: "scanId талбарыг зөв оруулна уу." }, { status: 400 });
  }

  const scanId = payload.scanId.trim();
  if (analysisInProgress.has(scanId)) {
    return Response.json({ error: "Энэ сканд AI тайлбар боловсруулж байна. Түр хүлээнэ үү." }, { status: 409 });
  }

  analysisInProgress.add(scanId);
  try {
    const [data, existingAnalyses, organizations, legalRequirements] = await Promise.all([
      readScanData(),
      readAiAnalyses(),
      readOrganizations(),
      readLegalRequirements(),
    ]);
    const scan = data.scans.find((item) => item.id === scanId);
    if (!scan) return Response.json({ error: "Скан олдсонгүй." }, { status: 404 });

    const existing = existingAnalyses.find((item) => item.scanId === scanId);
    if (existing) {
      return Response.json({ status: "completed", analysis: existing }, { headers: { "Cache-Control": "no-store" } });
    }

    const organization = organizations.find((item) => item.id === scan.organizationId);
    if (!organization) return Response.json({ error: "Скантай холбоотой байгууллага олдсонгүй." }, { status: 404 });

    const findings = data.findings.filter((item) => item.scanId === scanId);
    const evidence = data.evidence.filter((item) => item.scanId === scanId);
    const complianceIssues = data.complianceIssues.filter((item) => item.scanId === scanId);
    const input = buildAiAnalysisInput(organization, scan, findings, evidence, complianceIssues, legalRequirements);
    if (input.evidence.length === 0) {
      return Response.json({
        status: "no_evidence",
        message: "Энэ сканд AI-аар тайлбарлах нотолгоо бүртгэгдээгүй. AI нь ажиглалт, эрсдэл зохиохгүй.",
      }, { headers: { "Cache-Control": "no-store" } });
    }

    const configuration = configureAiProvider();
    if (!configuration.available) {
      return Response.json({
        error: providerUnavailableMessage(configuration.reason),
        code: "AI_NOT_CONFIGURED",
      }, { status: 503 });
    }

    const execution = await executeAiAnalysis(input, configuration.provider);
    if (execution.status === "invalid_response") {
      return Response.json({ error: execution.message, code: "AI_INVALID_RESPONSE" }, { status: 502 });
    }
    if (execution.status === "provider_error") {
      return Response.json({
        error: execution.message,
        code: execution.code,
      }, { status: execution.httpStatus, headers: { "Cache-Control": "no-store" } });
    }
    if (execution.status === "no_evidence") {
      return Response.json(execution, { headers: { "Cache-Control": "no-store" } });
    }

    await persistAiAnalysis(execution.analysis);
    return Response.json({
      status: "completed",
      analysis: execution.analysis,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("AI тайлбар үүсгэхэд алдаа гарлаа.", error);
    return Response.json({ error: "AI тайлбар боловсруулах эсвэл хадгалах үед алдаа гарлаа.", code: "AI_ANALYSIS_FAILED" }, { status: 500 });
  } finally {
    analysisInProgress.delete(scanId);
  }
}
