"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Clock3, ExternalLink, LoaderCircle, ScanSearch, ShieldCheck } from "lucide-react";
import { AiAnalysisPanel } from "@/components/ai-analysis-panel";
import {
  availabilityStatusLabels,
  complianceClassificationLabels,
  complianceIssueTypeLabels,
  findingStatusLabels,
  legalRequirements,
  organizations,
} from "@/lib/data";
import type { ComplianceIssue, Evidence, Finding, OrganizationAvailability, ScanResult } from "@/types";

interface ScanResponse {
  scan: ScanResult;
  findings: Finding[];
  evidence: Evidence[];
  complianceIssues: ComplianceIssue[];
  pages: Array<{ url: string; title: string; httpStatus: number; fetchedAt: string; publishedAt?: string }>;
  scannedUrls: string[];
  attemptedUrls: string[];
  scope: string;
  warnings: string[];
  errors: string[];
}

interface ScanHistory {
  scans: ScanResult[];
  findings: Finding[];
  evidence: Evidence[];
  complianceIssues: ComplianceIssue[];
}

const extractionStatusLabels = {
  parsed: "Текст задласан",
  failed: "Задлалт амжилтгүй",
  manual_review: "Гар нягтлалт шаардлагатай",
  not_supported: "Формат дэмжигдээгүй",
  not_attempted: "Задлалт хийгдээгүй",
} as const;

