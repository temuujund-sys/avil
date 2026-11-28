import { readContractLegalAnalysisReports } from "@/lib/crawler/storage";
import { generateContractAnalysisPdf } from "@/lib/reports/pdf-generator";

export async function GET(request: Request): Promise<Response> {
  const analysisId = new URL(request.url).searchParams.get("analysisId")?.trim();
  if (!analysisId || analysisId.length > 120) {
    return Response.json({ error: "analysisId параметр шаардлагатай." }, { status: 400 });
  }
  try {
    const reports = await readContractLegalAnalysisReports();
    const report = reports.find((item) => item.id === analysisId);
    if (!report) return Response.json({ error: "Гэрээний шинжилгээний тайлан олдсонгүй." }, { status: 404 });

    const pdf = await generateContractAnalysisPdf(report);
    const safeId = report.id.replace(/[^a-zA-Z0-9_-]/gu, "");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="contract-analysis-${safeId}.pdf"`,
        "Content-Length": String(pdf.byteLength),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Contract analysis PDF could not be generated.", {
      errorName: error instanceof Error ? error.name : typeof error,
      message: "Report details suppressed.",
    });
    return Response.json({ error: "Гэрээний шинжилгээний PDF тайлан үүсгэж чадсангүй." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
