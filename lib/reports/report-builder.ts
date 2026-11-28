import type {
  AiAnalysis,
  ComplianceIssue,
  Evidence,
  Finding,
  LegalRequirement,
  Organization,
  ScanReport,
  ScanResult,
} from "@/types";

interface BuildScanReportInput {
  organization: Organization;
  scan: ScanResult;
  findings: Finding[];
  evidence: Evidence[];
  complianceIssues: ComplianceIssue[];
  requirements: LegalRequirement[];
  aiAnalysis?: AiAnalysis;
  generatedAt?: Date;
}

function isNonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function containsLegalReferenceNumber(analysis: AiAnalysis): boolean {
  const legalReferencePattern = /(?:зүйл|заалт|хэсэг)\s*(?:№\s*)?\d+(?:\.\d+)*|\b\d+(?:\.\d+)*\s*(?:(?:дугаар|дэх)\s*)?(?:зүйл|заалт|хэсэг)|\barticle\s+\d+(?:\.\d+)*/iu;
  const statements = [
    analysis.summary.text,
    ...analysis.observedFacts.map((item) => item.text),
    ...analysis.interpretations.map((item) => item.text),
    ...analysis.potentialRisks.map((item) => item.text),
    analysis.legalLimitation,
    ...analysis.verificationNeeded,
    ...analysis.followUpActions,
    ...analysis.evidenceSources.map((item) => item.label),
  ];
  return statements.some((text) => legalReferencePattern.test(text));
}

function isGroundedAnalysis(
  analysis: AiAnalysis | undefined,
  scan: ScanResult,
  organization: Organization,
  evidence: Evidence[],
  issues: ComplianceIssue[],
): analysis is AiAnalysis {
  if (!analysis || analysis.scanId !== scan.id || analysis.organizationId !== organization.id) return false;
  if (!Array.isArray(analysis.observedFacts) || !Array.isArray(analysis.interpretations) || !Array.isArray(analysis.potentialRisks)) {
    return false;
  }

  const allowedSources = new Map<string, Set<string>>();
  for (const item of evidence) {
    allowedSources.set(item.id, new Set([item.url, item.documentUrl].filter(isNonEmpty)));
  }
  for (const item of issues) {
    allowedSources.set(item.id, new Set([item.sourceUrl, item.documentUrl].filter(isNonEmpty)));
  }

  const statements = [
    analysis.summary,
    ...analysis.observedFacts,
    ...analysis.interpretations,
    ...analysis.potentialRisks,
  ];
  if (
    !isNonEmpty(analysis.provider) ||
    !isNonEmpty(analysis.generatedAt) ||
    !isNonEmpty(analysis.legalLimitation) ||
    !Array.isArray(analysis.evidenceSources) ||
    !Array.isArray(analysis.verificationNeeded) ||
    !Array.isArray(analysis.followUpActions) ||
    analysis.verificationNeeded.some((item) => !isNonEmpty(item)) ||
    analysis.followUpActions.some((item) => !isNonEmpty(item)) ||
    statements.some((statement) =>
      !statement ||
      !isNonEmpty(statement.text) ||
      !Array.isArray(statement.evidenceIds) ||
      statement.evidenceIds.length === 0 ||
      statement.evidenceIds.some((id) => !allowedSources.has(id)),
    )
  ) {
    return false;
  }

  return analysis.evidenceSources.every((source) =>
    Boolean(source) &&
    isNonEmpty(source.id) &&
    isNonEmpty(source.url) &&
    isNonEmpty(source.label) &&
    allowedSources.get(source.id)?.has(source.url),
  );
}

function formatStatus(status: ScanResult["status"]): string {
  const labels: Record<ScanResult["status"], string> = {
    queued: "Дараалалд хүлээж байна",
    running: "Ажиллаж байна",
    completed: "Дууссан",
    failed: "Амжилтгүй",
  };
  return labels[status];
}

