import type {
  AiAnalysis,
  ComplianceIssue,
  ContractLegalAnalysisReport,
  Evidence,
  Finding,
  LegalComparisonReport,
  LegalLibraryDocument,
  LegalProvision,
  Organization,
  OrganizationAvailability,
  LegalRequirement,
  LegalFrameworkDocument,
  TransparencyDimension,
  ScanResult,
  UploadedAnalysisDocument,
} from "@/types";
import {
  getMongoDatabase,
  MONGODB_COLLECTIONS,
} from "@/lib/mongodb";
import type { Document as MongoDocument, Filter } from "mongodb";

export interface LegalLibraryData {
  documents: LegalLibraryDocument[];
  provisions: LegalProvision[];
}

export function appendUniqueRecords<T extends { id: string }>(existing: T[], additions: T[]): T[] {
  const knownIds = new Set(existing.map((item) => item.id));
  const uniqueAdditions = additions.filter((item) => {
    if (knownIds.has(item.id)) return false;
    knownIds.add(item.id);
    return true;
  });
  return [...existing, ...uniqueAdditions];
}

function withoutMongoId<T>(record: MongoDocument): T {
  const value = { ...record };
  delete (value as Record<string, unknown>)["_id"];
  return value as unknown as T;
}

async function findMany<T extends MongoDocument>(collectionName: string, filter: Filter<MongoDocument> = {}): Promise<T[]> {
  const db = await getMongoDatabase();
  return (await db.collection(collectionName).find(filter).toArray()).map((record) => withoutMongoId<T>(record));
}

export async function readOrganizations(): Promise<Organization[]> {
  return findMany<Organization>(MONGODB_COLLECTIONS.organizations);
}

export async function persistOrganization(organization: Organization): Promise<void> {
  const db = await getMongoDatabase();
  await db.collection(MONGODB_COLLECTIONS.organizations).replaceOne(
    { id: organization.id },
    organization,
    { upsert: true },
  );
}

export async function readLegalRequirements(): Promise<LegalRequirement[]> {
  return findMany<LegalRequirement>(MONGODB_COLLECTIONS.legalRequirements);
}

export async function readLegalFrameworkData(): Promise<{
  documents: LegalFrameworkDocument[];
  dimensions: TransparencyDimension[];
}> {
  const db = await getMongoDatabase();
  const [documents, dimensions] = await Promise.all([
    db.collection(MONGODB_COLLECTIONS.legalFrameworkDocuments).find({}).toArray(),
    db.collection(MONGODB_COLLECTIONS.transparencyDimensions).find({}).toArray(),
  ]);
  return {
    documents: documents.map((record) => withoutMongoId<LegalFrameworkDocument>(record)),
    dimensions: dimensions.map((record) => withoutMongoId<TransparencyDimension>(record)),
  };
}

export async function readScannerConfig(): Promise<{ freshnessDays: number }> {
  const db = await getMongoDatabase();
  const record = await db.collection(MONGODB_COLLECTIONS.scannerConfig).findOne({ key: "scanner" });
  if (!record) throw new Error("MongoDB scanner_config collection does not contain the scanner record.");
  return { freshnessDays: record.freshnessDays as number };
}

export async function readScanData(): Promise<{
  scans: ScanResult[];
  findings: Finding[];
  evidence: Evidence[];
  complianceIssues: ComplianceIssue[];
}> {
  const db = await getMongoDatabase();
  const [scans, findings, evidence, complianceIssues] = await Promise.all([
    db.collection(MONGODB_COLLECTIONS.scans).find({}).toArray(),
    db.collection(MONGODB_COLLECTIONS.findings).find({}).toArray(),
    db.collection(MONGODB_COLLECTIONS.evidence).find({}).toArray(),
    db.collection(MONGODB_COLLECTIONS.complianceIssues).find({}).toArray(),
  ]);
  return {
    scans: scans.map((record) => withoutMongoId<ScanResult>(record)),
    findings: findings.map((record) => withoutMongoId<Finding>(record)),
    evidence: evidence.map((record) => withoutMongoId<Evidence>(record)),
    complianceIssues: complianceIssues.map((record) => withoutMongoId<ComplianceIssue>(record)),
  };
}

