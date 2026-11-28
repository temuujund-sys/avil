"use client";

import { useEffect, useMemo, useState } from "react";
import { ExternalLink, FileSearch, Search, ShieldAlert } from "lucide-react";
import { AiAnalysisPanel, type AiAnalysisOption } from "@/components/ai-analysis-panel";
import {
  complianceClassificationLabels,
  complianceIssueTypeLabels,
  complianceIssues as seedComplianceIssues,
  complianceSeverityLabels,
  findings as seedFindings,
  findingStatusLabels,
  legalRequirements,
  organizations,
} from "@/lib/data";
import type {
  ComplianceIssue,
  ComplianceIssueClassification,
  ComplianceIssueType,
  Finding,
  FindingStatus,
  ScanResult,
} from "@/types";

const filters: Array<{ value: FindingStatus | "all"; label: string }> = [
  { value: "all", label: "Бүгд" },
  { value: "published", label: "Нийтэлсэн" },
  { value: "outdated", label: "Хугацаа хоцорсон" },
  { value: "not_found", label: "Олдоогүй" },
  { value: "unverified", label: "Баталгаажаагүй" },
];

const complianceStatuses: Array<{ value: ComplianceIssueClassification | "all"; label: string }> = [
  { value: "all", label: "Бүх баталгаажуулалтын төлөв" },
  { value: "confirmed_technical_issue", label: complianceClassificationLabels.confirmed_technical_issue },
  { value: "potential_transparency_gap", label: complianceClassificationLabels.potential_transparency_gap },
  { value: "manual_review", label: complianceClassificationLabels.manual_review },
  { value: "unverified", label: complianceClassificationLabels.unverified },
];

