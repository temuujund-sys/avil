import {
  readAvailabilityData,
  readLegalFrameworkData,
  readLegalRequirements,
  readOrganizations,
  readScanData,
} from "@/lib/crawler/storage";
import { buildComparisonData } from "@/lib/pilot/comparison-service";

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
    return Response.json(comparison, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Байгууллагын харьцуулалтыг боловсруулахад алдаа гарлаа.", error);
    return Response.json({ error: "Харьцуулалтын мэдээллийг уншиж чадсангүй." }, { status: 500 });
  }
}