function buildSummary(scan: ScanResult, evidence: Evidence[], issues: ComplianceIssue[]): string {
  if (scan.status === "failed") {
    return "Скан амжилтгүй болсон тул шалгалтын хүрээнд мэдээлэл олдсон эсэх талаар дүгнэлт хийх боломжгүй. Хадгалсан ажиглалт, техникийн олдворыг зөвхөн бүртгэгдсэн хэмжээнд тайлагнав.";
  }
  if (evidence.length === 0 && issues.length === 0) {
    return "Энэ сканд нотолгоо болон техникийн олдвор хадгалагдаагүй. Энэ нь мэдээлэл нийтлэгдээгүй, хууль зөрчсөн эсвэл байгууллагын буруутай үйлдлийн нотолгоо биш.";
  }
  return `Сканы төлөв: ${formatStatus(scan.status)}. ${evidence.length} нотолгоо, ${issues.length} техникийн ажиглалт хадгалагдсан. Эдгээр ажиглалт дангаараа хуульд нийцлийг тогтоохгүй.`;
}

function buildObservedFacts(
  scan: ScanResult,
  findings: Finding[],
  evidence: Evidence[],
  issues: ComplianceIssue[],
): string[] {
  const facts = [
    `Сканы төлөв: ${formatStatus(scan.status)}.`,
    `Шалгасан хуудасны тоо: ${scan.pagesScanned}.`,
    `Оролдсон URL: ${scan.attemptedUrls.length}; амжилттай URL: ${scan.successfulUrls.length}.`,
    `Хадгалсан нотолгоо: ${evidence.length}; техникийн ажиглалт: ${issues.length}.`,
    `Шаардлагын төлөвүүд: нийтэлсэн ${findings.filter((item) => item.status === "published").length}, хугацаа хоцорсон ${findings.filter((item) => item.status === "outdated").length}, олдоогүй ${findings.filter((item) => item.status === "not_found").length}, баталгаажаагүй ${findings.filter((item) => item.status === "unverified").length}.`,
  ];
  if (scan.coverage) {
    facts.push(
      `Crawl хамрах хүрээ: хуудас ${scan.coverage.pagesSuccessfullyFetched}/${scan.coverage.pagesDiscovered}, баримт задласан ${scan.coverage.documentsSuccessfullyParsed}/${scan.coverage.documentsDiscovered}, гүн ${scan.coverage.crawlDepth}/${scan.coverage.maxCrawlDepth}.`,
    );
  } else {
    facts.push("Crawl хамрах хүрээний нарийвчилсан metadata энэ сканд хадгалагдаагүй.");
  }

  if (scan.status === "failed" || scan.scopeComplete === false) {
    facts.push("Сканын хамрах хүрээ бүрэн баталгаажаагүй; мэдээлэл байхгүй гэж үзэх боломжгүй.");
  }
  if (evidence.length === 0 && issues.length === 0) {
    facts.push("Энэ сканд эх сурвалжтай нотолгоо хадгалагдаагүй.");
  }
  return facts;
}

function buildRecommendations(
  scan: ScanResult,
  findings: Finding[],
  issues: ComplianceIssue[],
  evidence: Evidence[],
): string[] {
  const recommendations = [
    "Эх сурвалжийн мэдээлэл, огноо болон баримтын бүрэн байдлыг холбогдох байгууллагын албан ёсны сувгаар хүнээр нягтлах.",
    "Холбогдох эрх зүйн үндэслэл, зүйл заалтын дугаар болон хүчин төгөлдөр эх бичвэрийг эрх бүхий эх сурвалжаас баталгаажуулах.",
  ];
  if (scan.status === "failed" || scan.scopeComplete === false || findings.some((item) => item.status === "unverified")) {
    recommendations.unshift("Скан амжилтгүй эсвэл баталгаажаагүй хэсгийг байгууллагын албан ёсны сувгаар тодруулж, боломжтой үед л дахин шалгах.");
  }
  if (issues.some((item) => item.type.startsWith("pdf_"))) {
    recommendations.push("PDF-ийн агуулгыг эх файлаас нээж нягтлах; текст задлалт амжилтгүй болсон нь баримт хоосон гэсэн үг биш.");
  }
  if (evidence.length === 0) {
    recommendations.push("Нийтлэгдсэн мэдээлэл байгаа эсэхийг урьдчилан дүгнэхгүйгээр, холбогдох мэдээллийн байршил болон хандах журмыг байгууллагаас тодруулах.");
  }
  return [...new Set(recommendations)];
}

