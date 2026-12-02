import fs from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";
import { getMongoDatabase, MONGODB_COLLECTIONS } from "@/lib/mongodb";

loadEnvConfig(process.cwd());

async function readJson(filename: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(process.cwd(), "data", filename), "utf8"));
}

async function count(collectionName: string): Promise<number> {
  const db = await getMongoDatabase();
  return db.collection(collectionName).countDocuments();
}

async function main(): Promise<void> {
  const organizations = await readJson("organizations.json") as Array<{ id: string }>;
  const requirements = await readJson("legal-requirements.json") as Array<{ id: string }>;
  const framework = await readJson("legal-framework.json") as { documents: unknown[]; dimensions: unknown[] };
  const scans = await readJson("scans.json") as Array<{ id: string; organizationId: string }>;
  const findings = await readJson("findings.json") as Array<{ id: string; scanId: string; organizationId: string; legalRequirementId: string }>;
  const evidence = await readJson("evidence.json") as Array<{ id: string; scanId: string; organizationId: string; requirementId: string }>;
  const issues = await readJson("compliance-issues.json") as Array<{ id: string; scanId: string; organizationId: string }>;
  const availability = await readJson("availability.json") as Array<{ organizationId: string; requestedUrl: string }>;
  const aiAnalyses = await readJson("ai-analyses.json") as Array<{ id: string; scanId: string }>;
  const library = await readJson("legal-library.json") as {
    documents: Array<{ id: string; recordOrigin?: string; storedFileName: string }>;
    provisions: Array<{ id: string; legalDocumentId: string }>;
  };
  const uploaded = await readJson("uploaded-documents.json") as Array<{ id: string; storedFileName: string; pages: unknown[]; facts: unknown[] }>;
  const comparisons = await readJson("document-comparisons.json") as Array<{ id: string; uploadedDocumentId: string }>;
  const contractReports = await readJson("contract-legal-analyses.json") as Array<{ id: string; uploadedDocumentId: string }>;

  const db = await getMongoDatabase();
  const actual = {
    organizations: await count(MONGODB_COLLECTIONS.organizations),
    legalRequirements: await count(MONGODB_COLLECTIONS.legalRequirements),
    legalFrameworkDocuments: await count(MONGODB_COLLECTIONS.legalFrameworkDocuments),
    transparencyDimensions: await count(MONGODB_COLLECTIONS.transparencyDimensions),
    scans: await count(MONGODB_COLLECTIONS.scans),
    findings: await count(MONGODB_COLLECTIONS.findings),
    evidence: await count(MONGODB_COLLECTIONS.evidence),
    complianceIssues: await count(MONGODB_COLLECTIONS.complianceIssues),
    availability: await count(MONGODB_COLLECTIONS.availability),
    aiAnalyses: await count(MONGODB_COLLECTIONS.aiAnalyses),
    legalDocuments: await count(MONGODB_COLLECTIONS.legalDocuments),
    legalProvisions: await count(MONGODB_COLLECTIONS.legalProvisions),
    uploadedDocuments: await count(MONGODB_COLLECTIONS.uploadedDocuments),
    documentPages: await count(MONGODB_COLLECTIONS.documentPages),
    documentFacts: await count(MONGODB_COLLECTIONS.documentFacts),
    documentComparisonReports: await count(MONGODB_COLLECTIONS.documentComparisonReports),
    contractAnalysisReports: await count(MONGODB_COLLECTIONS.contractAnalysisReports),
  };
  const expected = {
    organizations: organizations.length,
    legalRequirements: requirements.length,
    legalFrameworkDocuments: framework.documents.length,
    transparencyDimensions: framework.dimensions.length,
    scans: scans.length,
    findings: findings.length,
    evidence: evidence.length,
    complianceIssues: issues.length,
    availability: availability.length,
    aiAnalyses: aiAnalyses.length,
    legalDocuments: library.documents.length,
    legalProvisions: library.provisions.length,
    uploadedDocuments: uploaded.length,
    documentPages: uploaded.reduce((sum, record) => sum + record.pages.length, 0),
    documentFacts: uploaded.reduce((sum, record) => sum + record.facts.length, 0),
    documentComparisonReports: comparisons.length,
    contractAnalysisReports: contractReports.length,
  };
  for (const key of Object.keys(expected) as Array<keyof typeof expected>) {
    if (actual[key] !== expected[key]) {
      throw new Error(`Record count mismatch for ${key}: JSON=${expected[key]}, MongoDB=${actual[key]}.`);
    }
  }

  const idCollectionPairs: Array<[string, unknown[]]> = [
    [MONGODB_COLLECTIONS.organizations, organizations],
    [MONGODB_COLLECTIONS.legalRequirements, requirements],
    [MONGODB_COLLECTIONS.scans, scans],
    [MONGODB_COLLECTIONS.findings, findings],
    [MONGODB_COLLECTIONS.evidence, evidence],
    [MONGODB_COLLECTIONS.complianceIssues, issues],
    [MONGODB_COLLECTIONS.aiAnalyses, aiAnalyses],
    [MONGODB_COLLECTIONS.legalDocuments, library.documents],
    [MONGODB_COLLECTIONS.legalProvisions, library.provisions],
    [MONGODB_COLLECTIONS.uploadedDocuments, uploaded],
    [MONGODB_COLLECTIONS.documentComparisonReports, comparisons],
    [MONGODB_COLLECTIONS.contractAnalysisReports, contractReports],
  ];
  for (const [collectionName, jsonRecords] of idCollectionPairs) {
    const mongoRecords = await db.collection(collectionName).find({}, { projection: { id: 1 } }).toArray();
    const jsonIds = new Set(jsonRecords.map((record) => {
      if (!record || typeof record !== "object" || typeof (record as Record<string, unknown>).id !== "string") {
        throw new Error(`Backup contains a record without id in collection ${collectionName}.`);
      }
      return (record as Record<string, unknown>).id as string;
    }));
    const mongoIds = new Set(mongoRecords.map((record) => String(record.id)));
    if (jsonIds.size !== mongoIds.size || [...jsonIds].some((id) => !mongoIds.has(id))) {
      throw new Error(`ID mismatch in collection ${collectionName}: backup=${jsonIds.size}, MongoDB=${mongoIds.size}.`);
    }
  }

  const organizationIds = new Set(organizations.map((record) => record.id));
  const requirementIds = new Set(requirements.map((record) => record.id));
  const scanIds = new Set(scans.map((record) => record.id));
  const uploadIds = new Set(uploaded.map((record) => record.id));
  for (const scan of scans) {
    if (!organizationIds.has(scan.organizationId)) throw new Error(`Missing organization relationship for scan ${scan.id}.`);
  }
  for (const finding of findings) {
    if (!scanIds.has(finding.scanId)) throw new Error(`Missing scan relationship for finding ${finding.id}.`);
    if (!organizationIds.has(finding.organizationId)) throw new Error(`Missing organization relationship for finding ${finding.id}.`);
    if (!requirementIds.has(finding.legalRequirementId)) throw new Error(`Missing requirement relationship for finding ${finding.id}.`);
  }
  for (const record of evidence) {
    if (!scanIds.has(record.scanId)) throw new Error(`Missing scan relationship for evidence ${record.id}.`);
    if (!organizationIds.has(record.organizationId)) throw new Error(`Missing organization relationship for evidence ${record.id}.`);
    if (!requirementIds.has(record.requirementId)) throw new Error(`Missing requirement relationship for evidence ${record.id}.`);
  }
  for (const issue of issues) {
    if (!scanIds.has(issue.scanId)) throw new Error(`Missing scan relationship for compliance issue ${issue.id}.`);
    if (!organizationIds.has(issue.organizationId)) throw new Error(`Missing organization relationship for compliance issue ${issue.id}.`);
  }
  for (const record of aiAnalyses) {
    if (!scanIds.has(record.scanId)) throw new Error(`Missing scan relationship for AI analysis ${record.id}.`);
  }
  for (const provision of library.provisions) {
    if (!library.documents.some((document) => document.id === provision.legalDocumentId)) {
      throw new Error(`Missing legal document relationship for provision ${provision.id}.`);
    }
  }
  for (const report of comparisons) {
    if (!uploadIds.has(report.uploadedDocumentId)) throw new Error(`Missing uploaded document relationship for comparison ${report.id}.`);
  }
  for (const report of contractReports) {
    if (!uploadIds.has(report.uploadedDocumentId)) throw new Error(`Missing uploaded document relationship for contract analysis ${report.id}.`);
  }

  const uploadNames = await fs.readdir(path.join(process.cwd(), "data", "uploads"));
  for (const record of uploaded) {
    if (!uploadNames.includes(record.storedFileName)) {
      throw new Error(`Uploaded PDF reference missing: ${record.storedFileName}.`);
    }
  }
  const legalLibrary = await readJson("legal-library.json") as { documents: Array<{ recordOrigin?: string; storedFileName: string }> };
  for (const record of legalLibrary.documents) {
    if (record.recordOrigin === "uploaded_pdf" && !uploadNames.includes(record.storedFileName)) {
      throw new Error(`Legal PDF reference missing: ${record.storedFileName}.`);
    }
  }

  console.log(JSON.stringify({ status: "verified", counts: actual }));
  await db.client.close();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
