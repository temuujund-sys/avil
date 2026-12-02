import { readLegalRequirements, readOrganizations, readScannerConfig } from "@/lib/crawler/storage";
import { scanOrganization } from "@/lib/crawler/scan-service";
import { persistScanResult, readAvailabilityData, readScanData } from "@/lib/crawler/storage";
import type { Organization } from "@/types";

export const maxDuration = 90;

const MAX_REQUEST_BYTES = 16 * 1024;
const MAX_AVAILABILITY_AGE_MS = 10 * 60 * 1000;
let scanInProgress = false;

export async function GET(): Promise<Response> {
  try {
    const data = await readScanData();
    return Response.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Сканын мэдээллийг уншиж чадсангүй.", error);
    return Response.json({ error: "Хадгалсан скан мэдээллийг уншиж чадсангүй." }, { status: 500 });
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

  const [organizations, legalRequirements, scannerConfig] = await Promise.all([
    readOrganizations(),
    readLegalRequirements(),
    readScannerConfig(),
  ]);
  const organization: Organization | undefined = organizations.find((item) => item.id === payload.organizationId);
  if (!organization) {
    return Response.json({ error: "Бүртгэлтэй байгууллага олдсонгүй." }, { status: 404 });
  }
  try {
    const records = await readAvailabilityData();
    const availability = records.find((item) =>
      item.organizationId === organization.id &&
      item.requestedUrl === organization.transparencyUrl,
    );
    const age = availability ? Date.now() - new Date(availability.checkedAt).getTime() : Number.POSITIVE_INFINITY;
    if (!availability || availability.status !== "available" || !Number.isFinite(age) || age < 0 || age > MAX_AVAILABILITY_AGE_MS) {
      return Response.json({
        error: availability?.status === "unavailable"
          ? "Эх сурвалж боломжгүй байна. Дахин шалгаад боломжтой болсон үед скан ажиллуулна уу."
          : "Скан эхлүүлэхийн өмнө эх сурвалжийн хүртээмжийг шинээр шалгана уу.",
        availability,
      }, { status: 428 });
    }
  } catch (error) {
    console.error("Скан эхлэхийн өмнө хүртээмжийн төлөвийг шалгаж чадсангүй.", error);
    return Response.json({ error: "Эх сурвалжийн хүртээмжийн төлөвийг шалгаж чадсангүй." }, { status: 500 });
  }
  if (scanInProgress) {
    return Response.json({ error: "Өөр скан ажиллаж байна. Дууссаны дараа дахин оролдоно уу." }, { status: 409 });
  }

  scanInProgress = true;
  try {
    const result = await scanOrganization(
      organization,
      legalRequirements,
      {},
      new Date(),
      scannerConfig.freshnessDays,
    );
    await persistScanResult(result.scan, result.findings, result.evidence, result.complianceIssues);
    return Response.json({
      scan: result.scan,
      findings: result.findings,
      evidence: result.evidence,
      complianceIssues: result.complianceIssues,
      pages: result.websiteScan.pages.map((page) => ({
        url: page.url,
        title: page.title,
        httpStatus: page.httpStatus,
        fetchedAt: page.fetchedAt,
        publishedAt: page.publishedAt,
      })),
      scannedUrls: result.scan.successfulUrls,
      attemptedUrls: result.scan.attemptedUrls,
      scope: result.scan.scope,
      warnings: result.websiteScan.warnings,
      errors: result.websiteScan.errors,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Байгууллагын скан ажиллуулахад алдаа гарлаа.", error);
    return Response.json({ error: "Скан ажиллуулах эсвэл үр дүнг хадгалах үед алдаа гарлаа." }, { status: 500 });
  } finally {
    scanInProgress = false;
  }
}
