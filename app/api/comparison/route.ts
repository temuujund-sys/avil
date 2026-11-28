import { legalRequirements, pilotOrganizations, transparencyDimensions } from "@/lib/data";
import { readAvailabilityData, readScanData } from "@/lib/crawler/storage";
import { buildComparisonData } from "@/lib/pilot/comparison-service";

export async function GET(): Promise<Response> {
  try {
    const [scanData, availability] = await Promise.all([readScanData(), readAvailabilityData()]);
    const comparison = buildComparisonData({
      organizations: pilotOrganizations,
      requirements: legalRequirements,
      scans: scanData.scans,
      findings: scanData.findings,
      evidence: scanData.evidence,
      availability,
      dimensions: transparencyDimensions,
    });
    return Response.json(comparison, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Байгууллагын харьцуулалтыг боловсруулахад алдаа гарлаа.", error);
    return Response.json({ error: "Харьцуулалтын мэдээллийг уншиж чадсангүй." }, { status: 500 });
  }
}
