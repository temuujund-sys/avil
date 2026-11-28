"use client";

import { useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { Building2, ExternalLink, Plus, Search, X } from "lucide-react";
import seedOrganizations from "@/data/organizations.json";
import type { Organization } from "@/types";

const storageKey = "transparency-gap-ai.organizations";
const storageReadError = "__ORGANIZATION_STORAGE_READ_ERROR__";
const seedSnapshot = JSON.stringify(seedOrganizations);

function isOrganizationList(value: unknown): value is Organization[] {
  return Array.isArray(value) && value.every((item) =>
    typeof item === "object" && item !== null &&
    typeof item.id === "string" && typeof item.name === "string" &&
    typeof item.website === "string" && typeof item.transparencyUrl === "string" &&
    typeof item.createdAt === "string",
  );
}

export function OrganizationsPage() {
  const savedOrganizations = useSyncExternalStore(
    (notify) => {
      window.addEventListener("storage", notify);
      window.addEventListener("transparency-organizations-updated", notify);
      return () => {
        window.removeEventListener("storage", notify);
        window.removeEventListener("transparency-organizations-updated", notify);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(storageKey) ?? seedSnapshot;
      } catch (error) {
        console.error("Байгууллагын хадгалсан өгөгдлийг уншиж чадсангүй.", error);
        return storageReadError;
      }
    },
    () => seedSnapshot,
  );
  const parsedOrganizations = useMemo(() => {
    try {
      const parsed: unknown = JSON.parse(savedOrganizations);
      return isOrganizationList(parsed) ? parsed : seedOrganizations;
    } catch {
      return seedOrganizations;
    }
  }, [savedOrganizations]);
  const isStoredDataValid = useMemo(() => {
    try {
      return isOrganizationList(JSON.parse(savedOrganizations));
    } catch {
      return false;
    }
  }, [savedOrganizations]);
  const organizations = savedOrganizations === storageReadError ? seedOrganizations : parsedOrganizations;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Бүгд");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [message, setMessage] = useState("");

  const categories = useMemo(() => ["Бүгд", ...new Set(organizations.map((org) => org.category).filter((value): value is string => Boolean(value)))], [organizations]);
  const filtered = organizations.filter((organization) => {
    const text = `${organization.name} ${organization.website} ${organization.transparencyUrl} ${organization.category ?? ""}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (category === "Бүгд" || organization.category === category);
  });

  function addOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") ?? "").trim();
    const website = String(formData.get("website") ?? "").trim();
    const transparencyUrl = String(formData.get("transparencyUrl") ?? "").trim();
    const categoryValue = String(formData.get("category") ?? "").trim();
    if (!name || !website || !transparencyUrl) return;

    const nextOrganization: Organization = {
      id: crypto.randomUUID(),
      name,
      website,
      transparencyUrl,
      category: categoryValue || undefined,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    const next = [nextOrganization, ...organizations];
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new Event("transparency-organizations-updated"));
      setMessage(`${name} байгууллагыг бүртгэлд нэмлээ.`);
      setIsFormOpen(false);
      event.currentTarget.reset();
    } catch (error) {
      console.error("Байгууллагыг хөтөчид хадгалж чадсангүй.", error);
      setMessage("Байгууллагыг хадгалж чадсангүй. Хөтчийн хадгалалтын тохиргоог шалгана уу.");
    }
  }

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div><div className="eyebrow">ХАМРАХ ХҮРЭЭ</div><h1>Байгууллагууд</h1><p>Хянах байгууллага болон ил тод байдлын эх сурвалжийг бүртгэнэ.</p></div>
        <button className="button button-primary" type="button" onClick={() => setIsFormOpen(true)}><Plus size={17} />Байгууллага нэмэх</button>
      </section>

      <div className="principle-banner"><Building2 size={18} /><p><strong>Бүртгэлтэй байгууллага скан хийгдсэн гэсэн үг биш.</strong> Скан эхлүүлж, нотолгоо бүртгэсний дараа л үр дүн энд харагдана.</p></div>
      {message && <div className="inline-message" role="status">{message}<button type="button" onClick={() => setMessage("")} aria-label="Мэдэгдлийг хаах"><X size={15} /></button></div>}
      {savedOrganizations === storageReadError && <div className="inline-message" role="alert">Хөтчийн хадгалалтад хандаж чадсангүй. Одоогоор seed өгөгдөл харуулж байна.</div>}
      {savedOrganizations !== storageReadError && savedOrganizations !== seedSnapshot && !isStoredDataValid && <div className="inline-message" role="alert">Хадгалсан өгөгдлийн бүтэц тохирохгүй байна. Түр seed өгөгдөл харуулж байна.</div>}

      <section className="panel organization-tools">
        <div className="search-control"><Search size={17} /><input aria-label="Байгууллага хайх" placeholder="Нэр, сайт эсвэл эх сурвалжаар хайх..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
        <label className="select-control"><span>Төрөл</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <span className="result-count">{filtered.length} байгууллага</span>
      </section>

      <section className="organization-grid">
        {filtered.map((organization) => (
          <article className="panel organization-card" key={organization.id}>
            <div className="organization-card-top"><div className="organization-symbol"><Building2 size={20} /></div><span className="tag">{organization.category ?? "Байгууллага"}</span></div>
            <h2>{organization.name}</h2>
            <p className="org-card-caption">Албан ёсны цахим хуудас</p>
            <a className="url-link" href={organization.website} target="_blank" rel="noreferrer">{organization.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}<ExternalLink size={13} /></a>
            <div className="source-row"><span>Ил тод байдлын хуудас</span><a href={organization.transparencyUrl} target="_blank" rel="noreferrer" aria-label={`${organization.name} ил тод байдлын хуудсыг нээх`}><ExternalLink size={15} /></a></div>
            <div className="org-card-bottom"><span className="not-scanned-dot" />Шалгалт хийгдээгүй</div>
          </article>
        ))}
        {filtered.length === 0 && <div className="panel table-empty organization-empty"><div className="empty-icon"><Search size={20} /></div><strong>Тохирох байгууллага олдсонгүй</strong><span>Хайлтын үг эсвэл төрлийн шүүлтүүрээ өөрчилнө үү.</span></div>}
      </section>

      <section className="panel table-panel">
        <div className="panel-heading"><div><h2>Байгууллагын бүртгэл</h2><p>Бүртгэлийн мэдээлэл болон шалгалтын төлөв</p></div><Link href="/scans" className="text-link">Шалгалт харах</Link></div>
        <div className="table-scroll"><table><thead><tr><th>БАЙГУУЛЛАГА</th><th>АЛБАН ЁСНЫ САЙТ</th><th>ИЛ ТОД БАЙДЛЫН ХУУДАС</th><th>ТӨЛӨВ</th></tr></thead><tbody>
          {filtered.map((organization) => <tr key={organization.id}><td><strong>{organization.name}</strong><small>{organization.category ?? "Байгууллага"}</small></td><td><a href={organization.website} target="_blank" rel="noreferrer">{organization.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a></td><td><a href={organization.transparencyUrl} target="_blank" rel="noreferrer">Эх сурвалж нээх <ExternalLink size={12} /></a></td><td><span className="status-pill status-neutral">Шалгагдаагүй</span></td></tr>)}
          {filtered.length === 0 && <tr><td colSpan={4} className="table-no-results">Хайлтад тохирох бүртгэл байхгүй.</td></tr>}
        </tbody></table></div>
      </section>

      {isFormOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsFormOpen(false); }}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="add-organization-title">
            <div className="modal-heading"><div><div className="eyebrow">ШИНЭ БҮРТГЭЛ</div><h2 id="add-organization-title">Байгууллага нэмэх</h2></div><button className="icon-button" type="button" onClick={() => setIsFormOpen(false)} aria-label="Хаах"><X size={18} /></button></div>
            <p className="modal-description">Байгууллагын эх сурвалжийн холбоосыг бүртгэнэ. Энэ нь скан эхлүүлэхгүй.</p>
            <form className="organization-form" onSubmit={addOrganization}>
              <label>Байгууллагын нэр<input name="name" required maxLength={120} placeholder="Жишээ: Эрчим хүчний яам" /></label>
              <label>Албан ёсны сайт<input name="website" type="url" required placeholder="https://example.gov.mn" /></label>
              <label>Ил тод байдлын хуудас<input name="transparencyUrl" type="url" required placeholder="https://example.gov.mn/transparency" /></label>
              <label>Байгууллагын төрөл <span className="optional">(сонголтоор)</span><input name="category" maxLength={80} placeholder="Яам, агентлаг..." /></label>
              <div className="modal-actions"><button className="button button-secondary" type="button" onClick={() => setIsFormOpen(false)}>Болих</button><button className="button button-primary" type="submit"><Plus size={16} />Бүртгэх</button></div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
