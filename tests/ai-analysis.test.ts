import assert from "node:assert/strict";
import { test } from "node:test";
import type { AiAnalysisInput, ContractLegalAnalysisInput } from "@/types";
import { executeAiAnalysis } from "@/lib/ai/analyzer";
import { configureAiProvider } from "@/lib/ai/configuration";
import { GeminiAnalysisProvider } from "@/lib/ai/gemini-provider";
import { AiProviderError, type AiAnalysisProvider } from "@/lib/ai/provider";

const input: AiAnalysisInput = {
  organization: {
    id: "org-1",
    name: "Туршилтын байгууллага",
    website: "https://example.com/",
    transparencyUrl: "https://example.com/transparency",
  },
  scan: {
    id: "scan-1",
    status: "completed",
    startedAt: "2026-11-28T00:00:00.000Z",
    completedAt: "2026-11-28T00:01:00.000Z",
    scope: "Бүртгэсэн эх сурвалж",
    warnings: [],
    errors: [],
  },
  requirements: [{
    id: "budget",
    lawTitle: "Хууль эрх зүйн эх сурвалж",
    articleReference: "",
    category: "Төсөв",
    sourceUrl: "https://legalinfo.mn/law",
  }],
  findings: [],
  complianceIssues: [],
  evidence: [{
    id: "evidence-1",
    sourceUrl: "https://example.com/transparency",
    documentUrl: "https://example.com/budget.pdf",
    title: "Төсвийн тайлан",
    snippet: "Төсвийн тайлан нийтэлсэн тухай эх сурвалжийн хэсэг.",
    httpStatus: 200,
    publishedAt: "2026-05-01T00:00:00.000Z",
    observation: "Төсвийн түлхүүр үг таарсан",
  }],
};

const contractInput: ContractLegalAnalysisInput = {
  contract: {
    id: "contract-1",
    title: "Туршилтын гэрээ",
    original_file_name: "contract.pdf",
    category: "contract",
    page_count: 2,
    extracted_page_count: 2,
    extraction_status: "parsed",
  },
  confirmed_signing_date: null,
  event_dates: [{
    fact_type: "signing_date",
    date: "2025-03-15T00:00:00.000Z",
    page_number: 1,
    exact_text: "Гэрээ байгуулсан огноо: 2025-03-15",
    source: "extracted",
    verified_for_legal_applicability: true,
  }],
  contract_evidence: [
    {
      id: "contract-evidence-1",
      fact_type: "payment_condition",
      page_number: 2,
      exact_text: "Төлбөрийн нөхцөл: гүйцэтгэгч хугацаанд хүргэлт төлнө.",
    },
    {
      id: "page-1-extracted-1",
      fact_type: "page_text",
      page_number: 1,
      exact_text: "Гэрээ байгуулсан огноо: 2025-03-15",
      source: "extracted",
    },
    {
      id: "page-1-ocr-1",
      fact_type: "page_text",
      page_number: 1,
      exact_text: "OCR: Гэрээний нэмэлт нөхцөл.",
      source: "ocr",
    },
    {
      id: "page-2-extracted-1",
      fact_type: "page_text",
      page_number: 2,
      exact_text: "Төлбөрийн нөхцөл: гүйцэтгэгч хугацаанд хүргэлт төлнө.",
      source: "extracted",
    },
  ],
  legal_provisions: [{
    id: "provision-evidence-1",
    legal_document_id: "law-1",
    law_name: "Худалдан авах ажиллагааны тухай хууль",
    article_number: "7",
    exact_legal_text: "7 дугаар зүйл. Гүйцэтгэгч хугацаанд хүргэлтийн төлбөрийг авна.",
    legal_source_url: "https://legalinfo.mn/law/123",
    record_origin: "uploaded_pdf",
    verification_status: "verified",
    effective_from: "2020-01-01T00:00:00.000Z",
    effective_to: null,
    version: null,
    notes: "Test fixture.",
    legal_effective_date: "2020-01-01T00:00:00.000Z",
    legal_pdf_page: 4,
    applicable_event_date: "2025-03-15T00:00:00.000Z",
  }],
  missing_evidence: [],
  limitations: [],
};

function validOutput(evidenceIds = ["evidence-1"]) {
  return {
    summary: { text: "Эх сурвалжид төсвийн тайлангийн хэсэг ажиглагдсан.", evidenceIds },
    observedFacts: [{ text: "Хуудас 200 төлөвтэй, тайлангийн холбоостой байна.", evidenceIds }],
    interpretations: [{ text: "Холбоосын агуулгыг хүн нягтлах шаардлагатай.", evidenceIds }],
    potentialRisks: [{ text: "Баримтын бүрэн байдлыг нэмж шалгах шаардлага байж болно.", evidenceIds }],
    verificationNeeded: ["Баримтын агуулга, огноог эх хувиас нягтлах."],
    followUpActions: ["Холбоос дахь файлыг хариуцсан нэгжээс баталгаажуулах."],
  };
}

