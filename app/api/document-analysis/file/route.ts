import { readFile } from "node:fs/promises";
import path from "node:path";
import { readUploadedAnalysisDocuments } from "@/lib/crawler/storage";

const PDF_UPLOAD_DIRECTORY = path.join(process.cwd(), "data", "uploads");

export async function GET(request: Request): Promise<Response> {
  const documentId = new URL(request.url).searchParams.get("documentId")?.trim();
  if (!documentId || documentId.length > 120) {
    return Response.json({ error: "documentId параметр шаардлагатай." }, { status: 400 });
  }
  try {
    const documents = await readUploadedAnalysisDocuments();
    const document = documents.find((item) => item.id === documentId);
    if (!document || !/^[0-9a-f-]{36}\.pdf$/iu.test(document.storedFileName)) {
      return Response.json({ error: "Баримтын PDF олдсонгүй." }, { status: 404 });
    }
    const bytes = await readFile(path.join(PDF_UPLOAD_DIRECTORY, document.storedFileName));
    const fileName = encodeURIComponent(document.originalFileName);
    return new Response(bytes, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename*=UTF-8''${fileName}`,
        "Content-Length": String(bytes.byteLength),
        "Content-Type": "application/pdf",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return Response.json({ error: "Баримтын PDF файл хадгалалтад олдсонгүй." }, { status: 404 });
    }
    console.error("Uploaded document PDF could not be read.", error);
    return Response.json({ error: "Баримтын PDF файлыг уншиж чадсангүй." }, { status: 500 });
  }
}
