import {
  buildTransparencyAuditReport,
  addTransparencyAuditSnapshots,
  describeTransparencyRequirement,
  getApplicableTransparencyRequirements,
} from "@/lib/crawler/transparency-audit";
import { scanOrganization } from "@/lib/crawler/scan-service";
import {
  persistScanResult,
  readAvailabilityData,
  readLegalLibraryData,
  readLegalRequirements,
  readOrganizations,
  readScanData,
  readScannerConfig,
} from "@/lib/crawler/storage";
import type { Organization, TransparencyAuditReport } from "@/types";

export const maxDuration = 90;

const MAX_REQUEST_BYTES = 16 * 1024;
const MAX_AVAILABILITY_AGE_MS = 10 * 60 * 1000;
let auditInProgress = false;

async function loadAuditContext(organizationId: string) {
  const [organizations, requirements, legalLibrary] = await Promise.all([
    readOrganizations(),
    readLegalRequirements(),
    readLegalLibraryData(),
  ]);
  const organization = organizations.find((item) => item.id === organizationId);
  if (!organization) return null;
  const applicableRequirements = getApplicableTransparencyRequirements(organization, requirements);
  const asOf = new Date();
  return {
    organization,
    applicableRequirements,
    requirementDetails: applicableRequirements.map((requirement) =>
      describeTransparencyRequirement(requirement, legalLibrary, asOf),
    ),
    legalLibrary,
  };
}

function latestAuditReport(
  organization: Organization,
  scans: Awaited<ReturnType<typeof readScanData>>,
): TransparencyAuditReport | undefined {
  const auditScanIds = new Set(
    scans.findings
      .filter((finding) => finding.organizationId === organization.id && finding.transparencyAudit)
      .map((finding) => finding.scanId),
  );
  const scan = scans.scans
    .filter((item) => item.organizationId === organization.id && auditScanIds.has(item.id))
    .sort((left, right) =>
      (right.completedAt ?? right.startedAt).localeCompare(left.completedAt ?? left.startedAt),
    )[0];
  if (!scan) return undefined;
  return buildTransparencyAuditReport(scan, scans.findings, scans.evidence);
}

export async function GET(request: Request): Promise<Response> {
  const organizationId = new URL(request.url).searchParams.get("organizationId")?.trim();
  if (!organizationId) {
    return Response.json({ error: "organizationId шаардлагатай." }, { status: 400 });
  }
  try {
    const context = await loadAuditContext(organizationId);
    if (!context) return Response.json({ error: "Бүртгэлтэй байгууллага олдсонгүй." }, { status: 404 });
    const scanData = await readScanData();
    return Response.json({
      organization: context.organization,
      requirements: context.requirementDetails,
      report: latestAuditReport(context.organization, scanData),
      limitation: context.organization.institutionType
        ? undefined
        : "Байгууллагын institutionType бүртгэгдээгүй тул хамаарах шаардлага тодорхойлох боломжгүй.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Ил тод байдлын аудитын мэдээллийг уншиж чадсангүй.", error);
    return Response.json({ error: "Ил тод байдлын аудитын мэдээллийг уншиж чадсангүй." }, { status: 500 });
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
    !("organizationId" in payload) ||
    typeof payload.organizationId !== "string" ||
    payload.organizationId.trim().length === 0 ||
    payload.organizationId.length > 120
  ) {
    return Response.json({ error: "organizationId талбарыг зөв оруулна уу." }, { status: 400 });
  }

  try {
    const context = await loadAuditContext(payload.organizationId);
    if (!context) return Response.json({ error: "Бүртгэлтэй байгууллага олдсонгүй." }, { status: 404 });
    if (context.applicableRequirements.length === 0) {
      return Response.json({
        error: context.organization.institutionType
          ? "Энэ байгууллагын төрөлд баталгаажсан шаардлага бүртгэгдээгүй байна."
          : "Байгууллагын төрөл бүртгэгдээгүй тул шаардлага сонгож чадсангүй.",
      }, { status: 422 });
    }
    const [availabilityRecords, scannerConfig] = await Promise.all([
      readAvailabilityData(),
      readScannerConfig(),
    ]);
    const availability = availabilityRecords.find((item) =>
      item.organizationId === context.organization.id &&
      item.requestedUrl === context.organization.transparencyUrl,
    );
    const age = availability ? Date.now() - new Date(availability.checkedAt).getTime() : Number.POSITIVE_INFINITY;
    if (
      !availability ||
      availability.status !== "available" ||
      !Number.isFinite(age) ||
      age < 0 ||
      age > MAX_AVAILABILITY_AGE_MS
    ) {
      return Response.json({
        error: "Аудит эхлүүлэхийн өмнө бүртгэлтэй эх сурвалжийн хүртээмжийг шинээр шалгана уу.",
        availability,
      }, { status: 428 });
    }
    if (auditInProgress) {
      return Response.json({ error: "Өөр аудит ажиллаж байна. Дууссаны дараа дахин оролдоно уу." }, { status: 409 });
    }

    auditInProgress = true;
    try {
      const scanResult = await scanOrganization(
        context.organization,
        context.applicableRequirements,
        {},
        new Date(),
        scannerConfig.freshnessDays,
      );
      const findings = addTransparencyAuditSnapshots(
        context.organization,
        context.applicableRequirements,
        context.legalLibrary,
        scanResult,
      );
      await persistScanResult(scanResult.scan, findings, scanResult.evidence, scanResult.complianceIssues);
      return Response.json({
        report: buildTransparencyAuditReport(scanResult.scan, findings, scanResult.evidence),
      }, { headers: { "Cache-Control": "no-store" } });
    } finally {
      auditInProgress = false;
    }
  } catch (error) {
    console.error("Ил тод байдлын аудит ажиллуулах эсвэл хадгалахад алдаа гарлаа.", error);
    return Response.json({ error: "Аудит ажиллуулах эсвэл үр дүнг хадгалах үед алдаа гарлаа." }, { status: 500 });
  }
}
