"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BookOpen, CheckCircle2, FileText, Info, Save, Search, Upload } from "lucide-react";
import type { LegalLibraryDocument, LegalProvision, LegalVerificationStatus } from "@/types";

type LegalDocumentListItem = Omit<LegalLibraryDocument, "pages"> & {
  textPreview: string;
  provisionCount: number;
};

interface LibraryResponse {
  documents: LegalDocumentListItem[];
  provisions: LegalProvision[];
  counts: {
    laws: number;
    provisions: number;
    verifiedLaws: number;
    needsReviewLaws: number;
    verifiedProvisions: number;
    needsReviewProvisions: number;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDocumentListItem(value: unknown): value is LegalDocumentListItem {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.documentType === "string" &&
    typeof value.pageCount === "number" &&
    typeof value.extractionStatus === "string" &&
    typeof value.provisionCount === "number" &&
    typeof value.textPreview === "string";
}

function isProvision(value: unknown): value is LegalProvision {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.legalDocumentId === "string" &&
    typeof value.provisionType === "string" &&
    typeof value.sourceText === "string" &&
    Array.isArray(value.pageNumbers);
}

async function readLibraryResponse(response: Response): Promise<LibraryResponse> {
  const payload: unknown = await response.json();
  if (!response.ok) {
    throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Хуулийн сангийн хүсэлт амжилтгүй.");
  }
  if (!isRecord(payload)) throw new Error("Хуулийн сангийн хариуны бүтэц буруу байна.");
  const counts = payload.counts;
  if (
    !Array.isArray(payload.documents) ||
    !Array.isArray(payload.provisions) ||
    !isRecord(counts) ||
    !payload.documents.every(isDocumentListItem) ||
    !payload.provisions.every(isProvision) ||
    !["laws", "provisions", "verifiedLaws", "needsReviewLaws", "verifiedProvisions", "needsReviewProvisions"]
      .every((key) => typeof counts[key] === "number")
  ) {
    throw new Error("Хуулийн сангийн хариуны бүтэц буруу байна.");
  }
  return {
    documents: payload.documents,
    provisions: payload.provisions,
    counts: counts as LibraryResponse["counts"],
  };
}

function extractionLabel(status: LegalDocumentListItem["extractionStatus"]): string {
  if (status === "parsed") return "Текст задласан";
  if (status === "provided_text") return "Өгөгдсөн текст · PDF хуудасгүй";
  if (status === "ocr_required") return "OCR шаардлагатай";
  if (status === "incomplete") return "Дутуу задласан";
  return "Уншигдахгүй";
}

function verificationLabel(status: LegalVerificationStatus): string {
  if (status === "verified") return "Баталгаажсан";
  if (status === "needs_review") return "Нягтлах шаардлагатай";
  if (status === "requires_review") return "Нягтлах шаардлагатай";
  return "Баталгаажаагүй";
}

export function LegalLibraryPage() {
  const [library, setLibrary] = useState<LibraryResponse>({
    documents: [],
    provisions: [],
    counts: { laws: 0, provisions: 0, verifiedLaws: 0, needsReviewLaws: 0, verifiedProvisions: 0, needsReviewProvisions: 0 },
  });
  const [query, setQuery] = useState("");
  const [selectedDocumentId, setSelectedDocumentId] = useState("");
  const [editingDocument, setEditingDocument] = useState<LegalDocumentListItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadLibrary(search = "", documentId?: string): Promise<void> {
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (documentId) params.set("documentId", documentId);
    const response = await fetch(`/api/legal-library?${params.toString()}`, { cache: "no-store" });
    const result = await readLibraryResponse(response);
    setLibrary(result);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/legal-library", { cache: "no-store" })
      .then(readLibraryResponse)
      .then((result) => {
        if (active) setLibrary(result);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Хуулийн санг уншиж чадсангүй.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function uploadPdf(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setMessage("");
    const form = event.currentTarget;
    try {
      const response = await fetch("/api/legal-library", {
        method: "POST",
        body: new FormData(form),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "PDF файл хадгалж чадсангүй.");
      }
      if (!isRecord(payload) || !isRecord(payload.document) || typeof payload.document.id !== "string") {
        throw new Error("PDF хадгалсан боловч хариуны бүтэц буруу байна.");
      }
      setSelectedDocumentId(payload.document.id);
      setMessage("PDF-г хадгалж, илэрсэн зүйл, заалтыг индексэллээ. Баталгаажуулалтын төлөвийг тусад нь нягтална уу.");
      form.reset();
      await loadLibrary("", payload.document.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Хуулийн PDF файл хадгалахад алдаа гарлаа.");
    }
  }

  async function search(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    try {
      await loadLibrary(query);
      setSelectedDocumentId("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Хуулийн заалт хайж чадсангүй.");
    }
  }

  async function showProvisions(documentId: string): Promise<void> {
    setError("");
    setSelectedDocumentId(documentId);
    try {
      await loadLibrary(query, documentId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Хуулийн заалтыг уншиж чадсангүй.");
    }
  }

  async function updateMetadata(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!editingDocument) return;
    setError("");
    setMessage("");
    const formData = new FormData(event.currentTarget);
    const payload = {
      documentId: editingDocument.id,
      title: String(formData.get("title") ?? ""),
      documentType: String(formData.get("documentType") ?? ""),
      effectiveDate: String(formData.get("effectiveDate") ?? "") || null,
      replacementDate: String(formData.get("replacementDate") ?? "") || null,
      sourceUrl: String(formData.get("sourceUrl") ?? "") || null,
      verificationStatus: String(formData.get("verificationStatus") ?? "unverified"),
      verificationNote: String(formData.get("verificationNote") ?? ""),
    };
    try {
      const response = await fetch("/api/legal-library", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(body) && typeof body.error === "string" ? body.error : "Мэдээллийг хадгалж чадсангүй.");
      }
      setMessage("Хуулийн баримтын мета өгөгдлийг хадгаллаа.");
      setEditingDocument(null);
      await loadLibrary(query, selectedDocumentId || undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Мэдээллийг хадгалахад алдаа гарлаа.");
    }
  }

  const selectedDocument = library.documents.find((document) => document.id === selectedDocumentId);

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div>
          <div className="eyebrow">ХУУЛИЙН ЭХ СУРВАЛЖИЙН САН</div>
          <h1>Хуулийн номын сан</h1>
          <p>PDF эхийг хадгалж, хуудас болон зүйл, заалтыг хайх боломжтой болгоно.</p>
        </div>
        <span className="count-badge">
          {library.counts.laws} хууль ({library.counts.verifiedLaws} баталгаажсан · {library.counts.needsReviewLaws} нягтлах)
          {" · "}{library.counts.provisions} заалт ({library.counts.verifiedProvisions} баталгаажсан · {library.counts.needsReviewProvisions} нягтлах)
        </span>
      </section>

      <div className="principle-banner"><Info size={18} /><p><strong>Орон нутгийн MVP.</strong> Нэвтрэлт, администраторын хамгаалалт одоогоор байхгүй; энэ хуудсыг нийтийн production орчинд бүү байршуул. PDF-гүй, хэрэглэгчийн өгсөн эх текстийг `needs_review` гэж тэмдэглэж, хуудасны дугаар болон хууль хэрэглэх хугацааг таамаглахгүй.</p></div>
      {message && <div className="inline-message" role="status">{message}</div>}
      {error && <div className="inline-message legal-error" role="alert">{error}</div>}

      <section className="panel requirements-panel">
        <div className="panel-heading"><div><h2>Хуулийн PDF нэмэх</h2><p>20 MB хүртэл; скан зурагт PDF нь OCR шаардлагатай гэж тэмдэглэгдэнэ.</p></div><Upload size={19} /></div>
        <form className="legal-upload-form" onSubmit={uploadPdf}>
          <label>Баримтын нэр <span className="optional">(PDF мета өгөгдлөөс автоматаар санал болгоно)</span><input name="title" maxLength={200} placeholder="Жишээ: Төрийн болон орон нутгийн өмчийн тухай хууль" /></label>
          <label>Баримтын төрөл<select name="documentType" required defaultValue="law"><option value="law">Хууль</option><option value="regulation">Журам</option><option value="resolution">Тогтоол</option><option value="other">Бусад</option></select></label>
          <label>Хүчин төгөлдөр болсон огноо<input name="effectiveDate" type="date" /></label>
          <label>Дуусах / орлох огноо<input name="replacementDate" type="date" /></label>
          <label className="legal-url-field">Эх сурвалжийн URL<input name="sourceUrl" type="url" placeholder="https://legalinfo.mn/..." /></label>
          <label className="legal-file-field">PDF файл<input name="file" type="file" accept="application/pdf,.pdf" required /></label>
          <button className="button button-primary" type="submit"><Upload size={15} />Хадгалж, индексжүүлэх</button>
        </form>
      </section>

      <section className="panel organization-tools legal-search-panel">
        <form className="legal-search-form" onSubmit={search}>
          <label className="search-control"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Зүйл, заалт эсвэл үг хэллэг хайх..." aria-label="Хуулийн зүйл, заалт хайх" /></label>
          <button className="button button-secondary" type="submit"><Search size={14} />Хайх</button>
        </form>
      </section>

      <section className="legal-library-grid">
        <div className="panel legal-document-list">
          <div className="panel-heading"><div><h2>Бүртгэлтэй эхүүд</h2><p>PDF-ийн задлалтын бүрэн байдлыг шалгана уу.</p></div></div>
          {loading && <p className="legal-empty">Хуулийн санг уншиж байна...</p>}
          {!loading && library.documents.length === 0 && <p className="legal-empty">Хуулийн PDF бүртгэгдээгүй байна.</p>}
          {library.documents.map((document) => (
            <article className={`legal-document-card${selectedDocumentId === document.id ? " selected" : ""}`} key={document.id}>
              <div className="legal-document-heading"><FileText size={17} /><div><strong>{document.title}</strong><small>{document.documentType} · {document.recordOrigin === "provided_text" ? "PDF байхгүй" : `${document.pageCount} хуудас`} · {document.provisionCount} заалт</small></div></div>
              <div className="legal-status-row">
                <span className={`status-pill ${document.extractionStatus === "parsed" ? "status-published" : "status-unverified"}`}>{extractionLabel(document.extractionStatus)}</span>
                <span className={`status-pill ${document.verificationStatus === "verified" ? "status-published" : "status-unverified"}`}>{verificationLabel(document.verificationStatus)}</span>
              </div>
              {document.textPreview && <p className="legal-preview">{document.textPreview}</p>}
              {document.notes && <p className="legal-preview">{document.notes}</p>}
              <div className="legal-document-actions">
                {document.recordOrigin !== "provided_text" && <a className="button button-secondary" href={`/api/legal-library/file?documentId=${encodeURIComponent(document.id)}`} target="_blank" rel="noreferrer"><FileText size={14} />Эх PDF</a>}
                {document.sourceUrl && <a className="button button-secondary" href={document.sourceUrl} target="_blank" rel="noreferrer"><FileText size={14} />Эх сурвалж</a>}
                <button className="button button-secondary" type="button" onClick={() => void showProvisions(document.id)}><BookOpen size={14} />Зүйл, заалт</button>
                <button className="button button-secondary" type="button" onClick={() => setEditingDocument(document)}><Save size={14} />Мета өгөгдөл</button>
              </div>
            </article>
          ))}
        </div>

        <div className="panel legal-provisions-panel">
          <div className="panel-heading"><div><h2>{selectedDocument ? selectedDocument.title : query ? "Хайлтын үр дүн" : "Индексэлсэн заалт"}</h2><p>Зөвхөн эх PDF-д буй текст, хуудасны дугаар.</p></div></div>
          {library.provisions.length === 0 && <p className="legal-empty">Эх сурвалжийг сонгох эсвэл хайлтын үг оруулна уу.</p>}
          {library.provisions.map((provision) => (
            <article className="legal-provision-card" key={provision.id}>
              <div>
                <strong>{provision.articleNumber ? `${provision.articleNumber}-р зүйл, заалт` : provision.heading ?? provision.provisionType}</strong>
                <span>{provision.pageNumbers.length > 0 ? `Хуудас ${provision.pageNumbers.join(", ")}` : "Эх PDF-ийн хуудас заагаагүй"}</span>
              </div>
              {provision.verificationStatus && <span className={`status-pill ${provision.verificationStatus === "verified" ? "status-published" : "status-unverified"}`}>{verificationLabel(provision.verificationStatus)}</span>}
              {provision.sourceText
                ? <p>{provision.sourceText}</p>
                : <p>Эх заалтын текст өгөөгүй; текст импортлоогүй.</p>}
              {provision.notes && <small>{provision.notes}</small>}
              {provision.sourceUrl && <a href={provision.sourceUrl} target="_blank" rel="noreferrer">Эх сурвалж</a>}
            </article>
          ))}
        </div>
      </section>

      {editingDocument && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingDocument(null); }}>
          <section className="modal-card legal-metadata-dialog" role="dialog" aria-modal="true" aria-labelledby="legal-metadata-title">
            <div className="modal-heading"><div><div className="eyebrow">МЕТА ӨГӨГДӨЛ</div><h2 id="legal-metadata-title">Хуулийн эх засах</h2></div></div>
            <form className="legal-metadata-form" onSubmit={updateMetadata} key={editingDocument.id}>
              <label>Баримтын нэр<input name="title" required maxLength={200} defaultValue={editingDocument.title} /></label>
              <label>Баримтын төрөл<input name="documentType" required maxLength={80} defaultValue={editingDocument.documentType} /></label>
              <label>Хүчин төгөлдөр болсон огноо<input name="effectiveDate" type="date" defaultValue={editingDocument.effectiveDate?.slice(0, 10) ?? ""} /></label>
              <label>Дуусах / орлох огноо<input name="replacementDate" type="date" defaultValue={editingDocument.replacementDate?.slice(0, 10) ?? ""} /></label>
              <label>Эх сурвалжийн URL<input name="sourceUrl" type="url" defaultValue={editingDocument.sourceUrl ?? ""} /></label>
              <label>Баталгаажуулалтын төлөв<select name="verificationStatus" defaultValue={editingDocument.verificationStatus}><option value="unverified">Баталгаажаагүй</option><option value="needs_review">Нягтлах шаардлагатай</option><option value="requires_review">Нягтлах шаардлагатай</option><option value="verified">Баталгаажсан</option></select></label>
              <label>Нягтлалын тэмдэглэл<textarea name="verificationNote" rows={3} maxLength={500} defaultValue={editingDocument.verificationNote} /></label>
              <div className="modal-actions"><button className="button button-secondary" type="button" onClick={() => setEditingDocument(null)}>Болих</button><button className="button button-primary" type="submit"><CheckCircle2 size={15} />Хадгалах</button></div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
