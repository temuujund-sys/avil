import {
  readAiAnalyses,
  readLegalRequirements,
  readOrganizations,
  readScanData,
} from "@/lib/crawler/storage";
import { buildInformationRequestDraft, buildScanReport } from "@/lib/reports/report-builder";
import { generateReportPdf } from "@/lib/reports/pdf-generator";

export async function GET(request: Request): Promise<Response> {
  const searchParams = new URL(request.url).searchParams;
  const scanId = searchParams.get("scanId")?.trim();
  const format = searchParams.get("format") ?? "json";

  if (!scanId || scanId.length > 120) {
    return Response.json({ error: "scanId параметрийг зөв оруулна уу." }, { status: 400 });
  }
  if (format !== "json" && format !== "pdf") {
    return Response.json({ error: "Тайлангийн формат дэмжигдэхгүй байна." }, { status: 400 });
  }

  try {
    const [data, analyses, organizations, legalRequirements] = await Promise.all([
      readScanData(),
      readAiAnalyses(),
      readOrganizations(),
      readLegalRequirements(),
    ]);
    const scan = data.scans.find((item) => item.id === scanId);
    if (!scan) return Response.json({ error: "Скан олдсонгүй." }, { status: 404 });

    const organization = organizations.find((item) => item.id === scan.organizationId);
    if (!organization) return Response.json({ error: "Скантай холбоотой байгууллага олдсонгүй." }, { status: 404 });

    const report = buildScanReport({
      organization,
      scan,
      findings: data.findings,
      evidence: data.evidence,
      complianceIssues: data.complianceIssues,
      requirements: legalRequirements,
      aiAnalysis: analyses.find((item) => item.scanId === scan.id),
    });

    if (format === "pdf") {
      const pdf = await generateReportPdf(report);
      const safeId = scan.id.replace(/[^a-zA-Z0-9_-]/g, "");
      return new Response(new Uint8Array(pdf), {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="transparency-report-${safeId}.pdf"`,
          "Content-Length": String(pdf.byteLength),
        },
      });
    }

    return Response.json({
      report,
      informationRequestDraft: buildInformationRequestDraft(report),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Сканын тайлан боловсруулахад алдаа гарлаа.", error);
    return Response.json({ error: "Сканын тайлан боловсруулах эсвэл PDF үүсгэхэд алдаа гарлаа." }, { status: 500 });
  }
}
