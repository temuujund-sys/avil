import fs from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import {
  getMongoDatabase,
  MONGODB_COLLECTIONS,
} from "@/lib/mongodb";

loadEnvConfig(process.cwd());

type JsonObject = Record<string, unknown>;

async function readJson(filename: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(process.cwd(), "data", filename), "utf8"));
}

function requireId(record: JsonObject, source: string): string {
  if (typeof record.id !== "string" || !record.id.trim()) {
    throw new Error(`${source} contains a record without a valid id.`);
  }
  return record.id;
}

async function replaceById(
  collectionName: string,
  records: JsonObject[],
  source: string,
): Promise<number> {
  const db = await getMongoDatabase();
  const collection = db.collection(collectionName);
  let count = 0;
  for (const record of records) {
    const id = requireId(record, source);
    await collection.replaceOne({ id }, { ...record, id }, { upsert: true });
    count += 1;
  }
  return count;
}

async function createIndexes(db: Awaited<ReturnType<typeof getMongoDatabase>>): Promise<void> {
  await db.collection(MONGODB_COLLECTIONS.organizations).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.legalRequirements).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.legalFrameworkDocuments).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.transparencyDimensions).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.scannerConfig).createIndex({ key: 1 }, { unique: true, name: "key_unique" });
  await db.collection(MONGODB_COLLECTIONS.scans).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { organizationId: 1, startedAt: -1 }, name: "organization_started" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.findings).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { scanId: 1 }, name: "scan" },
    { key: { organizationId: 1 }, name: "organization" },
    { key: { legalRequirementId: 1 }, name: "legal_requirement" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.evidence).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { scanId: 1 }, name: "scan" },
    { key: { organizationId: 1 }, name: "organization" },
    { key: { requirementId: 1 }, name: "requirement" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.complianceIssues).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { scanId: 1 }, name: "scan" },
    { key: { organizationId: 1 }, name: "organization" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.availability).createIndexes([
    { key: { organizationId: 1, requestedUrl: 1 }, unique: true, name: "organization_url_unique" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.aiAnalyses).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { scanId: 1 }, unique: true, name: "scan_unique" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.legalDocuments).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { verificationStatus: 1 }, name: "verification_status" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.legalProvisions).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { legalDocumentId: 1 }, name: "legal_document" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.uploadedDocuments).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { storedFileName: 1 }, unique: true, name: "stored_file_unique" },
    { key: { category: 1, uploadedAt: -1 }, name: "category_uploaded" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.documentPages).createIndex(
    { uploadedDocumentId: 1, pageNumber: 1 },
    { unique: true, name: "document_page_unique" },
  );
  await db.collection(MONGODB_COLLECTIONS.documentFacts).createIndexes([
    { key: { uploadedDocumentId: 1, id: 1 }, unique: true, name: "document_fact_unique" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.documentComparisonReports).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { uploadedDocumentId: 1, createdAt: -1 }, name: "document_created" },
  ]);
  await db.collection(MONGODB_COLLECTIONS.contractAnalysisReports).createIndexes([
    { key: { id: 1 }, unique: true, name: "id_unique" },
    { key: { uploadedDocumentId: 1, createdAt: -1 }, name: "document_created" },
  ]);
}

async function verifyUploadAndLegalPdfReferences(
  db: Awaited<ReturnType<typeof getMongoDatabase>>,
  uploadsDirectory: string,
): Promise<void> {
  const legalDocuments = await db.collection(MONGODB_COLLECTIONS.legalDocuments).find({ recordOrigin: "uploaded_pdf" }).toArray();
  const uploadedDocuments = await db.collection(MONGODB_COLLECTIONS.uploadedDocuments).find({}).toArray();
  for (const record of [...legalDocuments, ...uploadedDocuments]) {
    const storedFileName = record.storedFileName;
    if (typeof storedFileName !== "string" || !storedFileName.trim()) {
      throw new Error(`PDF metadata record ${String(record.id)} has no storedFileName.`);
    }
    await fs.access(path.join(uploadsDirectory, storedFileName));
  }
}