export function ScansPage() {
  const [organizationId, setOrganizationId] = useState(organizations[0]?.id ?? "");
  const [isScanning, setIsScanning] = useState(false);
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);
  const [availabilityById, setAvailabilityById] = useState<Record<string, OrganizationAvailability>>({});
  const [result, setResult] = useState<ScanResponse | null>(null);
  const [scanHistory, setScanHistory] = useState<ScanResult[]>([]);
  const [error, setError] = useState("");
  const [availabilityLoadError, setAvailabilityLoadError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/scan", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Сканын түүхийг уншиж чадсангүй.");
        const data = await response.json() as ScanHistory;
        if (!active || !Array.isArray(data.scans)) return;
        setScanHistory(data.scans);
        const latestScan = data.scans.at(-1);
        if (latestScan) {
          setResult({
            scan: latestScan,
            findings: data.findings.filter((finding) => finding.scanId === latestScan.id),
            evidence: data.evidence.filter((item) => item.scanId === latestScan.id),
            complianceIssues: data.complianceIssues.filter((item) => item.scanId === latestScan.id),
            pages: [],
            scannedUrls: latestScan.successfulUrls,
            attemptedUrls: latestScan.attemptedUrls,
            scope: latestScan.scope,
            warnings: latestScan.warnings,
            errors: latestScan.errors,
          });
        }
      })
      .catch((cause: unknown) => {
        console.error("Сканын түүхийг уншиж чадсангүй.", cause);
        if (active) setError(cause instanceof Error ? cause.message : "Сканын түүхийг уншиж чадсангүй.");
      });
    void fetch("/api/availability", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Эх сурвалжийн хүртээмжийн түүхийг уншиж чадсангүй.");
        const data = await response.json() as { availability?: OrganizationAvailability[] };
        if (!active || !Array.isArray(data.availability)) return;
        setAvailabilityById(Object.fromEntries(data.availability.map((item) => [item.organizationId, item])));
      })
      .catch((cause: unknown) => {
        console.error("Эх сурвалжийн хүртээмжийн түүхийг уншиж чадсангүй.", cause);
        if (active) setAvailabilityLoadError(cause instanceof Error ? cause.message : "Эх сурвалжийн хүртээмжийн түүхийг уншиж чадсангүй.");
      });
    return () => { active = false; };
  }, []);

  async function checkAvailability(id: string): Promise<OrganizationAvailability> {
    const response = await fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: id }),
    });
    const data = await response.json() as { availability?: OrganizationAvailability; error?: string };
    const availability = data.availability;
    if (!response.ok || !availability) {
      throw new Error(data.error ?? "Эх сурвалжийн хүртээмжийг шалгаж чадсангүй.");
    }
    setAvailabilityById((current) => ({ ...current, [id]: availability }));
    return availability;
  }

  async function retryAvailability() {
    if (!organizationId || isScanning || isCheckingAvailability) return;
    setIsCheckingAvailability(true);
    setError("");
    try {
      const availability = await checkAvailability(organizationId);
      if (availability.status !== "available") {
        setError(availability.error ?? `Эх сурвалжийн төлөв: ${availabilityStatusLabels[availability.status]}.`);
      }
    } catch (cause) {
      console.error("Эх сурвалжийн хүртээмжийг шалгах хүсэлт амжилтгүй.", cause);
      setError(cause instanceof Error ? cause.message : "Эх сурвалжийн хүртээмжийг шалгах хүсэлт амжилтгүй.");
    } finally {
      setIsCheckingAvailability(false);
    }
  }

  async function startScan() {
    if (!organizationId || isScanning || isCheckingAvailability) return;
    setIsScanning(true);
    setError("");
    setResult(null);
    try {
      const availability = await checkAvailability(organizationId);
      if (availability.status !== "available") {
        setError(availability.error ?? `Эх сурвалжийн төлөв: ${availabilityStatusLabels[availability.status]}.`);
        return;
      }
      const response = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId }),
      });
      const data = await response.json() as ScanResponse | { error?: string };
      if (!response.ok || !("scan" in data)) {
        throw new Error("error" in data && data.error ? data.error : "Скан хүсэлтийг гүйцэтгэж чадсангүй.");
      }
      setResult(data);
      setScanHistory((current) => [...current, data.scan]);
    } catch (cause) {
      console.error("Скан ажиллуулах хүсэлт амжилтгүй.", cause);
      setError(cause instanceof Error ? cause.message : "Скан ажиллуулах хүсэлт амжилтгүй.");
    } finally {
      setIsScanning(false);
    }
  }

  return (
    <div className="page-stack">
      <section className="welcome-row"><div><div className="eyebrow">АЖИГЛАЛТЫН АЖИЛЛАГАА</div><h1>Ил тод байдлын шалгалт</h1><p>Төрийн байгууллагын нийтэд нээлттэй хуудсыг эх сурвалжтай нь ажиглах.</p></div><span className="status-pill status-published"><span className="status-dot" />Скан хийгдэх боломжтой</span></section>
      <div className="principle-banner"><ShieldCheck size={18} /><p><strong>Түлхүүр үгийн илрэл нь хуульд нийцсэнийг батлахгүй.</strong> “Олдоогүй” төлөвийг зөвхөн бүрэн шалгасан хамрах хүрээнд хэрэглэнэ.</p></div>
      <section className="scan-intro-grid">
        <article className="panel scan-state-panel">
          <div className="empty-icon large"><ScanSearch size={25} /></div>
          <h2>{isScanning ? "Эх сурвалжийг шалгаж байна" : "Шинэ шалгалт эхлүүлэх"}</h2>
          <p>Нийтэд нээлттэй хуудсыг шалгаж, хамааралтай эх сурвалж болон баримтын холбоосыг бүртгэнэ.</p>
          <label className="scan-organization-select">Байгууллага<select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} disabled={isScanning || isCheckingAvailability}>
            {organizations.map((organization) => <option value={organization.id} key={organization.id}>{organization.name}</option>)}
          </select></label>
          {availabilityById[organizationId] && <div className={`availability-result availability-${availabilityById[organizationId].status}`}>
            <strong>{availabilityStatusLabels[availabilityById[organizationId].status]}</strong>
            <span>{availabilityById[organizationId].requestedUrl} · HTTP {availabilityById[organizationId].httpStatus ?? "тодорхойгүй"}</span>
            <small>Шалгасан: {new Date(availabilityById[organizationId].checkedAt).toLocaleString("mn-MN")}</small>
            {availabilityById[organizationId].error && <small>{availabilityById[organizationId].error}</small>}
          </div>}
          <button className={`button ${isScanning ? "button-disabled" : "button-primary"}`} type="button" onClick={startScan} disabled={isScanning || isCheckingAvailability || !organizationId}>
            {isScanning ? <LoaderCircle className="spin" size={17} /> : <ScanSearch size={17} />}{isScanning ? "Хүртээмж шалгаж, скан үргэлжилж байна..." : "Хүртээмж шалгаад скан эхлүүлэх"}
          </button>
          {availabilityById[organizationId]?.status !== "available" && <button className="button button-secondary" type="button" onClick={retryAvailability} disabled={isScanning || isCheckingAvailability || !organizationId}>
            {isCheckingAvailability ? <LoaderCircle className="spin" size={17} /> : <ScanSearch size={17} />}{isCheckingAvailability ? "Хүртээмж шалгаж байна..." : "Хүртээмжийг дахин шалгах"}
          </button>}
        </article>
        <article className="panel scan-checklist"><h2>Шалгалтын хамрах хүрээ</h2><p>Одоогоор сонгосон байгууллагын ил тод байдлын эх сурвалжийг шалгана.</p><Link href="/organizations" className="checklist-link"><span className="checklist-icon"><ScanSearch size={17} /></span><span><strong>Байгууллагын эх сурвалж</strong><small>{organizations.length} бүртгэлтэй</small></span><ArrowRight size={16} /></Link><Link href="/requirements" className="checklist-link"><span className="checklist-icon"><ShieldCheck size={17} /></span><span><strong>Хуулийн эх сурвалж</strong><small>{legalRequirements.length} түлхүүр үгийн ангилал</small></span><ArrowRight size={16} /></Link></article>
      </section>
      {error && <div className="scan-alert" role="alert"><AlertCircle size={17} /><span>{error}</span></div>}
      {availabilityLoadError && <div className="scan-alert" role="alert"><AlertCircle size={17} /><span>{availabilityLoadError}</span></div>}

      {result && <section className="panel scan-result-panel">
        <div className="panel-heading"><div><h2>Шалгалтын үр дүн</h2><p>{organizations.find((item) => item.id === result.scan.organizationId)?.name} · {new Date(result.scan.completedAt ?? result.scan.startedAt).toLocaleString("mn-MN")}</p></div><span className={`status-pill ${result.scan.status === "completed" ? "status-published" : "status-not_found"}`}>{result.scan.status === "completed" ? "Дууссан" : "Амжилтгүй"}</span></div>
        <div className="scan-result-metrics"><div><strong>{result.scan.pagesScanned}</strong><span>Хуудас шалгасан</span></div><div><strong>{result.evidence.length}</strong><span>Нотолгоо олдсон</span></div><div><strong>{result.complianceIssues.length}</strong><span>Чанарын илрүүлэлт</span></div><div><strong>{result.findings.filter((finding) => finding.status === "unverified").length}</strong><span>Баталгаажаагүй</span></div></div>
        <p className="scan-scope"><strong>Хамрах хүрээ:</strong> {result.scope}</p>
        {result.scan.coverage ? <div className="scan-coverage">
          <strong>Кроулын хамрах хүрээ</strong>
          <div className="scan-coverage-metrics">
            <span>Хуудас: {result.scan.coverage.pagesSuccessfullyFetched}/{result.scan.coverage.pagesDiscovered} амжилттай</span>
            <span>Баримт: {result.scan.coverage.documentsSuccessfullyParsed}/{result.scan.coverage.documentsDiscovered} задласан</span>
            <span>Гүн: {result.scan.coverage.crawlDepth}/{result.scan.coverage.maxCrawlDepth}</span>
            <span>{result.scan.coverage.sufficientForNotFound ? "Олдоогүй төлөвт хамрах хүрээ хүрэлцсэн" : "Олдоогүй төлөвт хамрах хүрээ хүрэлцээгүй"}</span>
          </div>
          {result.scan.coverage.failedUrls.length > 0 && <div className="scan-coverage-list"><span>Амжилтгүй URL</span>{result.scan.coverage.failedUrls.map((url) => <a href={url} target="_blank" rel="noreferrer" key={url}>{url}<ExternalLink size={12} /></a>)}</div>}
          {result.scan.coverage.limitations.length > 0 && <ul className="scan-coverage-limitations">{result.scan.coverage.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}</ul>}
        </div> : <p className="scan-scope">Энэ түүхэн сканд crawl хамрах хүрээний нарийвчилсан metadata хадгалагдаагүй.</p>}
        {(result.scannedUrls.length > 0 || result.attemptedUrls.length > 0) && <div className="scan-url-list"><strong>{result.scannedUrls.length > 0 ? "Амжилттай шалгасан эх сурвалж" : "Шалгахыг оролдсон эх сурвалж (үр дүн баталгаажаагүй)"}</strong>{(result.scannedUrls.length > 0 ? result.scannedUrls : result.attemptedUrls).map((url) => <a href={url} target="_blank" rel="noreferrer" key={url}>{url}<ExternalLink size={13} /></a>)}</div>}
        <div className="scan-findings">
          <h3>Ангилал тус бүрийн ажиглалт</h3>
          {result.findings.map((finding) => {
            const requirement = legalRequirements.find((item) => item.id === finding.legalRequirementId);
            return <article className="scan-finding-row" key={finding.id}><div className="finding-card-head"><strong>{requirement?.category ?? finding.legalRequirementId}</strong><span className={`status-pill status-${finding.status}`}>{findingStatusLabels[finding.status]}</span></div><p>{finding.explanation}</p>{finding.evidence ? <a href={finding.evidence.url} target="_blank" rel="noreferrer">Нотолгооны эх сурвалж <ExternalLink size={13} /></a> : finding.sourceUrls.map((url) => <a href={url} target="_blank" rel="noreferrer" key={url}>Шалгасан эх сурвалж <ExternalLink size={13} /></a>)}</article>;
          })}
        </div>
        {result.evidence.length > 0 && <div className="scan-evidence">
          <h3>Нотолгооны бүртгэл</h3>
          {result.evidence.map((item) => {
            const requirement = legalRequirements.find((entry) => entry.id === item.requirementId);
            return <article className="evidence-card" key={item.id}><div className="finding-card-head"><strong>{requirement?.category ?? item.requirementId}</strong><span className="evidence-http">HTTP {item.httpStatus}</span></div><strong className="evidence-title">{item.pageTitle || item.url}</strong><p>{item.snippet}</p><div className="evidence-links"><a href={item.url} target="_blank" rel="noreferrer">Хуудас нээх <ExternalLink size={13} /></a>{item.documentUrl && <a href={item.documentUrl} target="_blank" rel="noreferrer">Баримт нээх <ExternalLink size={13} /></a>}{item.documentType && <span>Формат: {item.documentType}</span>}{item.extractionStatus && <span>{extractionStatusLabels[item.extractionStatus]}{item.extractedTextLength !== undefined ? ` · ${item.extractedTextLength} тэмдэгт` : ""}</span>}{item.publishedAt && <span>Нийтэлсэн: {new Date(item.publishedAt).toLocaleDateString("mn-MN")}</span>}</div><small>Илрүүлсэн: {item.matchReasons.join(" ")}</small></article>;
          })}
        </div>}
        {result.complianceIssues.length > 0 && <div className="scan-evidence">
          <h3>Чанарын шалгалтын илрүүлэлт</h3>
          {result.complianceIssues.map((item) => <article className="evidence-card" key={item.id}>
            <div className="finding-card-head"><strong>{complianceIssueTypeLabels[item.type]}</strong><span className={`status-pill compliance-status compliance-status-${item.classification}`}>{complianceClassificationLabels[item.classification]}</span></div>
            <p>{item.explanation}</p>
            {item.snippet && <blockquote className="finding-evidence-snippet">{item.snippet}</blockquote>}
            <div className="evidence-links"><a href={item.sourceUrl} target="_blank" rel="noreferrer">Эх хуудас нээх <ExternalLink size={13} /></a>{item.documentUrl && <a href={item.documentUrl} target="_blank" rel="noreferrer">Баримт нээх <ExternalLink size={13} /></a>}<span>HTTP {item.httpStatus ?? "тодорхойгүй"}</span></div>
            <small>Дүрэм: {item.detectionRule}{item.extractedTextLength !== undefined ? ` · PDF текст ${item.extractedTextLength} тэмдэгт` : ""}</small>
          </article>)}
        </div>}
        {(result.scan.linkChecks?.length ?? 0) > 0 && <div className="scan-evidence">
          <h3>Шалгасан холбоос ба баримт</h3>
          {result.scan.linkChecks?.map((check) => <article className="evidence-card" key={`${check.sourceUrl}-${check.url}`}>
            <div className="finding-card-head"><strong>{check.label || check.url}</strong><span className="evidence-http">HTTP {check.httpStatus ?? "тодорхойгүй"}</span></div>
            <div className="evidence-links"><a href={check.url} target="_blank" rel="noreferrer">Эх холбоос <ExternalLink size={13} /></a>{check.finalUrl && check.finalUrl !== check.url && <a href={check.finalUrl} target="_blank" rel="noreferrer">Эцсийн URL <ExternalLink size={13} /></a>}{check.pdfAnalysis && <span>PDF текст: {check.pdfAnalysis.textLength} тэмдэгт · {check.pdfAnalysis.pageCount} хуудас</span>}</div>
            {check.error && <p>{check.error}</p>}
            {check.pdfError && <p className="finding-extraction-error">PDF задлалтын алдаа: {check.pdfError}</p>}
            {check.extractionError && <p className="finding-extraction-error">Баримтын задлалтын алдаа: {check.extractionError}</p>}
            {check.extractionStatus && <small className="finding-detection-rule">Текстийн задлалт: {extractionStatusLabels[check.extractionStatus]}{check.extractedTextLength !== undefined ? ` · ${check.extractedTextLength} тэмдэгт` : ""}</small>}
            {check.redirects.length > 0 && <small className="finding-detection-rule">Шилжүүлэг: {check.redirects.join(" → ")}</small>}
            {(check.pdfAnalysis?.textSnippet ?? check.extractedTextSnippet) && <blockquote className="finding-evidence-snippet">{check.pdfAnalysis?.textSnippet ?? check.extractedTextSnippet}</blockquote>}
          </article>)}
        </div>}
        {(result.warnings.length > 0 || result.errors.length > 0) && <div className="scan-messages">{result.warnings.map((warning) => <p className="warning-message" key={warning}><AlertCircle size={15} />{warning}</p>)}{result.errors.map((scanError) => <p className="error-message" key={scanError}><AlertCircle size={15} />{scanError}</p>)}</div>}
      </section>}
      {result && <AiAnalysisPanel scanId={result.scan.id} />}

      <section className="panel table-panel"><div className="panel-heading"><div><h2>Шалгалтын түүх</h2><p>Ажилласан скан бүрийн цаг, хамрах хүрээ, төлөв</p></div><Clock3 size={18} className="muted-icon" /></div>
        {scanHistory.length === 0 ? <div className="table-empty compact-empty"><strong>Шалгалтын түүх хоосон байна</strong><span>Бодит шалгалт ажилласны дараа түүх энд харагдана.</span></div> : <div className="table-scroll"><table><thead><tr><th>БАЙГУУЛЛАГА</th><th>ЭХЭЛСЭН</th><th>ТӨЛӨВ</th><th>ХУУДАС</th><th>НОТОЛГОО</th></tr></thead><tbody>{[...scanHistory].reverse().map((scan) => <tr key={scan.id}><td>{organizations.find((org) => org.id === scan.organizationId)?.name ?? "Байгууллага олдсонгүй"}</td><td>{new Date(scan.startedAt).toLocaleString("mn-MN")}</td><td><span className={`status-pill ${scan.status === "completed" ? "status-published" : "status-not_found"}`}>{scan.status === "completed" ? "Дууссан" : "Амжилтгүй"}</span></td><td>{scan.pagesScanned}</td><td>{scan.evidenceCount}</td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}