export async function persistScanResult(
  scan: ScanResult,
  findings: Finding[],
  evidence: Evidence[],
  complianceIssues: ComplianceIssue[],
): Promise<void> {
  const db = await getMongoDatabase();
  await db.collection(MONGODB_COLLECTIONS.scans).replaceOne({ id: scan.id }, scan, { upsert: true });
  await Promise.all(findings.map((record) =>
    db.collection(MONGODB_COLLECTIONS.findings).replaceOne({ id: record.id }, record, { upsert: true }),
  ));
  await Promise.all(evidence.map((record) =>
    db.collection(MONGODB_COLLECTIONS.evidence).replaceOne({ id: record.id }, record, { upsert: true }),
  ));
  await Promise.all(complianceIssues.map((record) =>
    db.collection(MONGODB_COLLECTIONS.complianceIssues).replaceOne({ id: record.id }, record, { upsert: true }),
  ));
}

export async function readAiAnalyses(): Promise<AiAnalysis[]> {
  return findMany<AiAnalysis>(MONGODB_COLLECTIONS.aiAnalyses);
}

export async function persistAiAnalysis(analysis: AiAnalysis): Promise<void> {
  const db = await getMongoDatabase();
  await db.collection(MONGODB_COLLECTIONS.aiAnalyses).replaceOne(
    { scanId: analysis.scanId },
    analysis,
    { upsert: true },
  );
}

export async function readAvailabilityData(): Promise<OrganizationAvailability[]> {
  return findMany<OrganizationAvailability>(MONGODB_COLLECTIONS.availability);
}

export async function persistAvailability(availability: OrganizationAvailability): Promise<void> {
  const db = await getMongoDatabase();
  await db.collection(MONGODB_COLLECTIONS.availability).replaceOne(
    { organizationId: availability.organizationId, requestedUrl: availability.requestedUrl },
    availability,
    { upsert: true },
  );
}

export async function readLegalLibraryData(): Promise<LegalLibraryData> {
  const db = await getMongoDatabase();
  const [documents, provisions] = await Promise.all([
    db.collection(MONGODB_COLLECTIONS.legalDocuments).find({}).toArray(),
    db.collection(MONGODB_COLLECTIONS.legalProvisions).find({}).toArray(),
  ]);
  return {
    documents: documents.map((record) => withoutMongoId<LegalLibraryDocument>(record)),
    provisions: provisions.map((record) => withoutMongoId<LegalProvision>(record)),
  };
}

export async function persistLegalLibraryDocument(
  document: LegalLibraryDocument,
  provisions: LegalProvision[],
): Promise<void> {
  const db = await getMongoDatabase();
  const existing = await db.collection(MONGODB_COLLECTIONS.legalDocuments).findOne({ id: document.id });
  if (existing) throw new Error("Хуулийн баримт бичгийн ID давхардсан байна.");
  await db.collection(MONGODB_COLLECTIONS.legalDocuments).insertOne(document);
  await Promise.all(provisions.map((record) =>
    db.collection(MONGODB_COLLECTIONS.legalProvisions).replaceOne({ id: record.id }, record, { upsert: true }),
  ));
}

export async function persistLegalLibrarySeedRecords(
  documents: LegalLibraryDocument[],
  provisions: LegalProvision[],
): Promise<void> {
  const db = await getMongoDatabase();
  await Promise.all(documents.map((record) =>
    db.collection(MONGODB_COLLECTIONS.legalDocuments).updateOne(
      { id: record.id },
      { $setOnInsert: record },
      { upsert: true },
    ),
  ));
  await Promise.all(provisions.map((record) =>
    db.collection(MONGODB_COLLECTIONS.legalProvisions).updateOne(
      { id: record.id },
      { $setOnInsert: record },
      { upsert: true },
    ),
  ));
}

export async function updateLegalLibraryDocument(
  documentId: string,
  update: (current: LegalLibraryDocument) => LegalLibraryDocument,
): Promise<LegalLibraryDocument | null> {
  const db = await getMongoDatabase();
  const existing = await db.collection(MONGODB_COLLECTIONS.legalDocuments).findOne({ id: documentId });
  if (!existing) return null;
  const current = withoutMongoId<LegalLibraryDocument>(existing);
  const document = update(current);
  await db.collection(MONGODB_COLLECTIONS.legalDocuments).replaceOne({ id: documentId }, document);
  if (document.recordOrigin === "provided_text") {
    await db.collection(MONGODB_COLLECTIONS.legalProvisions).updateMany(
      { legalDocumentId: documentId },
      { $set: {
        sourceUrl: document.sourceUrl,
        effectiveFrom: document.effectiveDate,
        effectiveTo: document.replacementDate,
        verificationStatus: document.verificationStatus,
        version: document.version ?? null,
      } },
    );
  }
  return document;
}