function fixedProvider(output: unknown): AiAnalysisProvider {
  return { name: "test-provider", analyze: async () => output };
}

test("missing Gemini API key disables provider configuration without throwing", () => {
  const configuration = configureAiProvider({ AI_PROVIDER: "gemini" });
  assert.equal(configuration.available, false);
  if (!configuration.available) assert.equal(configuration.reason, "missing_api_key");
});

test("Gemini upstream failures retain status while hiding response content from callers", async () => {
  const provider = new GeminiAnalysisProvider("test-key", async (url, init) => {
    assert.match(String(url), /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(String(url).includes("test-key"), false);
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "test-key");
    return Response.json({ error: { code: 503, status: "UNAVAILABLE", message: "private provider response" } }, { status: 503 });
  });
  const loggedErrors: unknown[][] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => loggedErrors.push(args);
  try {
    const result = await executeAiAnalysis(input, provider);
    assert.equal(result.status, "provider_error");
    if (result.status === "provider_error") {
      assert.equal(result.httpStatus, 503);
      assert.equal(result.code, "AI_PROVIDER_UNAVAILABLE");
      assert.doesNotMatch(result.message, /private provider response/);
    }
    assert.deepEqual(loggedErrors, [[
      "AI provider request failed.",
      {
        provider: "gemini",
        code: "AI_PROVIDER_UNAVAILABLE",
        upstreamStatus: 503,
        upstreamCode: "UNAVAILABLE",
        message: "private provider response",
      },
    ]]);
  } finally {
    console.error = originalConsoleError;
  }
});

test("Gemini provider parses its structured response without putting the API key in the URL", async () => {
  const provider = new GeminiAnalysisProvider("test-key", async (url, init) => {
    assert.equal(
      String(url),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    );
    assert.equal(String(url).includes("test-key"), false);
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "test-key");
    const requestBody = JSON.parse(String(init?.body)) as {
      generationConfig?: { responseMimeType?: string };
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
    };
    assert.equal(requestBody.generationConfig?.responseMimeType, "application/json");
    assert.match(requestBody.contents?.[0]?.parts?.[0]?.text ?? "", /"scan"/);
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(validOutput()) }] } }],
    });
  });
  assert.deepEqual(await provider.analyze(input), validOutput());
});

test("Gemini contract request receives exact, page-referenced evidence with a strict JSON schema", async () => {
  const provider = new GeminiAnalysisProvider("test-key", async (_url, init) => {
    const requestBody = JSON.parse(String(init?.body)) as {
      contents?: Array<{ parts?: Array<{ text?: string }> }>;
      generationConfig?: { responseMimeType?: string; responseSchema?: { required?: string[] } };
    };
    const submittedInput = JSON.parse(requestBody.contents?.[0]?.parts?.[0]?.text ?? "{}") as ContractLegalAnalysisInput;
    assert.deepEqual(submittedInput.contract_evidence, contractInput.contract_evidence);
    assert.deepEqual(submittedInput.legal_provisions, contractInput.legal_provisions);
    assert.deepEqual(submittedInput.confirmed_signing_date, null);
    assert.equal(requestBody.generationConfig?.responseMimeType, "application/json");
    assert.ok(requestBody.generationConfig?.responseSchema?.required?.includes("findings"));
    assert.ok(requestBody.generationConfig?.responseSchema?.required?.includes("content_risks"));
    return Response.json({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              content_observations: [],
              content_risks: [],
              findings: [],
              missing_evidence: ["Хэрэгжилтийн баримтыг хуульчаар нягтлах."],
              limitations: ["Зөвхөн өгсөн эхүүдийг харьцуулсан."],
              verification_steps: ["Эх PDF-ийг хуудсаар тулгах."],
            }),
          }],
        },
      }],
    });
  });
  const output = await provider.analyzeContract(contractInput);
  assert.deepEqual(output, {
    content_observations: [],
    content_risks: [],
    findings: [],
    missing_evidence: ["Хэрэгжилтийн баримтыг хуульчаар нягтлах."],
    limitations: ["Зөвхөн өгсөн эхүүдийг харьцуулсан."],
    verification_steps: ["Эх PDF-ийг хуудсаар тулгах."],
  });
});

test("Gemini refuses an oversized full-contract request instead of truncating it", async () => {
  let fetchCalled = false;
  const provider = new GeminiAnalysisProvider("test-key", async () => {
    fetchCalled = true;
    return Response.json({});
  });
  await assert.rejects(
    provider.analyzeContract({
      ...contractInput,
      limitations: ["x".repeat(5 * 1024 * 1024)],
    }),
    (error: unknown) => error instanceof AiProviderError && error.code === "AI_INPUT_TOO_LARGE",
  );
  assert.equal(fetchCalled, false);
});

