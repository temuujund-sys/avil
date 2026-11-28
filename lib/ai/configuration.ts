import { GeminiAnalysisProvider } from "@/lib/ai/gemini-provider";
import type { AiProviderConfiguration } from "@/lib/ai/provider";

export function configureAiProvider(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): AiProviderConfiguration {
  const providerName = (env.AI_PROVIDER ?? "gemini").trim().toLowerCase();
  if (providerName === "none" || providerName === "disabled") {
    return { provider: null, available: false, reason: "disabled" };
  }
  if (providerName !== "gemini") {
    return { provider: null, available: false, reason: "unsupported_provider" };
  }

  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return { provider: null, available: false, reason: "missing_api_key" };
  return {
    provider: new GeminiAnalysisProvider(apiKey, fetchImpl),
    available: true,
  };
}