export async function readUploadedAnalysisDocuments(): Promise<UploadedAnalysisDocument[]> {
  const db = await getMongoDatabase();
  const documents = await db.collection(MONGODB_COLLECTIONS.uploadedDocuments).find({}).toArray();
  const results: UploadedAnalysisDocument[] = [];
  for (const record of documents) {
    const metadata = withoutMongoId<UploadedAnalysisDocument>(record);
    const [pages, facts] = await Promise.all([
      db.collection(MONGODB_COLLECTIONS.documentPages).find({ uploadedDocumentId: metadata.id }).sort({ pageNumber: 1 }).toArray(),
      db.collection(MONGODB_COLLECTIONS.documentFacts).find({ uploadedDocumentId: metadata.id }).toArray(),
    ]);
    results.push({
      ...metadata,
      pages: pages.map((page) => {
        const value = { ...page } as Record<string, unknown>;
        delete value.uploadedDocumentId;
        delete value._id;
        return value as unknown as UploadedAnalysisDocument["pages"][number];
      }),
      facts: facts.map((fact) => {
        const value = { ...fact } as Record<string, unknown>;
        delete value.uploadedDocumentId;
        delete value._id;
        return value as unknown as UploadedAnalysisDocument["facts"][number];
      }),
    });
  }
  return results;
}

export async function persistUploadedAnalysisDocument(document: UploadedAnalysisDocument): Promise<void> {
  const db = await getMongoDatabase();
  const { pages, facts, ...metadata } = document;
  await db.collection(MONGODB_COLLECTIONS.uploadedDocuments).updateOne(
    { id: document.id },
    { $setOnInsert: metadata },
    { upsert: true },
  );
  await Promise.all(pages.map((page) =>
    db.collection(MONGODB_COLLECTIONS.documentPages).replaceOne(
      { uploadedDocumentId: document.id, pageNumber: page.pageNumber },
      { uploadedDocumentId: document.id, ...page },
      { upsert: true },
    ),
  ));
  await Promise.all(facts.map((fact) =>
    db.collection(MONGODB_COLLECTIONS.documentFacts).replaceOne(
      { uploadedDocumentId: document.id, id: fact.id },
      { uploadedDocumentId: document.id, ...fact },
      { upsert: true },
    ),
  ));
}

export async function updateUploadedAnalysisDocument(
  documentId: string,
  update: (document: UploadedAnalysisDocument) => UploadedAnalysisDocument,
): Promise<UploadedAnalysisDocument | null> {
  const documents = await readUploadedAnalysisDocuments();
  const current = documents.find((document) => document.id === documentId);
  if (!current) return null;
  const document = update(current);
  await persistUploadedAnalysisDocument(document);
  const db = await getMongoDatabase();
  const metadata = { ...document } as Record<string, unknown>;
  delete metadata.pages;
  delete metadata.facts;
  await db.collection(MONGODB_COLLECTIONS.uploadedDocuments).replaceOne({ id: documentId }, metadata);
  return document;
}

export async function readLegalComparisonReports(): Promise<LegalComparisonReport[]> {
  return findMany<LegalComparisonReport>(MONGODB_COLLECTIONS.documentComparisonReports);
}

export async function persistLegalComparisonReport(report: LegalComparisonReport): Promise<void> {
  const db = await getMongoDatabase();
  await db.collection(MONGODB_COLLECTIONS.documentComparisonReports).replaceOne(
    { id: report.id },
    report,
    { upsert: true },
  );
}

export async function readContractLegalAnalysisReports(): Promise<ContractLegalAnalysisReport[]> {
  return findMany<ContractLegalAnalysisReport>(MONGODB_COLLECTIONS.contractAnalysisReports);
}

export async function persistContractLegalAnalysisReport(report: ContractLegalAnalysisReport): Promise<void> {
  const db = await getMongoDatabase();
  await db.collection(MONGODB_COLLECTIONS.contractAnalysisReports).replaceOne(
    { id: report.id },
    report,
    { upsert: true },
  );
}