export function buildScanReport(input: BuildScanReportInput): ScanReport {
  const { organization, scan } = input;
  if (scan.organizationId !== organization.id) {
    throw new Error("Скан болон байгууллагын ID тохирохгүй байна.");
  }

  const findings = input.findings.filter(
    (item) => item.scanId === scan.id && item.organizationId === organization.id,
  );
  const evidence = input.evidence.filter(
    (item) => item.scanId === scan.id && item.organizationId === organization.id,
  );
  const complianceIssues = input.complianceIssues.filter(
    (item) => item.scanId === scan.id && item.organizationId === organization.id,
  );
  const requirementsById = new Map(input.requirements.map((item) => [item.id, item]));
  const relevantRequirementIds = new Set(findings.map((item) => item.legalRequirementId));
  const relevantRequirements = input.requirements.filter((item) => relevantRequirementIds.has(item.id));
  const legalBasisVerified = relevantRequirements.some((item) =>
    isNonEmpty(item.sourceUrl) &&
    (isNonEmpty(item.verifiedLegalText) || (item.verifiedArticleReference === true && isNonEmpty(item.articleReference))),
  );
  const reportFindings = findings.map((finding) => {
    const reportFinding = (
      scan.status === "failed" ||
      scan.scopeComplete === false ||
      scan.coverage?.sufficientForNotFound !== true
    ) && finding.status === "not_found"
      ? {
          ...finding,
          status: "unverified" as const,
          explanation: "Скан амжилтгүй эсвэл хамрах хүрээ бүрэн биш тул мэдээлэл олдоогүй гэж дүгнэх боломжгүй.",
        }
      : finding;
    const requirement = requirementsById.get(finding.legalRequirementId);
    const hasLegalReference = requirement &&
      isNonEmpty(requirement.sourceUrl) &&
      (isNonEmpty(requirement.verifiedLegalText) ||
        (requirement.verifiedArticleReference === true && isNonEmpty(requirement.articleReference)));
    return {
      ...(requirement
        ? {
            requirement: {
              lawTitle: requirement.lawTitle,
              ...(hasLegalReference ? { articleReference: requirement.articleReference } : {}),
              category: requirement.category,
              sourceUrl: requirement.sourceUrl,
              ...(requirement.verifiedLegalText ? { verifiedLegalText: requirement.verifiedLegalText } : {}),
            },
          }
        : {}),
      finding: reportFinding,
    };
  });
  const reportedFindings = reportFindings.map((item) => item.finding);
  const documentChecks = (scan.linkChecks ?? []).filter((item) => item.isDocument);
  const analysis = isGroundedAnalysis(input.aiAnalysis, scan, organization, evidence, complianceIssues)
    ? input.aiAnalysis
    : undefined;
  const analysisHasUnverifiedLegalReference = Boolean(
    analysis && !legalBasisVerified && containsLegalReferenceNumber(analysis),
  );
  const reportAnalysis = analysisHasUnverifiedLegalReference ? undefined : analysis;
  const limitations = [
    ...(scan.status !== "completed" ? [`Скан дуусаагүй эсвэл амжилтгүй төлөвтэй (${formatStatus(scan.status)}).`] : []),
    ...(scan.scopeComplete === false ? ["Шалгалтын хамрах хүрээ бүрэн биш."] : []),
    ...(scan.coverage?.limitations.map((item) => `Crawl хязгаарлалт: ${item}`) ?? []),
    ...(!scan.coverage ? ["Crawl хамрах хүрээний дэлгэрэнгүй metadata хадгалагдаагүй."] : []),
    ...(scan.errors.map((error) => `Сканын алдаа: ${error}`)),
    ...(scan.warnings.map((warning) => `Анхааруулга: ${warning}`)),
    ...(reportedFindings.some((item) => item.status === "unverified") ? ["Баталгаажаагүй шаардлагын төлөвүүд байгаа тул тэдгээрийг дүгнэлт болгон тайлбарлаагүй."] : []),
    ...(!legalBasisVerified ? ["Холбогдох эрх зүйн үндэслэлийг баталгаажуулах шаардлагатай."] : []),
    ...(analysisHasUnverifiedLegalReference ? ["AI тайлбарт баталгаажаагүй эрх зүйн эшлэл байсан тул тайланд оруулаагүй."] : []),
    ...(!reportAnalysis ? ["Энэ тайланд эх сурвалжтай нь тулган баталгаажуулсан AI тайлбар ороогүй."] : []),
  ];

  return {
    generatedAt: (input.generatedAt ?? new Date()).toISOString(),
    organization,
    scan,
    findings: reportFindings,
    evidence,
    complianceIssues,
    documentChecks,
    summary: buildSummary(scan, evidence, complianceIssues),
    observedFacts: buildObservedFacts(scan, reportedFindings, evidence, complianceIssues),
    recommendations: buildRecommendations(scan, reportedFindings, complianceIssues, evidence),
    limitations: [...new Set(limitations)],
    legalBasisVerified,
    ...(reportAnalysis ? { aiAnalysis: reportAnalysis } : {}),
  };
}

