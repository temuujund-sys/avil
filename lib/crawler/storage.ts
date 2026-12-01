import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  AiAnalysis,
  ComplianceIssue,
  ContractLegalAnalysisReport,
  Evidence,
  Finding,
  LegalComparisonReport,
  LegalLibraryDocument,
  LegalProvision,
  OrganizationAvailability,
  ScanResult,
  UploadedAnalysisDocument,
} from "@/types";

const dataDirectory = path.join(process.cwd(), "data");
let writeQueue: Promise<void> = Promise.resolve();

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

async function readJson<T>(filename: string): Promise<T[]> {
  const contents = await readFile(path.join(dataDirectory, filename), "utf8");
  const parsed: unknown = JSON.parse(contents);
  if (!Array.isArray(parsed)) throw new Error(`${filename} өгөгдөл жагсаалт биш байна.`);
  return parsed as T[];
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

async function readOptionalJson<T>(filename: string, fallback: T): Promise<T> {
  let contents: string;
  try {
    contents = await readFile(path.join(dataDirectory, filename), "utf8");
  } catch (error) {
    if (hasErrorCode(error, "ENOENT")) return fallback;
    throw error;
  }
  return JSON.parse(contents) as T;
}

async function writeJsonAtomic(filename: string, value: unknown): Promise<void> {
  const destination = path.join(dataDirectory, filename);
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, destination);
}

function runInWriteQueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(operation);
  writeQueue = result.then(() => undefined, () => undefined);
  return result;
}

export async function readScanData(): Promise<{
  scans: ScanResult[];
  findings: Finding[];
  evidence: Evidence[];
  complianceIssues: ComplianceIssue[];
}> {
  const [scans, findings, evidence, complianceIssues] = await Promise.all([
    readJson<ScanResult>("scans.json"),
    readJson<Finding>("findings.json"),
    readJson<Evidence>("evidence.json"),
    readJson<ComplianceIssue>("compliance-issues.json"),
  ]);
  return { scans, findings, evidence, complianceIssues };
}

export async function persistScanResult(
  scan: ScanResult,
  findings: Finding[],
  evidence: Evidence[],
  complianceIssues: ComplianceIssue[],
): Promise<void> {
  await runInWriteQueue(async () => {
    const [existingScans, existingFindings, existingEvidence, existingComplianceIssues] = await Promise.all([
      readJson<ScanResult>("scans.json"),
      readJson<Finding>("findings.json"),
      readJson<Evidence>("evidence.json"),
      readJson<ComplianceIssue>("compliance-issues.json"),
    ]);
    await writeJsonAtomic("evidence.json", appendUniqueRecords(existingEvidence, evidence));
    await writeJsonAtomic("findings.json", appendUniqueRecords(existingFindings, findings));
    await writeJsonAtomic("compliance-issues.json", appendUniqueRecords(existingComplianceIssues, complianceIssues));
    await writeJsonAtomic("scans.json", appendUniqueRecords(existingScans, [scan]));
  });
}

export async function readAiAnalyses(): Promise<AiAnalysis[]> {
  return readJson<AiAnalysis>("ai-analyses.json");
}

export async function persistAiAnalysis(analysis: AiAnalysis): Promise<void> {
  await runInWriteQueue(async () => {
    const existing = await readAiAnalyses();
    await writeJsonAtomic("ai-analyses.json", [
      ...existing.filter((item) => item.scanId !== analysis.scanId),
      analysis,
    ]);
  });
}

export async function readAvailabilityData(): Promise<OrganizationAvailability[]> {
  return readJson<OrganizationAvailability>("availability.json");
}

export async function persistAvailability(availability: OrganizationAvailability): Promise<void> {
  await runInWriteQueue(async () => {
    const existing = await readAvailabilityData();
    await writeJsonAtomic("availability.json", [
      ...existing.filter((item) => item.organizationId !== availability.organizationId),
      availability,
    ]);
  });
}

export async function readLegalLibraryData(): Promise<LegalLibraryData> {
  return readOptionalJson<LegalLibraryData>("legal-library.json", { documents: [], provisions: [] });
}

