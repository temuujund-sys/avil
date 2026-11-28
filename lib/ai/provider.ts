import type { AiAnalysisInput, ContractLegalAnalysisInput } from "@/types";

export interface AiAnalysisProvider {
  readonly name: string;
  analyze(input: AiAnalysisInput): Promise<unknown>;
}

export interface ContractLegalAnalysisProvider {
  readonly name: string;
  analyzeContract(input: ContractLegalAnalysisInput): Promise<unknown>;
}

export type ConfiguredAiProvider = AiAnalysisProvider & ContractLegalAnalysisProvider;

export interface AiProviderFailureDetails {
  httpStatus: number;
  code: string;
  publicMessage: string;
  upstreamStatus?: number;
  upstreamCode?: string;
  diagnosticMessage?: string;
}

export class AiProviderError extends Error {
  readonly httpStatus: number;
  readonly code: string;
  readonly publicMessage: string;
  readonly upstreamStatus?: number;
  readonly upstreamCode?: string;

  constructor(details: AiProviderFailureDetails) {
    super(details.diagnosticMessage ?? details.publicMessage);
    this.name = "AiProviderError";
    this.httpStatus = details.httpStatus;
    this.code = details.code;
    this.publicMessage = details.publicMessage;
    this.upstreamStatus = details.upstreamStatus;
    this.upstreamCode = details.upstreamCode;
  }
}

export type AiProviderConfiguration =
  | { provider: ConfiguredAiProvider; available: true }
  | { provider: null; available: false; reason: "disabled" | "missing_api_key" | "unsupported_provider" };
