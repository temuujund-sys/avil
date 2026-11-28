"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Download,
  ExternalLink,
  FileText,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import {
  complianceClassificationLabels,
  complianceIssueTypeLabels,
  complianceSeverityLabels,
  findingStatusLabels,
  organizations,
} from "@/lib/data";
import type { ScanReport, ScanResult } from "@/types";

interface ScanListResponse {
  scans: ScanResult[];
}

interface ReportResponse {
  report: ScanReport;
  informationRequestDraft: string;
}

const scanStatusLabels: Record<ScanResult["status"], string> = {
  queued: "Дараалалд",
  running: "Ажиллаж байна",
  completed: "Дууссан",
  failed: "Амжилтгүй",
};

function displayDate(value?: string): string {
  if (!value) return "Бүртгэгдээгүй";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString("mn-MN");
}

function downloadTextFile(text: string, scanId: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `information-request-${scanId.replace(/[^a-zA-Z0-9_-]/g, "")}.txt`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const [scans, setScans] = useState<ScanResult[]>([]);
  const [loadingScans, setLoadingScans] = useState(true);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [requestDraft, setRequestDraft] = useState("");
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadScans(): Promise<void> {
      try {
        const response = await fetch("/api/scan", { signal: controller.signal, cache: "no-store" });
        const data = await response.json() as ScanListResponse & { error?: string };
        if (!response.ok || !Array.isArray(data.scans)) {
          throw new Error(data.error ?? "Хадгалсан сканы жагсаалт буруу байна.");
        }
        const sorted = [...data.scans].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
        setScans(sorted);
      } catch (loadError) {
        if (!controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "Сканы жагсаалтыг уншиж чадсангүй.");
        }
      } finally {
        if (!controller.signal.aborted) setLoadingScans(false);
      }
    }
    void loadScans();
    return () => controller.abort();
  }, []);

  async function generateReport(scanId: string): Promise<void> {
    setGeneratingId(scanId);
    setReport(null);
    setRequestDraft("");
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/reports?scanId=${encodeURIComponent(scanId)}`, { cache: "no-store" });
      const data = await response.json() as ReportResponse & { error?: string };
      if (!response.ok || !data.report || typeof data.informationRequestDraft !== "string") {
        throw new Error(data.error ?? "Тайлан үүсгэж чадсангүй.");
      }
      setReport(data.report);
      setRequestDraft(data.informationRequestDraft);
    } catch (reportError) {
      setError(reportError instanceof Error ? reportError.message : "Тайлан үүсгэх үед алдаа гарлаа.");
    } finally {
      setGeneratingId(null);
    }
  }

  async function copyDraft(): Promise<void> {
    try {
      await navigator.clipboard.writeText(requestDraft);
      setNotice("Хүсэлтийн төслийг санах ойд хууллаа.");
    } catch {
      setNotice("Хуулах боломжгүй байна. Текстийг сонгож гараар хуулна уу.");
    }
  }

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <div className="eyebrow">НОТЛОГООНД СУУРИЛСАН ЭКСПОРТ</div>
          <h1>Тайлан</h1>
          <p>Хадгалсан скан, эх сурвалж болон баталгаатай ажиглалтаас тайлан үүсгэнэ.</p>
        </div>
        <div className="report-header-actions">
          <a className="button button-secondary" href="/api/comparison/report"><Download size={15} /> Нэгдсэн тайлан</a>
          <span className="count-badge">МОНГОЛ ХЭЛ</span>
        </div>
      </section>

      <div className="principle-banner">
        <ShieldCheck size={18} />
        <p><strong>Автомат скан нь хууль зүйн дүгнэлт биш.</strong> Амжилтгүй скан нь мэдээлэл байхгүйг нотлохгүй; баталгаажаагүй төлөв хэвээр үлдэнэ.</p>
      </div>

      {error && <div className="scan-alert" role="alert"><AlertTriangle size={16} />{error}</div>}
      {notice && <p className="report-notice" role="status">{notice}</p>}

      <section className="panel table-panel report-scan-list">
        <div className="panel-heading">
          <div><h2>Хадгалсан сканууд</h2><p>Тайланг сонгосон сканы өгөгдлөөс шинээр үүсгэнэ.</p></div>
        </div>
        {loadingScans ? (
          <div className="report-empty compact-empty"><LoaderCircle className="spin" size={20} /><p>Сканы жагсаалтыг уншиж байна...</p></div>
        ) : scans.length === 0 ? (
          <div className="report-empty compact-empty"><FileText size={22} /><h2>Хадгалсан скан алга</h2><p>Тайлан үүсгэхийн тулд эхлээд скан хадгалсан байх шаардлагатай.</p></div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead><tr><th>Байгууллага</th><th>Скан огноо</th><th>Төлөв</th><th>Хуудас</th><th>Үйлдэл</th></tr></thead>
              <tbody>
                {scans.map((scan) => (
                  <tr key={scan.id}>
                    <td><strong>{organizations.find((item) => item.id === scan.organizationId)?.name ?? scan.organizationId}</strong><small>{scan.id}</small></td>
                    <td>{displayDate(scan.startedAt)}</td>
                    <td><span className={`status-pill ${scan.status === "completed" ? "status-published" : scan.status === "failed" ? "status-unverified" : ""}`}>{scanStatusLabels[scan.status]}</span></td>
                    <td>{scan.pagesScanned}</td>
                    <td>
                      <button
                        className="button button-secondary report-generate-button"
                        type="button"
                        disabled={generatingId !== null}
                        onClick={() => void generateReport(scan.id)}
                      >
                        {generatingId === scan.id ? <LoaderCircle className="spin" size={14} /> : <FileText size={14} />}
                        {generatingId === scan.id ? "Үүсгэж байна..." : "Тайлан үүсгэх"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {report && (
        <section className="page-stack report-preview">
          <div className="panel report-preview-heading">
            <div>
              <div className="eyebrow">ТАЙЛАНГИЙН УРЬДЧИЛСАН ХАРАХ</div>
              <h2>{report.organization.name}</h2>
              <p>Скан: {report.scan.id} · Үүсгэсэн: {displayDate(report.generatedAt)}</p>
            </div>
            <a className="button button-primary" href={`/api/reports?scanId=${encodeURIComponent(report.scan.id)}&format=pdf`}>
              <Download size={15} /> PDF татах
            </a>
          </div>

          <div className="report-summary-grid">
            <article className="panel report-summary"><span className="report-icon"><FileText size={18} /></span><span>Сканын төлөв</span><strong>{scanStatusLabels[report.scan.status]}</strong></article>
            <article className="panel report-summary"><span className="report-icon"><ShieldCheck size={18} /></span><span>Нотолгоо</span><strong>{report.evidence.length}</strong></article>
            <article className="panel report-summary"><span className="report-icon"><AlertTriangle size={18} /></span><span>Техникийн олдвор</span><strong>{report.complianceIssues.length}</strong></article>
          </div>

          <section className="panel report-content-panel">
            <h3>Хураангуй ба хамрах хүрээ</h3>
            <p>{report.summary}</p>
            <dl className="report-meta">
              <div><dt>Вэбсайт</dt><dd><a href={report.organization.website} target="_blank" rel="noreferrer">{report.organization.website}<ExternalLink size={12} /></a></dd></div>
              <div><dt>Ил тод байдлын URL</dt><dd><a href={report.organization.transparencyUrl} target="_blank" rel="noreferrer">{report.organization.transparencyUrl}<ExternalLink size={12} /></a></dd></div>
              <div><dt>Сканын хүрээ</dt><dd>{report.scan.scope}</dd></div>
              <div><dt>Оролдсон URL</dt><dd>{report.scan.attemptedUrls.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer">{url}<ExternalLink size={12} /></a>)}</dd></div>
            </dl>
          </section>

          <section className="panel report-content-panel">
            <h3>Баталгаажсан ажиглалтын бүртгэл</h3>
            <ul className="report-list">{report.observedFacts.map((fact, index) => <li key={`${index}-${fact}`}>{fact}</li>)}</ul>
            {report.findings.length > 0 && (
              <>
                <h4>Хуулийн шаардлагын төлөв</h4>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Ангилал</th><th>Төлөв</th><th>Тайлбар</th><th>Эх сурвалж</th></tr></thead>
                    <tbody>{report.findings.map(({ finding, requirement }) => (
                      <tr key={finding.id}>
                        <td>{requirement?.category ?? finding.legalRequirementId}{requirement?.articleReference ? ` · ${requirement.articleReference}` : ""}</td>
                        <td>{findingStatusLabels[finding.status]}</td>
                        <td>{finding.explanation}</td>
                        <td>{finding.sourceUrls.map((url) => <a className="report-source-link" key={url} href={url} target="_blank" rel="noreferrer">{url}<ExternalLink size={12} /></a>)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}
            {!report.legalBasisVerified && <p className="report-legal-limitation">Холбогдох эрх зүйн үндэслэлийг баталгаажуулах шаардлагатай.</p>}
          </section>

          <section className="panel report-content-panel">
            <h3>Техникийн олдвор ба нотолгоо</h3>
            {report.complianceIssues.length === 0 && report.evidence.length === 0 ? (
              <p className="report-neutral">Энэ сканд нотолгоо эсвэл техникийн олдвор хадгалагдаагүй. Эх сурвалжид хандаагүй/амжилтгүй болсон бол энэ нь мэдээлэл байхгүй гэсэн үг биш.</p>
            ) : (
              <div className="report-issue-list">
                {report.complianceIssues.map((issue) => (
                  <article className="report-issue" key={issue.id}>
                    <div className="report-issue-heading">
                      <strong>{complianceIssueTypeLabels[issue.type]}</strong>
                      <span>{complianceClassificationLabels[issue.classification]} · {complianceSeverityLabels[issue.severity]}</span>
                    </div>
                    <small>Нотолгооны ID: {issue.id}</small>
                    <p>{issue.explanation}</p>
                    <p className="report-evidence-meta">HTTP {issue.httpStatus ?? "бүртгэгдээгүй"} · {displayDate(issue.scannedAt)} · {issue.contentType ?? "Content-Type бүртгэгдээгүй"}</p>
                    <a className="report-source-link" href={issue.sourceUrl} target="_blank" rel="noreferrer">{issue.sourceUrl}<ExternalLink size={12} /></a>
                    {issue.documentUrl && <a className="report-source-link" href={issue.documentUrl} target="_blank" rel="noreferrer">{issue.documentUrl}<ExternalLink size={12} /></a>}
                    {issue.finalUrl && <p className="report-evidence-meta">Эцсийн URL: {issue.finalUrl}</p>}
                    {issue.redirects.length > 0 && <p className="report-evidence-meta">Шилжүүлэг: {issue.redirects.join(" → ")}</p>}
                    {issue.snippet && <blockquote>{issue.snippet}</blockquote>}
                    <small>Илрүүлэлтийн дүрэм: {issue.detectionRule}</small>
                  </article>
                ))}
                {report.evidence.map((item) => (
                  <article className="report-issue" key={item.id}>
                    <div className="report-issue-heading"><strong>{item.pageTitle || "Гарчиг бүртгэгдээгүй"}</strong><span>Нотолгоо · HTTP {item.httpStatus}</span></div>
                    <small>Нотолгооны ID: {item.id}</small>
                    <p>{item.snippet}</p>
                    <p className="report-evidence-meta">Скан: {displayDate(item.capturedAt)} · Нийтэлсэн огноо: {item.publishedAt ? displayDate(item.publishedAt) : "бүртгэгдээгүй"}</p>
                    <a className="report-source-link" href={item.url} target="_blank" rel="noreferrer">{item.url}<ExternalLink size={12} /></a>
                    {item.documentUrl && <a className="report-source-link" href={item.documentUrl} target="_blank" rel="noreferrer">{item.documentUrl}<ExternalLink size={12} /></a>}
                    {item.matchReasons.length > 0 && <small>Түлхүүр үгийн ажиглалт: {item.matchReasons.join("; ")}</small>}
                  </article>
                ))}
              </div>
            )}
            {report.documentChecks.length > 0 && (
              <>
                <h4>Баримтын шалгалт ба хязгаарлалт</h4>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Баримт</th><th>HTTP / Content-Type</th><th>Задлалтын үр дүн</th><th>Эх сурвалж</th></tr></thead>
                    <tbody>{report.documentChecks.map((check) => (
                      <tr key={`${check.sourceUrl}:${check.url}`}>
                        <td>{check.label || "Нэргүй холбоос"}</td>
                        <td>{check.httpStatus ?? "Бүртгэгдээгүй"} / {check.contentType ?? "Бүртгэгдээгүй"}</td>
                        <td>{check.pdfAnalysis
                          ? `Гарчиг: ${check.pdfAnalysis.title ?? "Бүртгэгдээгүй"}; текст: ${check.pdfAnalysis.textLength}; хэсэг: ${check.pdfAnalysis.textSnippet || "бүртгэгдээгүй"}; хуудас: ${check.pdfAnalysis.pageCount}; зурагт байх магадлал: ${check.pdfAnalysis.likelyScanned ? "тийм" : "үгүй"}; нийтэлсэн: ${check.pdfAnalysis.publishedAt ? displayDate(check.pdfAnalysis.publishedAt) : "огноо бүртгэгдээгүй"}; алдаа: ${check.pdfAnalysis.extractionError ?? "байхгүй"}`
                          : `Шалгасан: ${displayDate(check.checkedAt)}; эцсийн URL: ${check.finalUrl ?? "бүртгэгдээгүй"}; шилжүүлэг: ${check.redirects.join(" → ") || "байхгүй"}; алдаа: ${check.pdfError ?? check.error ?? "бүртгэгдээгүй"}`}</td>
                        <td><a className="report-source-link" href={check.url} target="_blank" rel="noreferrer">{check.url}<ExternalLink size={12} /></a></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {report.aiAnalysis && (
            <section className="panel report-content-panel">
              <h3>AI тайлбар <span className="report-ai-label">Тайлбар - факт биш</span></h3>
              <p><strong>Хураангуй:</strong> {report.aiAnalysis.summary.text}</p>
              {report.aiAnalysis.observedFacts.map((item, index) => (
                <p className="report-ai-text" key={`fact-${index}-${item.text}`}>Ажиглалт: {item.text} <small>Нотолгоо: {item.evidenceIds.join(", ")}</small></p>
              ))}
              <h4>Тайлбар ба боломжит эрсдэл</h4>
              {[...report.aiAnalysis.interpretations, ...report.aiAnalysis.potentialRisks].map((item, index) => (
                <p className="report-ai-text" key={`${index}-${item.text}`}>{item.text} <small>Нотолгоо: {item.evidenceIds.join(", ")}</small></p>
              ))}
              {report.aiAnalysis.verificationNeeded.length > 0 && (
                <>
                  <h4>Нэмэлтээр нягтлах</h4>
                  <ul className="report-list">{report.aiAnalysis.verificationNeeded.map((item) => <li key={item}>{item}</li>)}</ul>
                </>
              )}
              {report.aiAnalysis.followUpActions.length > 0 && (
                <>
                  <h4>AI-аас санал болгосон дараагийн алхам</h4>
                  <ul className="report-list">{report.aiAnalysis.followUpActions.map((item) => <li key={item}>{item}</li>)}</ul>
                </>
              )}
              {report.aiAnalysis.evidenceSources.map((source) => (
                <a className="report-source-link" key={source.id} href={source.url} target="_blank" rel="noreferrer">
                  {source.id} · {source.label} <ExternalLink size={12} />
                </a>
              ))}
              <p className="report-neutral">{report.aiAnalysis.legalLimitation}</p>
            </section>
          )}

          <section className="panel report-content-panel">
            <h3>Нягтлах зөвлөмж ба хязгаарлалт</h3>
            <ul className="report-list">{report.recommendations.map((item) => <li key={item}>{item}</li>)}</ul>
            {report.limitations.length > 0 && (
              <>
                <h4>Баталгаажаагүй хэсэг, техникийн хязгаарлалт</h4>
                <ul className="report-list">{report.limitations.map((item) => <li key={item}>{item}</li>)}</ul>
              </>
            )}
          </section>

          <section className="panel report-content-panel">
            <div className="panel-heading report-request-heading">
              <div><h3>Мэдээлэл хүсэх бичгийн төсөл</h3><p>Засварлаж хуулж эсвэл файл болгон татаж авна. Автоматаар илгээхгүй.</p></div>
              <div className="report-request-actions">
                <button className="button button-secondary" type="button" onClick={() => void copyDraft()}><Copy size={14} /> Хуулах</button>
                <button className="button button-secondary" type="button" onClick={() => downloadTextFile(requestDraft, report.scan.id)}><Download size={14} /> Татах</button>
              </div>
            </div>
            <textarea
              aria-label="Засварлаж болох мэдээлэл хүсэх бичгийн төсөл"
              className="report-request-textarea"
              value={requestDraft}
              onChange={(event) => setRequestDraft(event.target.value)}
              rows={18}
            />
          </section>
        </section>
      )}

      {!loadingScans && scans.length > 0 && !report && !error && (
        <div className="report-empty panel"><FileText size={24} /><h2>Скан сонгоно уу</h2><p>Жагсаалтаас тайлан үүсгэх сканыг сонгоход дэлгэрэнгүй харагдана.</p></div>
      )}
    </div>
  );
}