export function FindingsPage() {
  const [status, setStatus] = useState<FindingStatus | "all">("all");
  const [issueType, setIssueType] = useState<ComplianceIssueType | "all">("all");
  const [issueStatus, setIssueStatus] = useState<ComplianceIssueClassification | "all">("all");
  const [query, setQuery] = useState("");
  const [findings, setFindings] = useState<Finding[]>(seedFindings);
  const [complianceIssues, setComplianceIssues] = useState<ComplianceIssue[]>(seedComplianceIssues);
  const [scans, setScans] = useState<ScanResult[]>([]);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/scan", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Сканын мэдээллийг татаж чадсангүй.");
        const data = await response.json() as { findings?: Finding[]; complianceIssues?: ComplianceIssue[]; scans?: ScanResult[] };
        if (active && Array.isArray(data.findings)) setFindings(data.findings);
        if (active && Array.isArray(data.complianceIssues)) setComplianceIssues(data.complianceIssues);
        if (active && Array.isArray(data.scans)) setScans(data.scans);
      })
      .catch((cause: unknown) => {
        console.error("Сканын илэрцийн жагсаалт уншигдсангүй.", cause);
        if (active) setLoadError(cause instanceof Error ? cause.message : "Сканын мэдээллийг татаж чадсангүй.");
      });
    return () => { active = false; };
  }, []);

  const visibleFindings = useMemo(() => findings.filter((finding) => {
    const organization = organizations.find((item) => item.id === finding.organizationId);
    const requirement = legalRequirements.find((item) => item.id === finding.legalRequirementId);
    const text = `${organization?.name ?? ""} ${requirement?.articleReference ?? ""} ${finding.explanation}`.toLowerCase();
    return (status === "all" || finding.status === status) && text.includes(query.toLowerCase());
  }), [findings, query, status]);
  const visibleComplianceIssues = useMemo(() => complianceIssues.filter((issue) => {
    const text = [
      issue.organizationName,
      complianceIssueTypeLabels[issue.type],
      complianceClassificationLabels[issue.classification],
      issue.explanation,
      issue.snippet,
      issue.sourceUrl,
      issue.documentUrl ?? "",
    ].join(" ").toLocaleLowerCase("mn");
    return (issueType === "all" || issue.type === issueType) &&
      (issueStatus === "all" || issue.classification === issueStatus) &&
      text.includes(query.toLocaleLowerCase("mn"));
  }), [complianceIssues, issueType, issueStatus, query]);
  const analysisOptions = useMemo<AiAnalysisOption[]>(() => {
    const scanIds = new Set([
      ...findings.map((item) => item.scanId),
      ...complianceIssues.map((item) => item.scanId),
    ]);
    return [...scans]
      .filter((scan) => scanIds.has(scan.id))
      .reverse()
      .map((scan) => ({
        scanId: scan.id,
        label: `${organizations.find((item) => item.id === scan.organizationId)?.name ?? "Байгууллага"} · ${new Date(scan.startedAt).toLocaleString("mn-MN")}`,
      }));
  }, [complianceIssues, findings, scans]);

  return (
    <div className="page-stack">
      <section className="welcome-row"><div><div className="eyebrow">НОТЛОГООНД СУУРИЛСАН БҮРТГЭЛ</div><h1>Илэрсэн зөрүү</h1><p>Холбоос, баримт бичиг болон агуулгын чанарын ажиглалт.</p></div><div className="count-badge">{complianceIssues.length + findings.length} бүртгэл</div></section>
      <div className="principle-banner"><ShieldAlert size={18} /><p><strong>Баталгаажсан баримт ба боломжит эрсдэлийг ялгана.</strong> “Олдоогүй” төлөв нь зөвхөн тухайн шалгалтын үеийн ажиглалт бөгөөд өөрөө зөрчил, авлигын нотолгоо биш.</p></div>
      {loadError && <p className="scan-alert" role="alert">{loadError}</p>}
      <AiAnalysisPanel options={analysisOptions} />
      <section className="findings-section">
        <div className="panel-heading"><div><h2>Ил тод байдлын чанарын шалгалт</h2><p>Техникийн асуудал, боломжит эрсдэл болон хүн нягтлах шаардлагатай ажиглалт.</p></div><span className="count-badge">{visibleComplianceIssues.length} илрүүлэлт</span></div>
        <section className="panel finding-filter-panel compliance-filter-panel">
          <div className="search-control"><Search size={17} /><input aria-label="Илэрц хайх" placeholder="Байгууллага, ангилал, эх сурвалжаар хайх..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
          <div className="compliance-filters">
            <label className="select-control">Асуудлын төрөл<select aria-label="Асуудлын төрлөөр шүүх" value={issueType} onChange={(event) => setIssueType(event.target.value as ComplianceIssueType | "all")}>
              <option value="all">Бүх төрлийн асуудал</option>
              {(Object.keys(complianceIssueTypeLabels) as ComplianceIssueType[]).map((type) => <option value={type} key={type}>{complianceIssueTypeLabels[type]}</option>)}
            </select></label>
            <label className="select-control">Баталгаажуулалт<select aria-label="Баталгаажуулалтын төлөвөөр шүүх" value={issueStatus} onChange={(event) => setIssueStatus(event.target.value as ComplianceIssueClassification | "all")}>
              {complianceStatuses.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
            </select></label>
          </div>
        </section>
        <section className="panel findings-panel">
          {visibleComplianceIssues.length === 0 ? (
            <div className="table-empty findings-empty"><div className="empty-icon"><FileSearch size={21} /></div><strong>{complianceIssues.length === 0 ? "Чанарын илрүүлэлт бүртгэгдээгүй" : "Шүүлтэд тохирох илрүүлэлт алга"}</strong><span>{complianceIssues.length === 0 ? "Энэ нь шалгасан эх сурвалж асуудалгүй гэсэн баталгаа биш. Скан амжилтгүй эсвэл хүрээ хязгаарлагдсан байж болно." : "Өөр шүүлт сонгох эсвэл хайлтын үгээ өөрчилнө үү."}</span></div>
          ) : visibleComplianceIssues.map((issue) => (
            <article className="finding-card compliance-issue-card" key={issue.id}>
              <div className="finding-card-head">
                <strong>{issue.organizationName}</strong>
                <span className={`status-pill compliance-status compliance-status-${issue.classification}`}>{complianceClassificationLabels[issue.classification]}</span>
              </div>
              <div className="finding-meta">
                <span>Асуудал: {complianceIssueTypeLabels[issue.type]}</span>
                <span>Ноцтой байдал: {complianceSeverityLabels[issue.severity]}</span>
                <span>Итгэлцэл: {issue.confidence === "high" ? "Өндөр" : issue.confidence === "medium" ? "Дунд" : "Бага"}</span>
                <span>HTTP: {issue.httpStatus ?? "Тодорхойгүй"}</span>
                <span>Шалгасан: {new Date(issue.scannedAt).toLocaleString("mn-MN")}</span>
              </div>
              <p>{issue.explanation}</p>
              {issue.snippet && <blockquote className="finding-evidence-snippet">{issue.snippet}</blockquote>}
              <small className="finding-detection-rule">Илрүүлэлтийн дүрэм: {issue.detectionRule}{issue.publishedAt ? ` · Ил тод огноо: ${new Date(issue.publishedAt).toLocaleDateString("mn-MN")}` : ""}{issue.extractedTextLength !== undefined ? ` · Ялгасан текст: ${issue.extractedTextLength} тэмдэгт` : ""}{issue.pageCount !== undefined ? ` · PDF: ${issue.pageCount} хуудас` : ""}</small>
              {issue.extractionError && <small className="finding-extraction-error">Задлалтын алдаа: {issue.extractionError}</small>}
              <div className="finding-source-links">
                <a href={issue.sourceUrl} target="_blank" rel="noreferrer">Эх хуудас <ExternalLink size={14} /></a>
                {issue.documentUrl && <a href={issue.documentUrl} target="_blank" rel="noreferrer">Баримт <ExternalLink size={14} /></a>}
                {issue.finalUrl && issue.finalUrl !== issue.sourceUrl && <a href={issue.finalUrl} target="_blank" rel="noreferrer">Эцсийн URL <ExternalLink size={14} /></a>}
                {issue.redirects.map((url, index) => <a href={url} target="_blank" rel="noreferrer" key={`${url}-${index}`}>Шилжүүлэг {index + 1} <ExternalLink size={14} /></a>)}
              </div>
            </article>
          ))}
        </section>
      </section>

      <section className="findings-section">
        <div className="panel-heading"><div><h2>Хуулийн шаардлагын ажиглалт</h2><p>Түлхүүр үгийн илрэл нь хуульд нийцсэнийг дангаараа батлахгүй.</p></div><span className="count-badge">{visibleFindings.length} ажиглалт</span></div>
        <section className="panel finding-filter-panel">
          <div className="filter-tabs" role="group" aria-label="Хуулийн ажиглалтын төлөвөөр шүүх">
            {filters.map((item) => <button key={item.value} type="button" className={`filter-tab${status === item.value ? " selected" : ""}`} onClick={() => setStatus(item.value)}>{item.label}<span>{item.value === "all" ? findings.length : findings.filter((finding) => finding.status === item.value).length}</span></button>)}
          </div>
        </section>
        <section className="panel findings-panel">
          {visibleFindings.length === 0 ? (
            <div className="table-empty findings-empty"><div className="empty-icon"><FileSearch size={21} /></div><strong>{findings.length === 0 ? "Одоогоор ажиглалт бүртгэгдээгүй" : "Шүүлтэд тохирох ажиглалт алга"}</strong><span>{findings.length === 0 ? "Бодит шалгалтын үр дүн гараагүй байна." : "Өөр төлөв сонгоно уу."}</span></div>
          ) : visibleFindings.map((finding) => {
            const organization = organizations.find((item) => item.id === finding.organizationId);
            const requirement = legalRequirements.find((item) => item.id === finding.legalRequirementId);
            return <article className="finding-card" key={finding.id}>
              <div className="finding-card-head"><strong>{organization?.name ?? "Бүртгэлгүй байгууллага"}</strong><span className={`status-pill status-${finding.status}`}>{findingStatusLabels[finding.status]}</span></div>
              <div className="finding-meta"><span>Ангилал: {requirement?.category ?? "Тодорхойлоогүй"}</span><span>Хуулийн заалт: {requirement?.articleReference || "Тодорхойлоогүй"}</span><span>Шалгасан огноо: {finding.scanDate}</span></div>
              <p>{finding.explanation}</p>
              {finding.evidence
                ? <a href={finding.evidence.url} target="_blank" rel="noreferrer">Нотолгооны эх сурвалж <ExternalLink size={14} /></a>
                : finding.sourceUrls.map((url) => <a href={url} target="_blank" rel="noreferrer" key={url}>Шалгасан эх сурвалж <ExternalLink size={14} /></a>)}
            </article>;
          })}
        </section>
      </section>
    </div>
  );
}
