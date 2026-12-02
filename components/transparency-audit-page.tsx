"use client";

import { useEffect, useState } from "react";
import { AlertCircle, ExternalLink, LoaderCircle, ScanSearch, ShieldCheck } from "lucide-react";
import type {
  Organization,
  OrganizationAvailability,
  TransparencyAuditReport,
  TransparencyAuditRequirement,
} from "@/types";

interface AuditSelectionResponse {
  organization?: Organization;
  requirements?: TransparencyAuditRequirement[];
  report?: TransparencyAuditReport;
  limitation?: string;
  error?: string;
}

const auditStatusLabels = {
  FOUND: "Олдсон",
  NOT_FOUND: "Олдоогүй",
  UNABLE_TO_VERIFY: "Баталгаажуулах боломжгүй",
} as const;

const auditStatusClasses = {
  FOUND: "status-published",
  NOT_FOUND: "status-not_found",
  UNABLE_TO_VERIFY: "status-unverified",
} as const;

export function TransparencyAuditPage() {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [requirements, setRequirements] = useState<TransparencyAuditRequirement[]>([]);
  const [report, setReport] = useState<TransparencyAuditReport>();
  const [limitation, setLimitation] = useState("");
  const [loadingOrganizations, setLoadingOrganizations] = useState(true);
  const [loadingSelection, setLoadingSelection] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/organizations", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json() as { organizations?: Organization[]; error?: string };
        if (!response.ok || !Array.isArray(payload.organizations)) {
          throw new Error(payload.error ?? "Байгууллагын мэдээллийг уншиж чадсангүй.");
        }
        if (active) setOrganizations(payload.organizations);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Байгууллагын мэдээллийг уншиж чадсангүй.");
      })
      .finally(() => {
        if (active) setLoadingOrganizations(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    const controller = new AbortController();
    void fetch(`/api/transparency-audit?organizationId=${encodeURIComponent(organizationId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json() as AuditSelectionResponse;
        if (!response.ok || !payload.organization || !Array.isArray(payload.requirements)) {
          throw new Error(payload.error ?? "Аудитын шаардлагыг уншиж чадсангүй.");
        }
        setRequirements(payload.requirements);
        setReport(payload.report);
        setLimitation(payload.limitation ?? "");
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Аудитын шаардлагыг уншиж чадсангүй.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingSelection(false);
      });
    return () => controller.abort();
  }, [organizationId]);

  async function runAudit(): Promise<void> {
    if (!organizationId || isAuditing || requirements.length === 0) return;
    setIsAuditing(true);
    setError("");
    try {
      const availabilityResponse = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId }),
      });
      const availabilityPayload = await availabilityResponse.json() as {
        availability?: OrganizationAvailability;
        error?: string;
      };
      if (!availabilityResponse.ok || availabilityPayload.availability?.status !== "available") {
        throw new Error(availabilityPayload.error ?? "Бүртгэлтэй эх сурвалж боломжгүй байна.");
      }

      const response = await fetch("/api/transparency-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId }),
      });
      const payload = await response.json() as { report?: TransparencyAuditReport; error?: string };
      if (!response.ok || !payload.report) {
        throw new Error(payload.error ?? "Аудит ажиллуулах үед алдаа гарлаа.");
      }
      setReport(payload.report);
    } catch (cause) {
      console.error("Ил тод байдлын аудит амжилтгүй.", cause);
      setError(cause instanceof Error ? cause.message : "Ил тод байдлын аудит амжилтгүй.");
    } finally {
      setIsAuditing(false);
    }
  }

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <div className="eyebrow">ШААРДЛАГАД СУУРИЛСАН ШАЛГАЛТ</div>
          <h1>Ил тод байдлын аудит</h1>
          <p>Байгууллагын төрөлд хамаарах, эх сурвалжтай шаардлага бүрийг бүртгэлтэй сайтаас шалгана.</p>
        </div>
      </section>

      <div className="principle-banner">
        <ShieldCheck size={18} />
        <p><strong>“Олдоогүй” нь зөвхөн хангалттай crawl хамрах хүрээнд хэрэглэгдэнэ.</strong> Хуулийн эх сурвалж эсвэл сайтын хамрах хүрээ баталгаагүй бол дүгнэлтийг “Баталгаажуулах боломжгүй” гэж тэмдэглэнэ. Энэ нь зөрчил тогтоосон дүгнэлт биш.</p>
      </div>

      {error && <div className="scan-alert" role="alert"><AlertCircle size={17} /><span>{error}</span></div>}

      <section className="panel audit-controls">
        <label className="scan-organization-select">
          Байгууллага
          <select
            value={organizationId}
            onChange={(event) => {
              const nextOrganizationId = event.target.value;
              setRequirements([]);
              setReport(undefined);
              setLimitation("");
              setError("");
              setLoadingSelection(Boolean(nextOrganizationId));
              setOrganizationId(nextOrganizationId);
            }}
            disabled={loadingOrganizations || isAuditing}
          >
            <option value="">{loadingOrganizations ? "Уншиж байна..." : "Байгууллага сонгоно уу"}</option>
            {organizations.map((organization) => (
              <option value={organization.id} key={organization.id}>{organization.name}</option>
            ))}
          </select>
        </label>
        {organizationId && (
          <div className="audit-source">
            <span>Бүртгэлтэй ил тод байдлын URL</span>
            <a href={organizations.find((item) => item.id === organizationId)?.transparencyUrl} target="_blank" rel="noreferrer">
              {organizations.find((item) => item.id === organizationId)?.transparencyUrl}<ExternalLink size={13} />
            </a>
          </div>
        )}
        <button
          className={`button ${isAuditing ? "button-disabled" : "button-primary"}`}
          type="button"
          onClick={() => void runAudit()}
          disabled={!organizationId || loadingSelection || isAuditing || requirements.length === 0}
        >
          {isAuditing ? <LoaderCircle className="spin" size={17} /> : <ScanSearch size={17} />}
          {isAuditing ? "Аудит үргэлжилж байна..." : "Шаардлагуудыг шалгах"}
        </button>
      </section>

      {limitation && <div className="inline-message" role="status">{limitation}</div>}
      {loadingSelection && <div className="panel comparison-loading"><LoaderCircle className="spin" size={20} /> Шаардлага болон өмнөх үр дүнг уншиж байна...</div>}

      {!loadingSelection && organizationId && requirements.length === 0 && !limitation && (
        <div className="panel table-empty compact-empty">
          <strong>Баталгаажсан шаардлага бүртгэгдээгүй байна</strong>
          <span>Сонгосон байгууллагын төрөл болон хууль зүйн applicability-г MongoDB дахь шаардлагатай тулгаж шалгана.</span>
        </div>
      )}

      {report && (
        <section className="page-stack" aria-live="polite">
          <section className="audit-counts" aria-label="Аудитын дүн">
            {(["FOUND", "NOT_FOUND", "UNABLE_TO_VERIFY"] as const).map((status) => (
              <article className="panel audit-count" key={status}>
                <span>{auditStatusLabels[status]}</span>
                <strong>{report.counts[status]}</strong>
              </article>
            ))}
          </section>
          <section className="panel table-panel">
            <div className="panel-heading">
              <div>
                <h2>Шалгасан шаардлага</h2>
                <p>{report.counts.FOUND} of {report.items.length} олдсон · сүүлийн аудит {new Date(report.scan.completedAt ?? report.scan.startedAt).toLocaleString("mn-MN")}</p>
              </div>
            </div>
            <div className="audit-requirements">
              {report.items.map((item) => (
                <article className="audit-requirement" key={item.requirementId}>
                  <div className="finding-card-head">
                    <strong>{item.requirementName}</strong>
                    <span className={`status-pill ${auditStatusClasses[item.status]}`}>{auditStatusLabels[item.status]}</span>
                  </div>
                  <p className="audit-law-citation">
                    {item.lawTitle} · {item.articleReference}
                    <a href={item.legalSourceUrl} target="_blank" rel="noreferrer" aria-label="Хуулийн эх сурвалжийг нээх"><ExternalLink size={13} /></a>
                  </p>
                  {item.legalSourceText
                    ? <blockquote className="audit-legal-text">{item.legalSourceText}</blockquote>
                    : <p className="audit-reason">Энэ заалтын эх текстийн бүртгэл олдсонгүй.</p>}
                  {!item.legalSourceVerified && (
                    <p className="audit-reason">
                      {item.legalSourceVerificationNote ?? "Эх сурвалж эсвэл мөрдөх хувилбар баталгаажаагүй."}
                    </p>
                  )}
                  {item.evidence.map((evidence) => (
                    <div className="audit-evidence" key={evidence.id}>
                      <strong>{evidence.pageTitle || "Баримтын гарчиг бүртгэгдээгүй"}</strong>
                      <a href={evidence.url} target="_blank" rel="noreferrer">Эх хуудас нээх <ExternalLink size={12} /></a>
                      {evidence.documentUrl && <a href={evidence.documentUrl} target="_blank" rel="noreferrer">Баримт нээх <ExternalLink size={12} /></a>}
                      <blockquote>{evidence.snippet}</blockquote>
                    </div>
                  ))}
                  {item.status === "UNABLE_TO_VERIFY" && item.reason && <p className="audit-reason">{item.reason}</p>}
                  {item.status === "NOT_FOUND" && <p className="audit-reason">Хангалттай гэж баталгаажсан crawl хамрах хүрээнд түлхүүр үгийн нотолгоо олдсонгүй.</p>}
                </article>
              ))}
            </div>
          </section>
        </section>
      )}
    </div>
  );
}
