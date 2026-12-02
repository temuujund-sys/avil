import { persistOrganization, readOrganizations } from "@/lib/crawler/storage";
import type { Organization } from "@/types";

const MAX_REQUEST_BYTES = 16 * 1024;

export async function GET(): Promise<Response> {
  try {
    return Response.json({ organizations: await readOrganizations() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Organizations could not be read from MongoDB.", error);
    return Response.json({ error: "Байгууллагын мэдээллийг уншиж чадсангүй." }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_REQUEST_BYTES) {
    return Response.json({ error: "Хүсэлтийн хэмжээ хэтэрсэн." }, { status: 413 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return Response.json({ error: "JSON хүсэлтийн бие шаардлагатай." }, { status: 400 });
  }
  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof (payload as Record<string, unknown>).id !== "string" ||
    typeof (payload as Record<string, unknown>).name !== "string" ||
    typeof (payload as Record<string, unknown>).website !== "string" ||
    typeof (payload as Record<string, unknown>).transparencyUrl !== "string" ||
    typeof (payload as Record<string, unknown>).createdAt !== "string"
  ) {
    return Response.json({ error: "Байгууллагын өгөгдлийн бүтэц буруу байна." }, { status: 400 });
  }
  const institutionType = (payload as Record<string, unknown>).institutionType;
  if (
    institutionType !== undefined &&
    (typeof institutionType !== "string" ||
      !["ministry", "local_government", "agency"].includes(institutionType))
  ) {
    return Response.json({ error: "Байгууллагын хуулийн төрөл буруу байна." }, { status: 400 });
  }
  try {
    await persistOrganization(payload as Organization);
    return Response.json({ organization: payload }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Organization could not be persisted in MongoDB.", error);
    return Response.json({ error: "Байгууллагыг хадгалж чадсангүй." }, { status: 500 });
  }
}
