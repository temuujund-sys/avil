import {
  readAvailabilityData,
  readLegalFrameworkData,
  readLegalRequirements,
  readOrganizations,
  readScanData,
} from "@/lib/crawler/storage";
import { buildComparisonData } from "@/lib/pilot/comparison-service";
import type { ComparisonReport } from "@/types";

export async function GET(): Promise<Response> {
  try {
    const [scanData, availability, organizations, requirements, framework] = await Promise.all([
      readScanData(),
      readAvailabilityData(),
      readOrganizations(),
      readLegalRequirements(),
      readLegalFrameworkData(),
    ]);
    const pilotOrganizations = organizations.filter((organization) => organization.isPilot);
    const comparison = buildComparisonData({
      organizations: pilotOrganizations,
      requirements,
      scans: scanData.scans,
      findings: scanData.findings,
      evidence: scanData.evidence,
      availability,
      dimensions: framework.dimensions,
    });
    const limitations = [
      "Энэ харьцуулалт нь зөвхөн хадгалсан скан болон эх сурвалжийн хүрээнд хийгдсэн; бүтэн сайт хамрагдсан гэж үзэхгүй.",
      "Мэдээлэл илрээгүй нь дангаараа хууль зөрчсөн эсвэл авлигын нотолгоо биш.",
      "Холбогдох эрх зүйн үндэслэлийг баталгаажуулах шаардлагатай.",
      ...comparison.institutions.flatMap((institution) =>
        institution.findings.flatMap((finding) => finding.coverageLimitations),
      ),
    ];
    const report: ComparisonReport = {
      generatedAt: comparison.generatedAt,
      legalFramework: framework.documents,
      dimensions: framework.dimensions,
      institutions: comparison.institutions,
      limitations: Array.from(new Set(limitations)),
    };
    const json = JSON.stringify(report, null, 2);
    return new Response(json, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="transparency-comparison-report.json"',
      },
    });
  } catch (error) {
    console.error("Нэгдсэн харьцуулалтын тайлан боловсруулахад алдаа гарлаа.", error);
    return Response.json({ error: "Нэгдсэн харьцуулалтын тайлан үүсгэж чадсангүй." }, { status: 500 });
  }
}