async function main(): Promise<void> {
  const db = await getMongoDatabase();
  await createIndexes(db);

  const organizations = await readJson("organizations.json") as JsonObject[];
  const requirements = await readJson("legal-requirements.json") as JsonObject[];
  const legalFramework = await readJson("legal-framework.json") as { documents: JsonObject[]; dimensions: JsonObject[] };
  const scannerConfig = await readJson("scanner-config.json") as { freshnessDays: number };
  const scans = await readJson("scans.json") as JsonObject[];
  const findings = await readJson("findings.json") as JsonObject[];
  const evidence = await readJson("evidence.json") as JsonObject[];
  const complianceIssues = await readJson("compliance-issues.json") as JsonObject[];
  const availability = await readJson("availability.json") as JsonObject[];
  const aiAnalyses = await readJson("ai-analyses.json") as JsonObject[];
  const legalLibrary = await readJson("legal-library.json") as { documents: JsonObject[]; provisions: JsonObject[] };
  const uploadedDocuments = await readJson("uploaded-documents.json") as Array<JsonObject & {
    id: string;
    pages: JsonObject[];
    facts: JsonObject[];
  }>;
  const documentComparisons = await readJson("document-comparisons.json") as JsonObject[];
  const contractAnalyses = await readJson("contract-legal-analyses.json") as JsonObject[];

  await replaceById(MONGODB_COLLECTIONS.organizations, organizations, "organizations.json");
  await replaceById(MONGODB_COLLECTIONS.legalRequirements, requirements, "legal-requirements.json");
  await replaceById(MONGODB_COLLECTIONS.legalFrameworkDocuments, legalFramework.documents, "legal-framework.json");
  await replaceById(MONGODB_COLLECTIONS.transparencyDimensions, legalFramework.dimensions, "legal-framework.json");
  await replaceById(MONGODB_COLLECTIONS.scans, scans, "scans.json");
  await replaceById(MONGODB_COLLECTIONS.findings, findings, "findings.json");
  await replaceById(MONGODB_COLLECTIONS.evidence, evidence, "evidence.json");
  await replaceById(MONGODB_COLLECTIONS.complianceIssues, complianceIssues, "compliance-issues.json");
  await replaceById(MONGODB_COLLECTIONS.aiAnalyses, aiAnalyses, "ai-analyses.json");
  await replaceById(MONGODB_COLLECTIONS.legalDocuments, legalLibrary.documents, "legal-library.json");
  await replaceById(MONGODB_COLLECTIONS.legalProvisions, legalLibrary.provisions, "legal-library.json");
  await replaceById(MONGODB_COLLECTIONS.documentComparisonReports, documentComparisons, "document-comparisons.json");
  await replaceById(MONGODB_COLLECTIONS.contractAnalysisReports, contractAnalyses, "contract-legal-analyses.json");

  const availabilityCollection = db.collection(MONGODB_COLLECTIONS.availability);
  for (const record of availability) {
    if (typeof record.organizationId !== "string" || typeof record.requestedUrl !== "string") {
      throw new Error("availability.json contains an availability record without organizationId or requestedUrl.");
    }
    await availabilityCollection.replaceOne(
      { organizationId: record.organizationId, requestedUrl: record.requestedUrl },
      record,
      { upsert: true },
    );
  }
  await db.collection(MONGODB_COLLECTIONS.scannerConfig).replaceOne(
    { key: "scanner" },
    { key: "scanner", ...scannerConfig },
    { upsert: true },
  );

  const uploadedCollection = db.collection(MONGODB_COLLECTIONS.uploadedDocuments);
  const pageCollection = db.collection(MONGODB_COLLECTIONS.documentPages);
  const factCollection = db.collection(MONGODB_COLLECTIONS.documentFacts);
  for (const document of uploadedDocuments) {
    requireId(document, "uploaded-documents.json");
    const { pages, facts, ...metadata } = document;
    await uploadedCollection.replaceOne({ id: document.id }, metadata, { upsert: true });
    for (const page of pages) {
      if (typeof page.pageNumber !== "number") throw new Error(`Uploaded document ${document.id} contains a page without pageNumber.`);
      await pageCollection.replaceOne(
        { uploadedDocumentId: document.id, pageNumber: page.pageNumber },
        { uploadedDocumentId: document.id, ...page },
        { upsert: true },
      );
    }
    for (const fact of facts) {
      if (typeof fact.id !== "string") throw new Error(`Uploaded document ${document.id} contains a fact without id.`);
      await factCollection.replaceOne(
        { uploadedDocumentId: document.id, id: fact.id },
        { uploadedDocumentId: document.id, ...fact },
        { upsert: true },
      );
    }
  }

  await verifyUploadAndLegalPdfReferences(db, path.join(process.cwd(), "data", "uploads"));

  const counts = {
    organizations: await db.collection(MONGODB_COLLECTIONS.organizations).countDocuments(),
    legalRequirements: await db.collection(MONGODB_COLLECTIONS.legalRequirements).countDocuments(),
    legalFrameworkDocuments: await db.collection(MONGODB_COLLECTIONS.legalFrameworkDocuments).countDocuments(),
    transparencyDimensions: await db.collection(MONGODB_COLLECTIONS.transparencyDimensions).countDocuments(),
    scans: await db.collection(MONGODB_COLLECTIONS.scans).countDocuments(),
    findings: await db.collection(MONGODB_COLLECTIONS.findings).countDocuments(),
    evidence: await db.collection(MONGODB_COLLECTIONS.evidence).countDocuments(),
    complianceIssues: await db.collection(MONGODB_COLLECTIONS.complianceIssues).countDocuments(),
    availability: await db.collection(MONGODB_COLLECTIONS.availability).countDocuments(),
    aiAnalyses: await db.collection(MONGODB_COLLECTIONS.aiAnalyses).countDocuments(),
    legalDocuments: await db.collection(MONGODB_COLLECTIONS.legalDocuments).countDocuments(),
    legalProvisions: await db.collection(MONGODB_COLLECTIONS.legalProvisions).countDocuments(),
    uploadedDocuments: await db.collection(MONGODB_COLLECTIONS.uploadedDocuments).countDocuments(),
    documentPages: await db.collection(MONGODB_COLLECTIONS.documentPages).countDocuments(),
    documentFacts: await db.collection(MONGODB_COLLECTIONS.documentFacts).countDocuments(),
    documentComparisonReports: await db.collection(MONGODB_COLLECTIONS.documentComparisonReports).countDocuments(),
    contractAnalysisReports: await db.collection(MONGODB_COLLECTIONS.contractAnalysisReports).countDocuments(),
  };

  const expected = {
    organizations: organizations.length,
    legalRequirements: requirements.length,
    legalFrameworkDocuments: legalFramework.documents.length,
    transparencyDimensions: legalFramework.dimensions.length,
    scans: scans.length,
    findings: findings.length,
    evidence: evidence.length,
    complianceIssues: complianceIssues.length,
    availability: availability.length,
    aiAnalyses: aiAnalyses.length,
    legalDocuments: legalLibrary.documents.length,
    legalProvisions: legalLibrary.provisions.length,
    uploadedDocuments: uploadedDocuments.length,
    documentPages: uploadedDocuments.reduce((sum, document) => sum + document.pages.length, 0),
    documentFacts: uploadedDocuments.reduce((sum, document) => sum + document.facts.length, 0),
    documentComparisonReports: documentComparisons.length,
    contractAnalysisReports: contractAnalyses.length,
  };
  for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
    if (counts[key] !== expected[key]) {
      throw new Error(`Migration count mismatch for ${key}: expected ${expected[key]}, found ${counts[key]}.`);
    }
  }

  console.log(JSON.stringify({ status: "completed", counts }));
  await db.client.close();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
