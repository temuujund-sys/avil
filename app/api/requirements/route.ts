import {
  readLegalFrameworkData,
  readLegalRequirements,
} from "@/lib/crawler/storage";

export async function GET(): Promise<Response> {
  try {
    const [requirements, framework] = await Promise.all([
      readLegalRequirements(),
      readLegalFrameworkData(),
    ]);
    return Response.json({
      requirements,
      legalFrameworkDocuments: framework.documents,
      transparencyDimensions: framework.dimensions,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Requirements could not be read from MongoDB.", error);
    return Response.json({ error: "Хуулийн шаардлагыг уншиж чадсангүй." }, { status: 500 });
  }
}
