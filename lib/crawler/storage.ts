import { randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AiAnalysis, ComplianceIssue, Evidence, Finding, OrganizationAvailability, ScanResult } from "@/types";

const dataDirectory = path.join(process.cwd(), "data");
let writeQueue: Promise<void> = Promise.resolve();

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

async function writeJsonAtomic(filename: string, value: unknown): Promise<void> {
  const destination = path.join(dataDirectory, filename);
  const temporary = `${destination}.${randomUUID()}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, destination);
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
  const operation = writeQueue.then(async () => {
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
  writeQueue = operation.then(() => undefined, () => undefined);
  await operation;
}

export async function readAiAnalyses(): Promise<AiAnalysis[]> {
  return readJson<AiAnalysis>("ai-analyses.json");
}

export async function persistAiAnalysis(analysis: AiAnalysis): Promise<void> {
  const operation = writeQueue.then(async () => {
    const existing = await readAiAnalyses();
    await writeJsonAtomic("ai-analyses.json", [
      ...existing.filter((item) => item.scanId !== analysis.scanId),
      analysis,
    ]);
  });
  writeQueue = operation.then(() => undefined, () => undefined);
  await operation;
}

export async function readAvailabilityData(): Promise<OrganizationAvailability[]> {
  return readJson<OrganizationAvailability>("availability.json");
}

export async function persistAvailability(availability: OrganizationAvailability): Promise<void> {
  const operation = writeQueue.then(async () => {
    const existing = await readAvailabilityData();
    await writeJsonAtomic("availability.json", [
      ...existing.filter((item) => item.organizationId !== availability.organizationId),
      availability,
    ]);
  });
  writeQueue = operation.then(() => undefined, () => undefined);
  await operation;
}
