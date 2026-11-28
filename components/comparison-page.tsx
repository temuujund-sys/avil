"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Download, ExternalLink, LoaderCircle, ShieldCheck } from "lucide-react";
import {
  availabilityStatusLabels,
  legalRequirements,
  pilotFindingStatusLabels,
} from "@/lib/data";
import type { ComparisonData, PilotFindingStatus } from "@/types";

const pilotStatuses: PilotFindingStatus[] = [
  "FOUND",
  "POSSIBLE_GAP",
  "OUTDATED",
  "INCOMPLETE",
  "UNVERIFIED",
  "RESTRICTED_OR_EXEMPT",
];

const statusClass: Record<PilotFindingStatus, string> = {
  FOUND: "status-published",
  POSSIBLE_GAP: "status-not_found",
  OUTDATED: "status-outdated",
  INCOMPLETE: "status-outdated",
  UNVERIFIED: "status-unverified",
  RESTRICTED_OR_EXEMPT: "status-neutral",
};

function formatDate(value?: string): string {
  if (!value) return "Бүртгэгдээгүй";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("mn-MN");
}

export function ComparisonPage() {
  const [comparison, setComparison] = useState<ComparisonData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [organizationId, setOrganizationId] = useState("all");
  const [requirementId, setRequirementId] = useState("all");
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/comparison", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const data = await response.json() as ComparisonData & { error?: string };
        if (!response.ok || !Array.isArray(data.institutions)) {
          throw new Error(data.error ?? "Харьцуулалтын мэдээллийг уншиж чадсангүй.");
        }
        setComparison(data);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          console.error("Харьцуулалтын мэдээллийг уншиж чадсангүй.", cause);
          setError(cause instanceof Error ? cause.message : "Харьцуулалтын мэдээллийг уншиж чадсангүй.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const filteredFindings = useMemo(() => {
    if (!comparison) return [];
    return comparison.institutions
      .filter((institution) => organizationId === "all" || institution.organization.id === organizationId)
      .flatMap((institution) => institution.findings.map((finding) => ({
        organization: institution.organization,
        finding,
      })))
      .filter(({ finding }) =>
        (requirementId === "all" || finding.requirementId === requirementId) &&
        (status === "all" || finding.status === status) &&
        (!date || finding.scanTimestamp?.slice(0, 10) === date),
      );
  }, [comparison, date, organizationId, requirementId, status]);

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <div className="eyebrow">ГУРВАН БАЙГУУЛЛАГЫН ПИЛОТ</div>
          <h1>Байгууллагын харьцуулалт</h1>
          <p>Ижил шалгуурыг байгууллагын төрөл болон баталгаажсан сканы хүрээнд харуулна.</p>
        </div>
        <a className="button button-primary" href="/api/comparison/report">
          <Download size={16} /> Нэгдсэн тайлан татах
        </a>
      </section>

      <div className="principle-banner">
        <ShieldCheck size={18} />
        <p><strong>Энэ нь авлигын оноо биш.</strong> Хамрах хүрээний хувь нь боломжит шаардлагын жагсаалтаас хэдийг баталгаажуулж чадсаныг илэрхийлнэ. UNVERIFIED үр дүнг боломжит зөрүү гэж тооцохгүй.</p>
      </div>

      {error && <div className="scan-alert" role="alert"><AlertCircle size={16} />{error}</div>}
      {loading && <div className="panel comparison-loading"><LoaderCircle className="spin" size={20} /> Харьцуулалтыг уншиж байна...</div>}

      {comparison && (
        <>
          <section className="comparison-cards">
            {comparison.institutions.map((institution) => (
              <article className="panel comparison-card" key={institution.organization.id}>
                <div className="panel-heading">
                  <div><h2>{institution.organization.name}</h2><p>{institution.organization.websitePurpose ?? institution.organization.website}</p></div>
                  <span className={`status-pill availability-${institution.availability?.status ?? "unverified"}`}>
                    {availabilityStatusLabels[institution.availability?.status ?? "unverified"]}
                  </span>
                </div>
                <div className="comparison-card-meta">
                  <a href={institution.organization.website} target="_blank" rel="noreferrer">{institution.organization.website}<ExternalLink size={12} /></a>
                  <span>Скан: {institution.latestScan ? `${institution.latestScan.status} · ${formatDate(institution.latestScan.completedAt ?? institution.latestScan.startedAt)}` : "Одоогоор скан хийгдээгүй"}</span>
                </div>
                <div className="comparison-coverage"><span>Баталгаажуулсан хамрах хүрээ</span><strong>{institution.coveragePercentage === null ? "—" : `${institution.coveragePercentage}%`}</strong></div>
                <div className="comparison-counts">
                  {pilotStatuses.map((item) => <div key={item}><span>{pilotFindingStatusLabels[item]}</span><strong>{institution.counts[item]}</strong></div>)}
                </div>
                <small className="comparison-count-note">{institution.requirementsChecked}/{institution.requirementCount} шалгуурт баталгаатай ангилал үүссэн. Хуулийн хэрэглээ баталгаажаагүй шаардлага UNVERIFIED хэвээр байна.</small>
              </article>
            ))}
          </section>

          <section className="panel comparison-dimensions">
            <div className="panel-heading"><div><h2>Үнэлгээний хэмжээсүүд</h2><p>Resolution 41 framework нь эрх зүйн эхээр бүрэн баталгаажаагүй тул автомат үнэлгээнд ашиглахгүй.</p></div></div>
            <div className="dimension-grid">
              {comparison.dimensions.map((dimension) => <article key={dimension.id}>
                <strong>{dimension.name}</strong><span>{dimension.description}</span>
                <small>{dimension.verificationNote ?? "Эрх зүйн нягтлал шаардлагатай."}</small>
              </article>)}
            </div>
          </section>

          <section className="panel comparison-filter-panel">
            <div className="panel-heading"><div><h2>Шаардлагын ажиглалт</h2><p>Зөвхөн хамгийн сүүлийн хадгалсан сканы үр дүнг харуулна.</p></div><span className="result-count">{filteredFindings.length} мөр</span></div>
            <div className="comparison-filters">
              <label>Байгууллага<select value={organizationId} onChange={(event) => setOrganizationId(event.target.value)}><option value="all">Бүх байгууллага</option>{comparison.institutions.map((item) => <option key={item.organization.id} value={item.organization.id}>{item.organization.name}</option>)}</select></label>
              <label>Хуулийн шаардлага<select value={requirementId} onChange={(event) => setRequirementId(event.target.value)}><option value="all">Бүх шаардлага</option>{legalRequirements.map((item) => <option key={item.id} value={item.id}>{item.category}</option>)}</select></label>
              <label>Төлөв<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Бүх төлөв</option>{pilotStatuses.map((item) => <option key={item} value={item}>{pilotFindingStatusLabels[item]}</option>)}</select></label>
              <label>Скан огноо<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
            </div>
            {filteredFindings.length === 0 ? (
              <div className="table-empty compact-empty"><strong>Сонгосон шүүлтүүрт ажиглалт алга</strong><span>Бодит скан хийгдээгүй эсвэл сонгосон шалгуурт үр дүн бүртгэгдээгүй байна.</span></div>
            ) : (
              <div className="table-scroll"><table><thead><tr><th>БАЙГУУЛЛАГА</th><th>ШААРДЛАГА</th><th>ЭРХ ЗҮЙН ЭШЛЭЛ</th><th>ТӨЛӨВ</th><th>НОТОЛГОО</th><th>СКАН</th></tr></thead><tbody>
                {filteredFindings.map(({ organization, finding }) => {
                  const requirement = legalRequirements.find((item) => item.id === finding.requirementId);
                  return <tr key={`${organization.id}-${finding.requirementId}`}>
                    <td>{organization.name}</td>
                    <td>{requirement?.category ?? finding.requirementId}</td>
                    <td>{finding.legalReference ?? "Холбогдох эрх зүйн үндэслэлийг баталгаажуулах шаардлагатай."}</td>
                    <td><span className={`status-pill ${statusClass[finding.status]}`}>{pilotFindingStatusLabels[finding.status]}</span><small>{finding.confidence === "low" ? "Бага итгэлцэл" : finding.confidence === "medium" ? "Дунд итгэлцэл" : "Өндөр итгэлцэл"}</small></td>
                    <td>{finding.evidenceUrls.length > 0
                      ? finding.evidenceUrls.map((url) => <a className="comparison-evidence-link" href={url} target="_blank" rel="noreferrer" key={url}>{url}<ExternalLink size={11} /></a>)
                      : finding.checkedUrls.length > 0
                        ? <><small>Нотолгоо олдоогүй; шалгасан URL:</small>{finding.checkedUrls.map((url) => <a className="comparison-evidence-link" href={url} target="_blank" rel="noreferrer" key={url}>{url}<ExternalLink size={11} /></a>)}</>
                        : "Бүртгэгдээгүй"}</td>
                    <td>{formatDate(finding.scanTimestamp)}</td>
                  </tr>;
                })}
              </tbody></table></div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
