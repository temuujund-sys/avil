import { readOrganizations } from "@/lib/crawler/storage";
import { checkWebsiteAvailability } from "@/lib/crawler/website-scanner";
import { persistAvailability, readAvailabilityData } from "@/lib/crawler/storage";
import type { Organization } from "@/types";

const MAX_REQUEST_BYTES = 16 * 1024;

export async function GET(): Promise<Response> {
  try {
    const availability = await readAvailabilityData();
    return Response.json({ availability }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Байгууллагын хүртээмжийн мэдээллийг уншиж чадсангүй.", error);
    return Response.json({ error: "Хүртээмжийн мэдээллийг уншиж чадсангүй." }, { status: 500 });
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

  const organizations = await readOrganizations();
  const organization: Organization | undefined = organizations.find((item) => item.id === payload.organizationId);
  if (!organization) {
    return Response.json({ error: "Бүртгэлтэй байгууллага олдсонгүй." }, { status: 404 });
  }

  try {
    const availability = await checkWebsiteAvailability(organization.id, organization.transparencyUrl);
    await persistAvailability(availability);
    return Response.json({ availability }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Байгууллагын хүртээмжийг шалгах эсвэл хадгалахад алдаа гарлаа.", error);
    return Response.json({ error: "Хүртээмжийн шалгалтыг хадгалж чадсангүй." }, { status: 500 });
  }
}