export function buildInformationRequestDraft(report: ScanReport): string {
  const sources = [...new Set([
    ...report.scan.attemptedUrls,
    ...report.evidence.flatMap((item) => [item.url, item.documentUrl].filter(isNonEmpty)),
    ...report.complianceIssues.flatMap((item) => [item.sourceUrl, item.documentUrl].filter(isNonEmpty)),
  ])];
  const sourceList = sources.length
    ? sources.map((url, index) => `${index + 1}. ${url}`).join("\n")
    : "Шалгалтад URL бүртгэгдээгүй.";
  const date = new Intl.DateTimeFormat("mn-MN", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(report.generatedAt));

  return `${report.organization.name}
УДИРДЛАГАД

МЭДЭЭЛЭЛ ХҮСЭХ ТУХАЙ - ЗАСВАРЛАЖ БОЛОХ ТӨСӨЛ

${date}

Танай байгууллагын нийтэд нээлттэй цахим эх сурвалжид хийсэн автомат ажиглалтын явцад дараах холбоосуудыг шалгасан болно. Автомат шалгалтын үр дүн нь мэдээлэл нийтлэгдээгүй, хууль зөрчсөн эсвэл зүй бус үйлдэл гарсныг дангаараа нотлохгүй.

Иймд боломжтой бол:
1. Доорх эх сурвалжууд одоо хүчинтэй эсэх, холбогдох мэдээлэл нийтэд нээлттэй байгаа бол байрлаж буй зөв URL-ийг тодруулна уу.
2. Холбогдох баримт бичиг нийтлэгдсэн бол түүний гарчиг, нийтэлсэн огноо болон хандах нөхцөлийг мэдээлнэ үү.
3. Цахим эх сурвалжид хандахад техникийн эсвэл бусад хязгаарлалт байгаа бол зөвшөөрөгдсөн хандах арга, холбогдох нэгжийг зааж өгнө үү.

Шалгалтад бүртгэгдсэн эх сурвалжууд:
${sourceList}

Энэхүү бичиг нь илгээхэд бэлэн бус төсөл бөгөөд илгээхээс өмнө хүсэлт гаргагчийн мэдээлэл, огноо болон агуулгыг өөрөө нягталж засварлана уу. Тайлангийн автомат ажиглалт нь хууль зөрчсөн эсэхийг тогтоогоогүй.

Хүндэтгэсэн,
[Хүсэлт гаргагчийн нэр]
[Холбоо барих мэдээлэл]`;
}
