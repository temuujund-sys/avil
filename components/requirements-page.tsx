import { ExternalLink, FileText, Info } from "lucide-react";
import { legalFrameworkDocuments, legalRequirements } from "@/lib/data";
import type { InstitutionType } from "@/types";

const institutionTypeLabels: Record<InstitutionType, string> = {
  ministry: "Яам",
  local_government: "Орон нутгийн захиргаа",
  agency: "Агентлаг",
};

export function RequirementsPage() {
  return (
    <div className="page-stack">
      <section className="welcome-row"><div><div className="eyebrow">ХУУЛИЙН ЭХ СУРВАЛЖ</div><h1>Хуулийн шаардлага</h1><p>Зүйл, заалт болон байгууллагын хэрэглээг эх сурвалжтай тулган нягтална.</p></div><span className="count-badge">{legalRequirements.length} бүртгэлтэй шаардлага</span></section>
      <div className="principle-banner"><Info size={18} /><p><strong>Эшлэл баталгаажсан нь бүх байгууллагад адил үйлчилнэ гэсэн үг биш.</strong> Хуулийн бүрэн эхийг хуулбарлаагүй; applicability нь тодорхойгүй шаардлагыг харьцуулалтад UNVERIFIED хэвээр үлдээнэ.</p></div>
      <section className="panel requirements-panel">
        <div className="panel-heading"><div><h2>Бүртгэлтэй шаардлагууд</h2><p>Зөвхөн нягталсан зүйл, заалтыг ишлэл болгон ашиглана.</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>ШААРДЛАГА</th><th>ЗҮЙЛ, ЗААЛТ</th><th>ХАМААРАХ БАЙГУУЛЛАГА</th><th>ДАВТАМЖ / ХУГАЦАА</th><th>БАТАЛГААЖУУЛАЛТ</th><th>ЭХ СУРВАЛЖ</th></tr></thead><tbody>
          {legalRequirements.map((requirement) => {
            const verified = requirement.verifiedArticleReference === true && !requirement.requiresLegalReview;
            return <tr key={requirement.id}>
              <td><div className="requirement-title"><span className="requirement-icon"><FileText size={17} /></span><div><strong>{requirement.category}</strong><small>{requirement.description ?? requirement.lawTitle}</small></div></div></td>
              <td>{requirement.verifiedArticleReference ? requirement.articleReference : <span className="muted-text">Баталгаажаагүй</span>}</td>
              <td>{requirement.applicableInstitutionTypes?.map((type) => institutionTypeLabels[type]).join(", ") ?? "Тодорхойлоогүй"}{requirement.applicabilityNote && <small className="requirement-review-note">{requirement.applicabilityNote}</small>}</td>
              <td>{requirement.publicationFrequency ?? "Бүртгэгдээгүй"}</td>
              <td><span className={`status-pill ${verified ? "status-published" : "status-unverified"}`}>{verified ? "Эшлэл нягталсан" : "Хууль зүйн нягтлал шаардлагатай"}</span><small className="requirement-verification-date">Сүүлд нягталсан: {requirement.lastVerifiedAt ?? "Бүртгэгдээгүй"}</small></td>
              <td><a href={requirement.sourceUrl} target="_blank" rel="noreferrer" className="source-button">Legalinfo.mn <ExternalLink size={13} /></a></td>
            </tr>;
          })}
        </tbody></table></div>
      </section>
      <section className="panel requirements-panel">
        <div className="panel-heading"><div><h2>Хууль, журам, үнэлгээний хүрээ</h2><p>Эх сурвалж нь баталгаажаагүй зүйлийг автомат ангилалд ашиглахгүй.</p></div></div>
        <div className="legal-framework-list">{legalFrameworkDocuments.map((document) => <article key={document.id}>
          <div><strong>{document.name}</strong><small>{document.documentType}{document.number ? ` · № ${document.number}` : ""}{document.adoptedAt ? ` · ${document.adoptedAt}` : ""}</small><p>{document.verificationNote}</p></div>
          <span className={`status-pill ${document.verificationStatus === "verified" ? "status-published" : "status-unverified"}`}>{document.verificationStatus === "verified" ? "Эх сурвалж нягталсан" : "Нягтлах шаардлагатай"}</span>
          {document.sourceUrl && <a href={document.sourceUrl} target="_blank" rel="noreferrer" className="source-button">Эх сурвалж <ExternalLink size={13} /></a>}
        </article>)}</div>
        <p className="legal-limitation">Холбогдох эрх зүйн үндэслэлийг баталгаажуулах шаардлагатай.</p>
      </section>
    </div>
  );
}