export async function persistLegalLibraryDocument(
  document: LegalLibraryDocument,
  provisions: LegalProvision[],
): Promise<void> {
  await runInWriteQueue(async () => {
    const data = await readLegalLibraryData();
    if (data.documents.some((item) => item.id === document.id)) {
      throw new Error("Хуулийн баримт бичгийн ID давхардсан байна.");
    }
    await writeJsonAtomic("legal-library.json", {
      documents: [document, ...data.documents],
      provisions: appendUniqueRecords(data.provisions, provisions),
    });
  });
}

export async function persistLegalLibrarySeedRecords(
  documents: LegalLibraryDocument[],
  provisions: LegalProvision[],
): Promise<void> {
  await runInWriteQueue(async () => {
    const data = await readLegalLibraryData();
    const nextDocuments = appendUniqueRecords(data.documents, documents);
    const nextProvisions = appendUniqueRecords(data.provisions, provisions);
    if (
      nextDocuments.length === data.documents.length &&
      nextProvisions.length === data.provisions.length
    ) return;
    await writeJsonAtomic("legal-library.json", {
      documents: nextDocuments,
      provisions: nextProvisions,
    });
  });
}

export async function updateLegalLibraryDocument(
  documentId: string,
  update: (current: LegalLibraryDocument) => LegalLibraryDocument,
): Promise<LegalLibraryDocument | null> {
  return runInWriteQueue(async () => {
    const data = await readLegalLibraryData();
    const index = data.documents.findIndex((item) => item.id === documentId);
    if (index < 0) return null;
    const documents = [...data.documents];
    const document = update(documents[index]);
    documents[index] = document;
    const provisions = document.recordOrigin === "provided_text"
      ? data.provisions.map((provision) => provision.legalDocumentId === documentId
        ? {
          ...provision,
          sourceUrl: document.sourceUrl,
          effectiveFrom: document.effectiveDate,
          effectiveTo: document.replacementDate,
          verificationStatus: document.verificationStatus,
          version: document.version ?? null,
        }
        : provision)
      : data.provisions;
    await writeJsonAtomic("legal-library.json", { ...data, documents, provisions });
    return document;
  });
}

export async function readUploadedAnalysisDocuments(): Promise<UploadedAnalysisDocument[]> {
  return readOptionalJson<UploadedAnalysisDocument[]>("uploaded-documents.json", []);
}

export async function persistUploadedAnalysisDocument(document: UploadedAnalysisDocument): Promise<void> {
  await runInWriteQueue(async () => {
    const existing = await readUploadedAnalysisDocuments();
    await writeJsonAtomic("uploaded-documents.json", appendUniqueRecords(existing, [document]));
  });
}

export async function updateUploadedAnalysisDocument(
  documentId: string,
  update: (document: UploadedAnalysisDocument) => UploadedAnalysisDocument,
): Promise<UploadedAnalysisDocument | null> {
  return runInWriteQueue(async () => {
    const documents = await readUploadedAnalysisDocuments();
    const index = documents.findIndex((document) => document.id === documentId);
    if (index < 0) return null;
    const updated = update(documents[index]);
    documents[index] = updated;
    await writeJsonAtomic("uploaded-documents.json", documents);
    return updated;
  });
}

export async function readLegalComparisonReports(): Promise<LegalComparisonReport[]> {
  return readOptionalJson<LegalComparisonReport[]>("document-comparisons.json", []);
}

export async function persistLegalComparisonReport(report: LegalComparisonReport): Promise<void> {
  await runInWriteQueue(async () => {
    const existing = await readLegalComparisonReports();
    await writeJsonAtomic("document-comparisons.json", appendUniqueRecords(existing, [report]));
  });
}

export async function readContractLegalAnalysisReports(): Promise<ContractLegalAnalysisReport[]> {
  return readOptionalJson<ContractLegalAnalysisReport[]>("contract-legal-analyses.json", []);
}

export async function persistContractLegalAnalysisReport(report: ContractLegalAnalysisReport): Promise<void> {
  await runInWriteQueue(async () => {
    const existing = await readContractLegalAnalysisReports();
    await writeJsonAtomic("contract-legal-analyses.json", appendUniqueRecords(existing, [report]));
  });
}
