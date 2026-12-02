import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { loadEnvConfig } from "@next/env";
import { getMongoDatabase, MONGODB_COLLECTIONS } from "@/lib/mongodb";

loadEnvConfig(process.cwd());

async function readJson(filename: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(process.cwd(), "data", filename), "utf8"));
}

test("MongoDB migration preserves JSON counts and relationship IDs", {
  skip: !process.env.MONGODB_URI,
}, async () => {
  const db = await getMongoDatabase();
  const [
    organizations,
    requirements,
    scans,
    findings,
    evidence,
    issues,
    availability,
    aiAnalyses,
    legalLibrary,
    uploaded,
    comparisons,
    contractReports,
  ] = await Promise.all([
    readJson("organizations.json") as Promise<Array<{ id: string }>>,
    readJson("legal-requirements.json") as Promise<Array<{ id: string }>>,
    readJson("scans.json") as Promise<Array<{ id: string; organizationId: string }>>,
    readJson("findings.json") as Promise<Array<{ id: string; scanId: string; organizationId: string; legalRequirementId: string }>>,
    readJson("evidence.json") as Promise<Array<{ id: string; scanId: string; organizationId: string; requirementId: string }>>,
    readJson("compliance-issues.json") as Promise<Array<{ id: string; scanId: string; organizationId: string }>>,
    readJson("availability.json") as Promise<Array<{ organizationId: string }>>,
    readJson("ai-analyses.json") as Promise<Array<{ id: string; scanId: string }>>,
    readJson("legal-library.json") as Promise<{ documents: Array<{ id: string; storedFileName: string }>; provisions: Array<{ id: string; legalDocumentId: string }> }>,
    readJson("uploaded-documents.json") as Promise<Array<{ id: string; storedFileName: string }>>,
    readJson("document-comparisons.json") as Promise<Array<{ id: string; uploadedDocumentId: string }>>,
    readJson("contract-legal-analyses.json") as Promise<Array<{ id: string; uploadedDocumentId: string }>>,
  ]);

  const expectedCounts = [
    [MONGODB_COLLECTIONS.organizations, organizations.length],
    [MONGODB_COLLECTIONS.legalRequirements, requirements.length],
    [MONGODB_COLLECTIONS.scans, scans.length],
    [MONGODB_COLLECTIONS.findings, findings.length],
    [MONGODB_COLLECTIONS.evidence, evidence.length],
    [MONGODB_COLLECTIONS.complianceIssues, issues.length],
    [MONGODB_COLLECTIONS.availability, availability.length],
    [MONGODB_COLLECTIONS.aiAnalyses, aiAnalyses.length],
    [MONGODB_COLLECTIONS.legalDocuments, legalLibrary.documents.length],
    [MONGODB_COLLECTIONS.legalProvisions, legalLibrary.provisions.length],
    [MONGODB_COLLECTIONS.uploadedDocuments, uploaded.length],
    [MONGODB_COLLECTIONS.documentComparisonReports, comparisons.length],
    [MONGODB_COLLECTIONS.contractAnalysisReports, contractReports.length],
  ] as const;
  for (const [collectionName, expected] of expectedCounts) {
    assert.equal(await db.collection(collectionName).countDocuments(), expected, `${collectionName} count`);
  }

  const organizationIds = new Set(organizations.map((record) => record.id));
  const requirementIds = new Set(requirements.map((record) => record.id));
  const scanIds = new Set(scans.map((record) => record.id));
  const uploadIds = new Set(uploaded.map((record) => record.id));
  for (const scan of scans) assert.ok(organizationIds.has(scan.organizationId));
  for (const finding of findings) {
    assert.ok(scanIds.has(finding.scanId));
    assert.ok(organizationIds.has(finding.organizationId));
    assert.ok(requirementIds.has(finding.legalRequirementId));
  }
  for (const record of evidence) {
    assert.ok(scanIds.has(record.scanId));
    assert.ok(organizationIds.has(record.organizationId));
    assert.ok(requirementIds.has(record.requirementId));
  }
  for (const issue of issues) assert.ok(scanIds.has(issue.scanId));
  for (const record of aiAnalyses) assert.ok(scanIds.has(record.scanId));
  for (const provision of legalLibrary.provisions) {
    assert.ok(legalLibrary.documents.some((document) => document.id === provision.legalDocumentId));
  }
  for (const report of comparisons) assert.ok(uploadIds.has(report.uploadedDocumentId));
  for (const report of contractReports) assert.ok(uploadIds.has(report.uploadedDocumentId));

  const uploadNames = new Set(await fs.readdir(path.join(process.cwd(), "data", "uploads")));
  for (const record of uploaded) assert.ok(uploadNames.has(record.storedFileName));
});
