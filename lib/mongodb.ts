import { MongoClient, type Db } from "mongodb";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

let clientPromise: Promise<MongoClient> | null = null;

process.once("beforeExit", () => {
  if (clientPromise) {
    void clientPromise.then((client) => client.close()).catch(() => undefined);
  }
});

export const MONGODB_COLLECTIONS = {
  organizations: "organizations",
  legalRequirements: "legal_requirements",
  legalFrameworkDocuments: "legal_framework_documents",
  transparencyDimensions: "transparency_dimensions",
  scannerConfig: "scanner_config",
  scans: "scans",
  findings: "findings",
  evidence: "evidence",
  complianceIssues: "compliance_issues",
  availability: "availability",
  aiAnalyses: "ai_analyses",
  legalDocuments: "legal_documents",
  legalProvisions: "legal_provisions",
  uploadedDocuments: "uploaded_documents",
  documentPages: "document_pages",
  documentFacts: "document_facts",
  documentComparisonReports: "document_comparison_reports",
  contractAnalysisReports: "contract_analysis_reports",
} as const;

export function getMongoDatabaseName(env: Record<string, string | undefined> = process.env): string {
  return (env.MONGODB_DB_NAME?.trim() || "ai-gap").trim();
}

export async function getMongoClient(
  env: Record<string, string | undefined> = process.env,
): Promise<MongoClient> {
  if (!env.MONGODB_URI?.trim()) {
    throw new Error("MONGODB_URI is not configured.");
  }
  if (!clientPromise) {
    clientPromise = new MongoClient(env.MONGODB_URI.trim(), {
      maxPoolSize: 20,
      serverSelectionTimeoutMS: 10_000,
    }).connect();
  }
  return clientPromise;
}

export async function getMongoDatabase(
  env: Record<string, string | undefined> = process.env,
): Promise<Db> {
  const client = await getMongoClient(env);
  return client.db(getMongoDatabaseName(env));
}
