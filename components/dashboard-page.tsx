"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Clock3,
  FileCheck2,
  ScanSearch,
  ShieldCheck,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  legalRequirements,
  pilotFindingStatusLabels,
  pilotOrganizations,
} from "@/lib/data";
import type { ComparisonData, PilotFindingStatus } from "@/types";

const statusColors: Record<PilotFindingStatus, string> = {
  FOUND: "#25815f",
  POSSIBLE_GAP: "#d56c5c",
  OUTDATED: "#d39a2e",
  INCOMPLETE: "#bd8d49",
  UNVERIFIED: "#718096",
  RESTRICTED_OR_EXEMPT: "#826e9d",
};
const statuses: PilotFindingStatus[] = ["FOUND", "POSSIBLE_GAP", "OUTDATED", "INCOMPLETE", "UNVERIFIED", "RESTRICTED_OR_EXEMPT"];

export function DashboardPage() {
  const [comparison, setComparison] = useState<ComparisonData | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    void fetch("/api/comparison", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Байгууллагын харьцуулалтыг татаж чадсангүй.");
        const data = await response.json() as ComparisonData & { error?: string };
        if (!active) return;
        if (!Array.isArray(data.institutions)) throw new Error(data.error ?? "Харьцуулалтын хариу буруу байна.");
        setComparison(data);
      })
      .catch((cause: unknown) => {
        console.error("Ерөнхий самбарын харьцуулалтыг татаж чадсангүй.", cause);
        if (active) setLoadError(cause instanceof Error ? cause.message : "Харьцуулалтыг татаж чадсангүй.");
      });
    return () => { active = false; };
  }, []);

  const institutions = comparison?.institutions ?? [];
  const allPilotFindings = institutions.flatMap((institution) =>
    institution.findings.map((finding) => ({ finding, organization: institution.organization })),
  );
  const recentFindings = allPilotFindings
    .filter(({ finding }) => Boolean(finding.scanTimestamp))
    .sort((left, right) => (right.finding.scanTimestamp ?? "").localeCompare(left.finding.scanTimestamp ?? ""));
  const distribution = statuses.map((status) => ({
    name: pilotFindingStatusLabels[status],
    value: institutions.reduce((total, institution) => total + institution.counts[status], 0),
    color: statusColors[status],
  }));
  const organizationData = pilotOrganizations.map((organization) => ({
    name: organization.name,
    findings: institutions.find((item) => item.organization.id === organization.id)?.requirementsChecked ?? 0,
  }));
  const completedOrganizations = new Set(institutions.filter((item) => item.latestScan?.status === "completed").map((item) => item.organization.id));
  const checkedRequirements = institutions.reduce((total, item) => total + item.requirementsChecked, 0);
  const potentialGaps = institutions.reduce((total, item) => total + item.counts.POSSIBLE_GAP, 0);
  const needsVerification = institutions.reduce((total, item) => total + item.counts.UNVERIFIED, 0);
  const lastScan = institutions.map((item) => item.latestScan).filter((scan) => scan !== undefined)
    .sort((left, right) => (right.completedAt ?? right.startedAt).localeCompare(left.completedAt ?? left.startedAt))[0];

  const metrics = [
    { label: "Шалгасан байгууллага", value: String(completedOrganizations.size), note: `${pilotOrganizations.length} пилот байгууллага`, icon: Building2, tone: "blue" },
    { label: "Шалгасан хуулийн шаардлага", value: String(checkedRequirements), note: `${legalRequirements.length} боломжит шаардлага · скан бүрийн нийлбэр`, icon: FileCheck2, tone: "purple" },
    { label: "Болзошгүй ил тод байдлын зөрүү", value: String(potentialGaps), note: "Зөвхөн баталгаажсан шаардлага, хангалттай crawl үед", icon: AlertCircle, tone: "amber" },
    { label: "Баталгаажуулах шаардлагатай", value: String(needsVerification), note: "Эх сурвалжийг нягтлах шаардлагатай", icon: ShieldCheck, tone: "green" },
  ];

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <div className="eyebrow">МОНГОЛ УЛС · НИЙТИЙН ИЛ ТОД БАЙДАЛ</div>
          <h1>Ерөнхий самбар</h1>
          <p>Хуулийн шаардлага болон нийтэд нээлттэй мэдээллийн ажиглалт.</p>
        </div>
        <Link className="button button-primary" href="/comparison"><ScanSearch size={17} />Пилот харьцуулалт</Link>
      </section>

      <div className="principle-banner">
        <ShieldCheck size={19} />
        <p><strong>Ажиглалт нь буруутгал биш.</strong> Мэдээлэл олдоогүй нь дангаараа хууль зөрчсөн, авлига гарсны нотолгоо болохгүй.</p>
      </div>
      {loadError && <p className="scan-alert" role="alert">{loadError}</p>}

      <section className="metric-grid" aria-label="Үндсэн үзүүлэлтүүд">
        {metrics.map(({ label, value, note, icon: Icon, tone }) => (
          <article className="metric-card" key={label}>
            <div className={`metric-icon ${tone}`}><Icon size={19} /></div>
            <div className="metric-label">{label}</div>
            <div className="metric-value">{value}</div>
            <div className="metric-note">{note}</div>
          </article>
        ))}
      </section>

      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="panel-heading">
            <div><h2>Байгууллагын харьцуулалт</h2><p>Хамрах хүрээ хүрсэн шалгуурын тоо</p></div>
            <Link href="/comparison" className="text-link">Дэлгэрэнгүй <ArrowUpRight size={15} /></Link>
          </div>
          <div className="chart-area">
            {organizationData.every((item) => item.findings === 0) ? (
              <div className="chart-empty">
                <div className="empty-chart-icon"><Building2 size={20} /></div>
                <strong>Пилот байгууллагад баталгаатай скан алга</strong>
                <span>Эх сурвалжийн хүртээмжийг шалгаж, бодит скан ажиллуулна уу.</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={organizationData} margin={{ top: 10, right: 12, left: -18, bottom: 4 }}>
                  <CartesianGrid stroke="#edf0f4" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: "#738093", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: "#738093", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="findings" name="Шалгуур" fill="#3267a8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="panel distribution-panel">
          <div className="panel-heading"><div><h2>Илэрцийн төлөв</h2><p>Төлөв тус бүрийн бүртгэл</p></div></div>
          <div className="donut-wrap">
            {allPilotFindings.length === 0 ? (
              <div className="donut-empty"><div className="donut-placeholder"><span>0</span></div><p>Илэрц бүртгэгдээгүй</p></div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={distribution} dataKey="value" nameKey="name" innerRadius={55} outerRadius={78} paddingAngle={3}>
                    {distribution.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="legend-list">
            {distribution.map((item) => <div className="legend-row" key={item.name}><span><i style={{ backgroundColor: item.color }} />{item.name}</span><strong>{item.value}</strong></div>)}
          </div>
        </section>

        <section className="panel recent-panel">
          <div className="panel-heading">
            <div><h2>Сүүлийн илэрцүүд</h2><p>Нотолгоотой ажиглалтын бүртгэл</p></div>
            <Link href="/findings" className="text-link">Илэрц харах <ArrowUpRight size={15} /></Link>
          </div>
          {recentFindings.length === 0 ? (
            <div className="table-empty"><div className="empty-icon"><FileCheck2 size={20} /></div><strong>Бодит скангийн үр дүн алга</strong><span>Харьцуулалт дахь UNVERIFIED төлөв нь ажиглалт бус, шалгалт хүлээж буй шаардлагыг тэмдэглэнэ.</span></div>
          ) : (
            <div className="table-scroll"><table><thead><tr><th>БАЙГУУЛЛАГА</th><th>ШААРДЛАГА</th><th>ТӨЛӨВ</th><th>ОГНОО</th></tr></thead><tbody>
              {recentFindings.slice(0, 5).map(({ finding, organization }) => <tr key={`${organization.id}-${finding.requirementId}`}><td>{organization.name}</td><td>{legalRequirements.find((requirement) => requirement.id === finding.requirementId)?.category ?? "Тодорхойлоогүй"}</td><td><span className="status-pill status-neutral">{pilotFindingStatusLabels[finding.status]}</span></td><td>{finding.scanTimestamp ? new Date(finding.scanTimestamp).toLocaleDateString("mn-MN") : "Скан хийгдээгүй"}</td></tr>)}
            </tbody></table></div>
          )}
        </section>

        <section className="panel scan-summary">
          <div className="panel-heading"><div><h2>Сүүлийн шалгалт</h2><p>Системийн үйл ажиллагааны төлөв</p></div><Clock3 size={18} className="muted-icon" /></div>
          <div className="scan-state">          <div className="scan-state-icon">{lastScan?.status === "completed" ? <CheckCircle2 size={19} /> : <Clock3 size={19} />}</div><div><strong>{lastScan ? (lastScan.status === "completed" ? "Сүүлийн шалгалт дууссан" : "Сүүлийн шалгалт баталгаажаагүй") : "Шалгалт хийгдээгүй"}</strong><span>{lastScan ? new Date(lastScan.startedAt).toLocaleString("mn-MN") : "Одоогоор скан үр дүн алга"}</span></div></div>
          <div className="scan-details"><span>Пилот байгууллага</span><strong>{pilotOrganizations.length}</strong></div>
          <div className="scan-details"><span>Хуулийн түлхүүр ангилал</span><strong>{legalRequirements.length}</strong></div>
          <Link className="button button-secondary button-full" href="/scans">Шалгалтын мэдээлэл <ArrowUpRight size={16} /></Link>
        </section>
      </div>
    </div>
  );
}