test("Gemini error responses map model, credential, and rate-limit failures safely", async () => {
  const cases = [
    {
      upstreamStatus: 404,
      providerError: { code: 404, status: "NOT_FOUND", message: "models/gemini-2.5-flash is not found" },
      httpStatus: 503,
      code: "AI_MODEL_UNAVAILABLE",
    },
    {
      upstreamStatus: 400,
      providerError: { code: 400, status: "INVALID_ARGUMENT", message: "API key not valid: test-key" },
      httpStatus: 503,
      code: "AI_INVALID_API_KEY",
    },
    {
      upstreamStatus: 429,
      providerError: { code: 429, status: "RESOURCE_EXHAUSTED", message: "quota exceeded" },
      httpStatus: 429,
      code: "AI_RATE_LIMITED",
    },
  ];

  for (const testCase of cases) {
    const provider = new GeminiAnalysisProvider("test-key", async () =>
      Response.json({ error: testCase.providerError }, { status: testCase.upstreamStatus }));
    await assert.rejects(provider.analyze(input), (error: unknown) => {
      assert.ok(error instanceof AiProviderError);
      assert.equal(error.httpStatus, testCase.httpStatus);
      assert.equal(error.code, testCase.code);
      assert.equal(error.upstreamStatus, testCase.upstreamStatus);
      assert.doesNotMatch(error.message, /test-key/);
      assert.doesNotMatch(error.publicMessage, /test-key/);
      return true;
    });
  }
});

test("invalid AI evidence IDs are rejected and do not produce an analysis", async () => {
  const result = await executeAiAnalysis(input, fixedProvider(validOutput(["invented-evidence"])));
  assert.equal(result.status, "invalid_response");
});

test("invented URLs and definitive legal conclusions are rejected", async () => {
  const withUrl = validOutput();
  withUrl.summary.text = "Эх сурвалж: https://unverified.example";
  const withLegalConclusion = validOutput();
  withLegalConclusion.observedFacts[0].text = "Мэдээлэл хуульд нийцээгүй байна.";
  assert.equal((await executeAiAnalysis(input, fixedProvider(withUrl))).status, "invalid_response");
  assert.equal((await executeAiAnalysis(input, fixedProvider(withLegalConclusion))).status, "invalid_response");
});

test("AI analysis can only cite supplied evidence and exposes its source link", async () => {
  const result = await executeAiAnalysis(input, fixedProvider(validOutput()), new Date("2026-11-28T00:00:00.000Z"));
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.deepEqual(result.analysis.summary.evidenceIds, ["evidence-1"]);
  assert.equal(result.analysis.evidenceSources[0].url, "https://example.com/budget.pdf");
  assert.equal(result.analysis.provider, "test-provider");
});

test("no evidence skips AI and cannot create fabricated observations or risks", async () => {
  let calls = 0;
  const emptyInput = { ...input, evidence: [] };
  const provider: AiAnalysisProvider = {
    name: "test-provider",
    analyze: async () => {
      calls += 1;
      return validOutput();
    },
  };
  const result = await executeAiAnalysis(emptyInput, provider);
  assert.equal(result.status, "no_evidence");
  assert.equal(calls, 0);
});

test("missing verified legal text adds an explicit compliance limitation", async () => {
  const result = await executeAiAnalysis(input, fixedProvider(validOutput()));
  assert.equal(result.status, "completed");
  if (result.status !== "completed") return;
  assert.match(result.analysis.legalLimitation, /баталгаажсан хуулийн эх бичвэр бүртгэгдээгүй/iu);
  assert.match(result.analysis.legalLimitation, /хуульд нийцсэн эсэхийг.*боломжгүй/);
});

test("provider exceptions become a safe failure result", async () => {
  const failingProvider: AiAnalysisProvider = {
    name: "test-provider",
    analyze: async () => { throw new Error("provider unavailable"); },
  };
  const loggedErrors: unknown[][] = [];
  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => loggedErrors.push(args);
  try {
    const result = await executeAiAnalysis(input, failingProvider);
    assert.equal(result.status, "provider_error");
    if (result.status === "provider_error") {
      assert.match(result.message, /Сканын нотолгоо өөрчлөгдөөгүй/);
      assert.doesNotMatch(result.message, /provider unavailable/);
      assert.equal(result.code, "AI_UPSTREAM_FAILED");
      assert.equal(result.httpStatus, 502);
    }
    assert.deepEqual(loggedErrors, [[
      "AI provider request failed.",
      {
        provider: "test-provider",
        errorName: "Error",
        message: "Unclassified provider error; details suppressed.",
      },
    ]]);
  } finally {
    console.error = originalConsoleError;
  }
});
