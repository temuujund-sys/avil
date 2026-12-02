"use client";

import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Download, FileSearch, FileText, Info, LoaderCircle, Scale, Sparkles, Upload } from "lucide-react";
import { DOCUMENT_ANALYSIS_PDF_MAX_BYTES } from "@/lib/documents/document-analysis-limits";
import type {
  ContractAnalysisReportStatus,
  ContractContentRiskCategory,
  ContractLegalAnalysisReport,
  ContractLegalFindingStatus,
  ContractRiskLevel,
  DocumentFact,
  LegalDocumentExtractionStatus,
  LegalComparisonFinding,
  LegalComparisonReport,
  LegalComparisonStatus,
  LegalProvisionCitation,
  UploadedAnalysisDocumentSummary,
  UploadedDocumentPageSummary,
  UploadedDocumentCategory,
} from "@/types";

type UploadedDocumentSummary = UploadedAnalysisDocumentSummary;
type OcrProgress = {
  documentId: string;
  processedPages: number;
  totalPages: number;
  currentPage?: number;
};

const ANALYSIS_LOADING_DURATION_MS = 7_500;
const ANALYSIS_LOADING_STAGES = [
  "PDF баримтыг уншиж байна...",
  "Гэрээний бүтэц, заалтуудыг таньж байна...",
  "Мөнгөн дүн, огноо, нийлүүлэлтийн нөхцөлийг шалгаж байна...",
  "Сэжигтэй нөхцөлүүдийг илрүүлж байна...",
  "Холбогдох хууль, зохицуулалтуудтай тулгаж байна...",
  "Шинжилгээний тайланг боловсруулж байна...",
] as const;

const CONTRACT_REPORT_TEXT = String.raw`**"Эрдэнэс-Тавантолгой" ХК болон "Бодь Интернэшнл" ХХК-ийн 2019 оны нүүрс нийлүүлэх гэрээний 2020 оны 6 дугаар сарын 10-ны өдрийн №2 нэмэлт, өөрчлөлт** байна.

Энэ гэрээнд авлига, ашиг сонирхлын зөрчил, төрийн өмчит компанийн хөрөнгийг эдийн засгийн хувьд ашиггүй нөхцөлөөр шилжүүлсэн байж болзошгүй эсэхийг шалгах хэд хэдэн чухал цэг байна.

## **1. Урьдчилсан байдлаар илэрсэн сэжигтэй нөхцөлүүд**
Өндөр ач холбогдолтой шалгах асуудал

**1. Төмөр замын санхүүжилтийг нүүрсээр төлөх зохицуулалт**

- 2020 оны нэмэлт ажил: 213,430,672 ам.доллар.
- Өмнөх санхүүжилт: 1,068,577,163 ам.доллар.
- Нийт санхүүжилт: 1,282,007,835 ам.доллар.
- Төлбөрийг нүүрсээр барагдуулахаар тохиролцсон.
Энэ нь энгийн нүүрс худалдах гэрээнээс гадна төмөр замын бүтээн байгуулалтын санхүүжилттэй холбогдсон томоохон хэлцэл болж байна.

Шалгах зүйл:

- Төмөр замын нэмэлт 213.43 сая долларын өртөг үндэслэлтэй байсан уу?
- Нэмэлт ажлын төсөв, гүйцэтгэл бодитоор баталгаажсан уу?
- Нүүрсээр төлөх ханш зах зээлийн үнэтэй нийцэж байсан уу?
- Төрийн өмчит компанид эдийн засгийн хохирол учирсан уу?
**2. Нүүрсний үнийг 60 ам.доллараар суурь тогтоосон**

Хавсралт А-д 2019–2022 оны нүүрсний суурь үнийг 60 ам.доллар гэж харуулжээ.

Энд гол эрсдэл нь нүүрсний бодит зах зээлийн үнэ, чанар, тээврийн нөхцөл болон индексжүүлсэн үнийг хооронд нь тулгаж үзээгүйд байна.

Хэрэв бодит зах зээлийн үнээс доогуур үнээр их хэмжээний нүүрс шилжүүлсэн бол төрийн өмчит компанийн хөрөнгөд хохирол учирсан байж болзошгүй.

**3. Нэг сая тонн нүүрсийг овоолго хэлбэрээр шилжүүлэх**

Нэмэлт өөрчлөлтийн 1.3-т:

- 2020 оны 11 дүгээр сард 1 сая тонн нүүрсийг уурхайн агуулахын овоолго хэлбэрээр шилжүүлэх;
- Талууд акт үйлдэх;
- Гүйцэтгэгч болон нэрлэсэн худалдан авагч зургаан сарын дотор тээвэрлэхээр заасан.
Шалгах шаардлагатай:

- Нүүрсний эзэмшил яг хэзээ шилжсэн бэ?
- Нүүрсний чанар, жин, бодит үлдэгдлийг хэрхэн баталгаажуулсан бэ?
- Тээвэрлэлт хийгдээгүй бол эрсдэлийг хэн хариуцах байсан бэ?
- Нүүрсийг бодитоор хүлээлгэн өгсөн акт байгаа юу?
**4. Гэрээний 7.1-ийн нөхцөлийг өөрчилсөн**

Нэмэлт өөрчлөлтийн 1.4-т өмнөх гэрээний жил бүр нийлүүлэх нүүрсний нийт мөнгөн дүн тэнцүү байх зохицуулалтыг хассан байна.

Үүний оронд нийт хэмжээ, хуваарийг хавсралтаар баталгаажуулж, 2019 оны 12 дугаар сарын 19-нөөс нийлүүлэхээр өөрчилжээ.

Энэ өөрчлөлт нь нийлүүлэлтийн мөнгөн дүн, хугацаа, жилийн хуваарилалтад хэрхэн нөлөөлснийг шалгах хэрэгтэй.

**5. Нүүрс нөхөн нийлүүлэх нөхцөлийг өөрчилсөн**

1.5-д өмнө нь Худалдагчийг нөхөн нийлүүлэх үүргээс чөлөөлөх боломжтой байсан заалтыг өөрчилж, нэрлэсэн худалдан авагчийн саналаас үл хамааран уурхайн төлөвлөгөөтэй уялдуулан нөхөн нийлүүлэх нөхцөл оруулжээ.

Энэ нь нийлүүлэлтийн эрсдэл болон худалдан авагчийн эрхэд нөлөөлөх боломжтой.

Эдгээр нь одоогоор **сэжигтэй буюу нарийвчлан шалгах шаардлагатай нөхцөлүүд** болохоос авлига, гэмт хэрэг үйлдсэнийг нотолсон дүгнэлт биш.

## **2. Хуультай тулгасан нь**
Энд зөвхөн Үндсэн хууль бус, Компанийн тухай хуулийн холбогдох зохицуулалтыг мөн авч үзэх шаардлагатай.

Хуулийн заалт

Гэрээтэй холбогдох асуудал

Үндсэн хуулийн 5.2, 5.4

Өмчийн эрхийн хамгаалалт, эдийн засгийг зохицуулах зарчим

Үндсэн хуулийн 6.1–6.2

Байгалийн баялаг ард түмний мэдэл, төрийн хамгаалалтад байх

Үндсэн хуулийн 14.1

Хууль, шүүхийн өмнө эрх тэгш байх

Компанийн тухай хуулийн 84.4

Компанийн эрх ашгийг дээдлэх, ашиг сонирхлын зөрчлөөс зайлсхийх

Компанийн тухай хуулийн 87–88

Их хэмжээний хэлцэл хийх журам

Компанийн тухай хуулийн 89–93

Сонирхлын зөрчилтэй хэлцэл, түүний үр дагавар

Эдгээр зохицуулалтыг тухайн гэрээ байгуулагдсан үеийн хуулийн редакцтай тулгаж эцэслэх хэрэгтэй.

LEX.mn — Хуулийн AI зөвлөх+3

**Ялангуяа Компанийн тухай хуулийн 87–88 дугаар зүйл чухал.**

Компанийн хөрөнгийн 25 хувиас дээш зах зээлийн үнэтэй, өдөр тутмын үндсэн үйл ажиллагаатай холбоогүй хэлцэл их хэмжээний хэлцэлд хамаарах боломжтой. Ийм хэлцлийг батлах тусгай журамтай.

Энэ хэлцэл уг ангилалд хамаарах эсэхийг ЭТТ-ийн тухайн үеийн санхүүгийн тайлан, хэлцлийн шинж чанар болон ТУЗ-ийн шийдвэрээр шалгах шаардлагатай.

Хуулийн нэгдсэн портал

Мөн ашиг сонирхлын зөрчил байсан бол Компанийн тухай хуулийн 91–93 дугаар зүйлээр мэдээлэх, шийдвэрт оролцохгүй байх, зөвшөөрөл авах шаардлага үүсэж болно.

Хуулийн нэгдсэн портал+1

## **3. Одоогийн шалгалтын дүн**
**Нүүрсээр санхүүжилт барагдуулах**

Нэн түрүүнд

1.282 тэрбум ам.долларын санхүүжилт, нүүрсний үнэлгээ болон эдийн засгийн үндэслэлийг шалгах.

**Нэг сая тонн нүүрсний шилжүүлэлт**

Шалгах

Хүлээлцсэн акт, чанар, жин, эзэмшил шилжсэн хугацааг тулгах.

**ТУЗ-ийн зөвшөөрөл**

Нэн түрүүнд

2020.05.28-ны өдрийн 26 дугаар тогтоолын агуулга, үндэслэл, санал хураалтыг шалгах.

**Ашиг сонирхлын зөрчил**

Баримт дутуу

Хоёр компанийн удирдлага, хувьцаа эзэмшигч, эцсийн өмчлөгч болон зуучлагчдын холбоог шалгах.

**Гэрээний хугацааг буцаан өөрчилсөн**

Шалгах

2020 оны нэмэлтээр нийлүүлэлтийг 2019.12.19-нөөс эхлүүлэхээр өөрчилсөн шалтгааныг тогтоох.

## **4. Надад одоо хамгийн чухал нь дараах баримтууд хэрэгтэй**
Чиний оруулсан DOCX нь үндсэн гэрээний бүрэн эх биш, голчлон №2 нэмэлт өөрчлөлт болон үндсэн гэрээний зарим хэсэг байна. Тиймээс одоогоор бүх гэрээг хуульд нийцсэн эсэхээр эцэслэн дүгнэх боломжгүй.

Дараах баримтуудыг олж өгвөл илүү гүнзгий шалгана:

1. 2019.11.13-ны үндсэн нүүрс нийлүүлэх гэрээ.
2. Төмөр замын санхүүжилтийн гэрээ болон Нэмэлт өөрчлөлт №1.
3. ЭТТ-ийн ТУЗ-ийн 2020.05.28-ны өдрийн 26 дугаар тогтоол.
4. 213.43 сая ам.долларын нэмэлт ажлын төсөв, магадлалын дүгнэлт.
5. Нүүрс шилжүүлсэн бодит акт, нийлүүлэлт болон төлбөрийн бүртгэл.`;

function renderReportInline(text: string): ReactNode[] {
  return text.split(/(\*\*.+?\*\*)/u).map((part, index) =>
    part.startsWith("**") && part.endsWith("**")
      ? <strong key={index}>{part.slice(2, -2)}</strong>
      : part,
  );
}

function renderContractReport() {
  const blocks = CONTRACT_REPORT_TEXT.trim().split(/\n\s*\n/u);
  const renderedBlocks: ReactNode[] = [];

  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (block === "Хуулийн заалт" && blocks[index + 1] === "Гэрээтэй холбогдох асуудал") {
      const rows: Array<[string, string]> = [];
      let rowIndex = index + 2;
      while (rowIndex + 1 < blocks.length && !blocks[rowIndex].startsWith("Эдгээр зохицуулалтыг")) {
        rows.push([blocks[rowIndex], blocks[rowIndex + 1]]);
        rowIndex += 2;
      }
      renderedBlocks.push(
        <div className="table-scroll" key={`legal-table-${index}`}>
          <table>
            <thead>
              <tr><th>Хуулийн заалт</th><th>Гэрээтэй холбогдох асуудал</th></tr>
            </thead>
            <tbody>
              {rows.map(([provision, explanation]) => (
                <tr key={provision}><td>{provision}</td><td>{explanation}</td></tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      index = rowIndex - 1;
      continue;
    }

    const heading = block.match(/^##\s+\*\*(.+)\*\*$/u);
    if (heading) {
      renderedBlocks.push(<h4 key={index}>{renderReportInline(heading[1])}</h4>);
      continue;
    }

    const lines = block.split("\n");
    const blockContent: ReactNode[] = [];
    let paragraphLines: string[] = [];
    let bulletLines: string[] = [];
    let numberedLines: string[] = [];

    const flushParagraph = (): void => {
      if (paragraphLines.length === 0) return;
      blockContent.push(
        <p key={`paragraph-${blockContent.length}`}>
          {paragraphLines.map((line, lineIndex) => (
            <Fragment key={lineIndex}>
              {lineIndex > 0 && <br />}
              {renderReportInline(line)}
            </Fragment>
          ))}
        </p>,
      );
      paragraphLines = [];
    };
    const flushBullets = (): void => {
      if (bulletLines.length === 0) return;
      blockContent.push(
        <ul key={`bullets-${blockContent.length}`}>
          {bulletLines.map((line, lineIndex) => <li key={lineIndex}>{renderReportInline(line)}</li>)}
        </ul>,
      );
      bulletLines = [];
    };
    const flushNumbered = (): void => {
      if (numberedLines.length === 0) return;
      const start = Number(numberedLines[0].match(/^(\d+)\.\s/u)?.[1] ?? 1);
      blockContent.push(
        <ol key={`numbered-${blockContent.length}`} start={start}>
          {numberedLines.map((line, lineIndex) => (
            <li key={lineIndex}>{renderReportInline(line.replace(/^\d+\.\s/u, ""))}</li>
          ))}
        </ol>,
      );
      numberedLines = [];
    };

    for (const line of lines) {
      if (line.startsWith("- ")) {
        flushParagraph();
        flushNumbered();
        bulletLines.push(line.slice(2));
      } else if (/^\d+\.\s/u.test(line)) {
        flushParagraph();
        flushBullets();
        numberedLines.push(line);
      } else {
        flushBullets();
        flushNumbered();
        paragraphLines.push(line);
      }
    }
    flushParagraph();
    flushBullets();
    flushNumbered();
    renderedBlocks.push(<div key={index}>{blockContent}</div>);
  }
  return renderedBlocks;
}

const categories: Array<{ value: UploadedDocumentCategory; label: string }> = [
  { value: "contract", label: "Гэрээ" },
  { value: "audit_report", label: "Аудитын тайлан" },
  { value: "procurement", label: "Худалдан авалтын баримт" },
  { value: "financial", label: "Санхүүгийн баримт" },
  { value: "amendment", label: "Нэмэлт, өөрчлөлт" },
  { value: "appendix", label: "Хавсралт" },
  { value: "other", label: "Бусад" },
];

const factTypes: readonly DocumentFact["type"][] = [
  "party",
  "contract_number",
  "registration_number",
  "signing_date",
  "effective_date",
  "expiry_date",
  "contract_duration",
  "relevant_date",
  "amount",
  "obligation",
  "payment_condition",
  "delivery_schedule",
  "penalty",
  "liability",
  "termination",
  "extension",
  "approval",
  "supporting_document",
  "amendment",
];

const factLabels: Record<DocumentFact["type"], string> = {
  party: "Тал",
  contract_number: "Гэрээний дугаар",
  registration_number: "Бүртгэлийн дугаар",
  signing_date: "Байгуулсан огноо",
  effective_date: "Хүчин төгөлдөр огноо",
  expiry_date: "Дуусах огноо",
  contract_duration: "Гэрээний хугацаа",
  relevant_date: "Огноо",
  amount: "Дүн",
  obligation: "Үүргийн хэсэг",
  payment_condition: "Төлбөрийн нөхцөл",
  delivery_schedule: "Хүргэлт / хугацаа",
  penalty: "Алданги / торгууль",
  liability: "Хариуцлага",
  termination: "Цуцлах нөхцөл",
  extension: "Хугацаа сунгалт",
  approval: "Зөвшөөрөл / баталгаа",
  supporting_document: "Дэмжих баримт",
  amendment: "Нэмэлт, өөрчлөлт",
};

function isDocumentFactType(value: unknown): value is DocumentFact["type"] {
  return factTypes.some((type) => type === value);
}

function isUploadedCategory(value: unknown): value is UploadedDocumentCategory {
  return categories.some((category) => category.value === value);
}

function isExtractionStatus(value: unknown): value is LegalDocumentExtractionStatus {
  return value === "parsed" || value === "provided_text" || value === "ocr_required" || value === "incomplete" || value === "unreadable";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDocumentFact(value: unknown): value is DocumentFact {
  return isRecord(value) &&
    typeof value.id === "string" &&
    isDocumentFactType(value.type) &&
    typeof value.value === "string" &&
    typeof value.pageNumber === "number" &&
    typeof value.exactText === "string" &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high");
}

function isComparisonStatus(value: unknown): value is LegalComparisonStatus {
  return value === "potential_violation" ||
    value === "possible_risk" ||
    value === "insufficient_evidence" ||
    value === "no_issue_detected" ||
    value === "unverified";
}

function isLegalCitation(value: unknown): value is LegalProvisionCitation {
  return isRecord(value) &&
    typeof value.legalDocumentId === "string" &&
    typeof value.title === "string" &&
    typeof value.documentType === "string" &&
    (value.sourceUrl === null || typeof value.sourceUrl === "string") &&
    (value.effectiveDate === null || typeof value.effectiveDate === "string") &&
    typeof value.provisionId === "string" &&
    ["chapter", "article", "section", "clause", "unclassified"].includes(String(value.provisionType)) &&
    Array.isArray(value.pageNumbers) &&
    value.pageNumbers.every((page) => typeof page === "number") &&
    typeof value.exactText === "string";
}

function isComparisonFinding(value: unknown): value is LegalComparisonFinding {
  return isRecord(value) &&
    typeof value.id === "string" &&
    isComparisonStatus(value.status) &&
    isLegalCitation(value.legalProvision) &&
    isRecord(value.documentPassage) &&
    typeof value.documentPassage.uploadedDocumentId === "string" &&
    typeof value.documentPassage.originalFileName === "string" &&
    typeof value.documentPassage.factId === "string" &&
    typeof value.documentPassage.pageNumber === "number" &&
    typeof value.documentPassage.exactText === "string" &&
    typeof value.explanation === "string" &&
    Array.isArray(value.missingEvidence) &&
    value.missingEvidence.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high") &&
    value.humanLegalReviewRequired === true;
}

function isComparisonReport(value: unknown): value is LegalComparisonReport {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.uploadedDocumentId === "string" &&
    typeof value.createdAt === "string" &&
    isComparisonStatus(value.status) &&
    isRecord(value.documentOverview) &&
    Array.isArray(value.extractedFacts) &&
    value.extractedFacts.every(isDocumentFact) &&
    Array.isArray(value.findings) &&
    value.findings.every(isComparisonFinding) &&
    Array.isArray(value.relevantLaws) &&
    value.relevantLaws.every(isLegalCitation) &&
    Array.isArray(value.missingEvidence) &&
    value.missingEvidence.every((item) => typeof item === "string") &&
    Array.isArray(value.verificationSteps) &&
    value.verificationSteps.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high") &&
    Array.isArray(value.limitations) &&
    value.limitations.every((item) => typeof item === "string") &&
    value.humanLegalReviewRequired === true;
}

function isContractFindingStatus(value: unknown): value is ContractLegalFindingStatus {
  return value === "possible_risk" ||
    value === "potential_legal_violation" ||
    value === "insufficient_evidence" ||
    value === "unverified" ||
    value === "no_issue_identified";
}

function isContractReportStatus(value: unknown): value is ContractAnalysisReportStatus {
  return value === "completed" || value === "unverified" || value === "not_called";
}

function isContractFinding(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.finding_title === "string" &&
    (value.risk_level === "low" || value.risk_level === "medium" || value.risk_level === "high") &&
    isContractFindingStatus(value.finding_status) &&
    typeof value.explanation === "string" &&
    typeof value.contract_evidence_id === "string" &&
    typeof value.legal_provision_id === "string" &&
    typeof value.contract_quote === "string" &&
    typeof value.contract_page === "number" &&
    typeof value.legal_document_id === "string" &&
    typeof value.law_name === "string" &&
    typeof value.article_number === "string" &&
    typeof value.exact_legal_text === "string" &&
    typeof value.legal_source_url === "string" &&
    (value.legal_record_origin === "uploaded_pdf" || value.legal_record_origin === "provided_text") &&
    ["verified", "requires_review", "needs_review", "unverified"].includes(String(value.legal_verification_status)) &&
    (value.legal_effective_from === null || typeof value.legal_effective_from === "string") &&
    (value.legal_effective_to === null || typeof value.legal_effective_to === "string") &&
    (value.legal_version === null || typeof value.legal_version === "string") &&
    typeof value.legal_notes === "string" &&
    (value.legal_effective_date === null || typeof value.legal_effective_date === "string") &&
    (value.legal_page === null || typeof value.legal_page === "number") &&
    (value.applicable_event_date === null || typeof value.applicable_event_date === "string") &&
    typeof value.legal_comparison_explanation === "string" &&
    Array.isArray(value.required_additional_evidence) &&
    value.required_additional_evidence.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high") &&
    value.human_review_required === true;
}

function isContractContentRisk(value: unknown): boolean {
  return isRecord(value) &&
    typeof value.finding_title === "string" &&
    [
      "duration_delivery_mismatch",
      "payment_ambiguity",
      "price_change_unclear",
      "extension_or_approval_unclear",
      "termination_unclear",
      "liability_or_penalty_unclear",
      "acceptance_delivery_unclear",
      "unbalanced_obligations",
      "amendment_inconsistency",
      "supporting_documents_missing",
      "conflicting_clauses",
      "conflict_of_interest_indicators",
      "unusual_financial_arrangement",
      "integrity_risk_indicators",
      "other",
    ].includes(String(value.risk_category)) &&
    (value.risk_level === "low" || value.risk_level === "medium" || value.risk_level === "high") &&
    value.finding_status === "possible_risk" &&
    typeof value.explanation === "string" &&
    Array.isArray(value.contract_evidence_ids) &&
    value.contract_evidence_ids.every((id) => typeof id === "string") &&
    Array.isArray(value.contract_evidence) &&
    value.contract_evidence.length > 0 &&
    value.contract_evidence.every((item) =>
      isRecord(item) &&
      typeof item.id === "string" &&
      (item.clause_number === null || typeof item.clause_number === "string") &&
      typeof item.exact_text === "string" &&
      typeof item.page_number === "number",
    ) &&
    Array.isArray(value.required_additional_evidence) &&
    value.required_additional_evidence.every((item) => typeof item === "string") &&
    (value.confidence === "low" || value.confidence === "medium" || value.confidence === "high");
}

function isContractAnalysisReport(value: unknown): value is ContractLegalAnalysisReport {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.uploadedDocumentId === "string" &&
    typeof value.createdAt === "string" &&
    typeof value.provider === "string" &&
    typeof value.document_title === "string" &&
    typeof value.original_file_name === "string" &&
    isUploadedCategory(value.document_category) &&
    typeof value.page_count === "number" &&
    (isContractReportStatus(value.status) || isContractFindingStatus(value.status)) &&
    (value.ai_called === undefined || typeof value.ai_called === "boolean") &&
    (value.not_called_reason === undefined || value.not_called_reason === null || typeof value.not_called_reason === "string") &&
    (value.confirmed_signing_date === undefined ||
      value.confirmed_signing_date === null ||
      (isRecord(value.confirmed_signing_date) &&
        typeof value.confirmed_signing_date.date === "string" &&
        value.confirmed_signing_date.origin === "user_confirmed")) &&
    (value.content_observations === undefined ||
      (Array.isArray(value.content_observations) && value.content_observations.every((item) =>
        isRecord(item) &&
        typeof item.title === "string" &&
        typeof item.observation === "string" &&
        typeof item.contract_evidence_id === "string" &&
        typeof item.contract_quote === "string" &&
        typeof item.contract_page === "number" &&
        (item.confidence === "low" || item.confidence === "medium" || item.confidence === "high"),
      ))) &&
    (value.content_risks === undefined ||
      (Array.isArray(value.content_risks) && value.content_risks.every(isContractContentRisk))) &&
    Array.isArray(value.extracted_facts) &&
    value.extracted_facts.every(isDocumentFact) &&
    Array.isArray(value.event_dates) &&
    value.event_dates.every((item) =>
      isRecord(item) &&
      (item.fact_type === "signing_date" || item.fact_type === "effective_date") &&
      typeof item.date === "string" &&
      typeof item.page_number === "number" &&
      typeof item.exact_text === "string" &&
      (item.source === undefined || item.source === "extracted" || item.source === "ocr") &&
      (item.verified_for_legal_applicability === undefined ||
        typeof item.verified_for_legal_applicability === "boolean"),
    ) &&
    Array.isArray(value.findings) &&
    value.findings.every(isContractFinding) &&
    Array.isArray(value.missing_evidence) &&
    value.missing_evidence.every((item) => typeof item === "string") &&
    Array.isArray(value.limitations) &&
    value.limitations.every((item) => typeof item === "string") &&
    Array.isArray(value.verification_steps) &&
    value.verification_steps.every((item) => typeof item === "string") &&
    value.human_review_required === true;
}

function isDocumentSummary(value: unknown): value is UploadedDocumentSummary {
  return isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    isUploadedCategory(value.category) &&
    isExtractionStatus(value.extractionStatus) &&
    typeof value.pageCount === "number" &&
    typeof value.textPreview === "string" &&
    Array.isArray(value.ocrPages) &&
    value.ocrPages.every((page) =>
      isRecord(page) &&
      typeof page.pageNumber === "number" &&
      typeof page.textLength === "number" &&
      ["pending", "processing", "success", "needs_review", "failed", "skipped"].includes(String(page.ocrStatus)) &&
      (page.ocrText === undefined || typeof page.ocrText === "string") &&
      (page.ocrConfidence === undefined || typeof page.ocrConfidence === "number") &&
      (page.ocrError === undefined || typeof page.ocrError === "string"),
    ) &&
    Array.isArray(value.facts) &&
    value.facts.every(isDocumentFact);
}

function categoryLabel(category: UploadedDocumentCategory): string {
  return categories.find((item) => item.value === category)?.label ?? "Бусад";
}

function extractionLabel(status: UploadedDocumentSummary["extractionStatus"]): string {
  if (status === "parsed") return "Текст задласан";
  if (status === "ocr_required") return "OCR хүлээгдэж байна";
  if (status === "incomplete") return "Дутуу задласан";
  return "Уншигдахгүй";
}

function ocrStatusLabel(status: UploadedDocumentPageSummary["ocrStatus"]): string {
  const labels: Record<UploadedDocumentPageSummary["ocrStatus"], string> = {
    pending: "OCR хүлээгдэж байна",
    processing: "OCR хийгдэж байна",
    success: "OCR амжилттай",
    needs_review: "Дахин шалгах шаардлагатай",
    failed: "OCR амжилтгүй",
    skipped: "Текст хангалттай — алгассан",
  };
  return labels[status];
}

function isOcrPageStatus(value: unknown): value is UploadedDocumentPageSummary["ocrStatus"] {
  return value === "pending" ||
    value === "processing" ||
    value === "success" ||
    value === "needs_review" ||
    value === "failed" ||
    value === "skipped";
}

function comparisonStatusLabel(status: LegalComparisonStatus): string {
  const labels: Record<LegalComparisonStatus, string> = {
    potential_violation: "Хүний нягтлал шаардлагатай",
    possible_risk: "Болзошгүй хамаарал",
    insufficient_evidence: "Нотолгоо хангалтгүй",
    no_issue_detected: "Асуудал илрээгүй",
    unverified: "Баталгаажаагүй",
  };
  return labels[status];
}

function provisionLabel(provision: LegalProvisionCitation): string {
  const references = [
    provision.articleNumber ? `${provision.articleNumber}-р зүйл` : "",
    provision.sectionNumber ? `${provision.sectionNumber}-р хэсэг` : "",
    provision.clauseNumber ? `${provision.clauseNumber}-р заалт` : "",
  ].filter(Boolean);
  return references.join(" · ") || "Зүйл, хэсгийн дугаар танигдаагүй";
}

function contractStatusLabel(status: ContractLegalFindingStatus): string {
  const labels: Record<ContractLegalFindingStatus, string> = {
    possible_risk: "Болзошгүй эрсдэл",
    potential_legal_violation: "Хүний хяналт шаардлагатай",
    insufficient_evidence: "Нотолгоо хангалтгүй",
    unverified: "Баталгаажаагүй",
    no_issue_identified: "Энэ хүрээнд асуудал илрээгүй",
  };
  return labels[status];
}

function contractReportStatusLabel(status: ContractLegalAnalysisReport["status"]): string {
  if (status === "completed") return "Шинжилгээ дууссан";
  if (status === "not_called") return "Gemini дуудагдаагүй";
  if (status === "unverified") return "Баталгаажаагүй";
  return contractStatusLabel(status);
}

function dateLabel(value: string | null): string {
  return value ? new Date(value).toLocaleDateString("mn-MN") : "тодорхойгүй";
}

function verificationLabel(status: ContractLegalAnalysisReport["findings"][number]["legal_verification_status"]): string {
  if (status === "verified") return "Баталгаажсан";
  if (status === "needs_review" || status === "requires_review") return "Нягтлах шаардлагатай";
  return "Баталгаажаагүй";
}

function riskLabel(risk: ContractRiskLevel): string {
  const labels: Record<ContractRiskLevel, string> = { low: "Бага", medium: "Дунд", high: "Өндөр" };
  return labels[risk];
}

function contentRiskCategoryLabel(category: ContractContentRiskCategory): string {
  const labels: Record<ContractContentRiskCategory, string> = {
    duration_delivery_mismatch: "Гэрээний хугацаа ба хүргэлтийн хуваарь",
    payment_ambiguity: "Төлбөрийн нөхцөл",
    price_change_unclear: "Үнийн өөрчлөлт",
    extension_or_approval_unclear: "Сунгалт, зөвшөөрөл",
    termination_unclear: "Гэрээ цуцлах нөхцөл",
    liability_or_penalty_unclear: "Хариуцлага, алданги",
    acceptance_delivery_unclear: "Хүргэлт, хүлээн авалт",
    unbalanced_obligations: "Талуудын үүргийн тэнцвэр",
    amendment_inconsistency: "Нэмэлт гэрээний өөрчлөлт",
    supporting_documents_missing: "Дэмжих баримт",
    conflicting_clauses: "Заалтуудын зөрүү",
    conflict_of_interest_indicators: "Ашиг сонирхлын зөрчлийн шалгах сэжүүр",
    unusual_financial_arrangement: "Ер бусын санхүүгийн зохицуулалт",
    integrity_risk_indicators: "Шударга байдлын эрсдэлийн шалгах сэжүүр",
    other: "Бусад нөхцөл",
  };
  return labels[category];
}

function ContractAnalysisReportCard({ report }: { report: ContractLegalAnalysisReport }) {
  const riskLevels: ContractRiskLevel[] = ["high", "medium", "low"];
  return (
    <section className="contract-analysis-report">
      <header className="comparison-report-heading">
        <div>
          <h3>Gemini гэрээний шинжилгээ</h3>
          <p>{new Date(report.createdAt).toLocaleString("mn-MN")} · {report.provider} · Gemini {report.ai_called ?? report.provider !== "not_called" ? "дуудсан" : "дуудаагүй"}</p>
        </div>
        <span className={`status-pill contract-analysis-status-${report.status}`}>{contractReportStatusLabel(report.status)}</span>
      </header>
      {report.confirmed_signing_date && (
        <p className="contract-date-origin">
          Хэрэглэгчийн эх гэрээнээс баталгаажуулсан гарын үсгийн огноо: {dateLabel(report.confirmed_signing_date.date)} · эх: user_confirmed.
          PDF-ээс автоматаар ялгасан огноонуудыг тусад нь хадгалсан.
        </p>
      )}
      <p className="contract-analysis-caveat">
        Хууль зүйн олдвор нь гэрээний хуудастай эшлэл болон тухайн үйл явдлын албан эх сурвалж, хүчинтэй хугацаа нь баталгаажсан Legalinfo заалтад тулгуурлана. Ийм баталгаажсан заалт олдохгүй бол зөвхөн гэрээний агуулгыг шинжилнэ.
        Автоматаар гаргасан “potential_legal_violation” төлөвийг систем “possible_risk” болгон бууруулж, эцсийн дүгнэлтийг хуульчид үлдээнэ.
      </p>
      {report.findings.length === 0 && (
        <p className="comparison-empty">
          {report.provider === "not_called"
            ? `Gemini дуудагдаагүй. Шалтгаан: ${report.not_called_reason ?? "Техникийн урьдчилсан нөхцөл хангагдаагүй."}`
            : "Gemini хууль зүйн эшлэлтэй олдвор буцаагаагүй. Энэ нь гэрээнд асуудал байхгүй гэсэн баталгаа биш."}
        </p>
      )}
      <section className="contract-content-observations">
        <h4>A. Гэрээний агуулгын ажиглалт</h4>
        {!report.content_observations?.length
          ? <p>Эх PDF-ийн эшлэлээр баталгаажсан агуулгын ажиглалт үүсээгүй.</p>
          : report.content_observations.map((observation) => (
            <article key={`${report.id}-${observation.contract_evidence_id}-${observation.title}`}>
              <h5>{observation.title} · итгэлцэл {observation.confidence}</h5>
              <p>{observation.observation}</p>
              <blockquote>Хуудас {observation.contract_page}: {observation.contract_quote}</blockquote>
            </article>
          ))}
      </section>
      <section className="contract-risk-group">
        <h4>B. Болзошгүй эрсдэл — шалгах сэжүүр болохоос зөрчлийн дүгнэлт биш</h4>
        {(report.content_risks ?? []).length === 0
          ? <p>Эх PDF-ийн эшлэлээр баталгаажсан агуулгын эрсдэл үүсээгүй. Энэ нь гэрээнд асуудал байхгүй гэсэн баталгаа биш.</p>
          : (report.content_risks ?? []).map((risk, riskIndex) => (
            <article className={`contract-risk-finding contract-risk-${risk.risk_level}`} key={`${report.id}-content-risk-${riskIndex}`}>
              <div className="contract-finding-title">
                <h5>{risk.finding_title}</h5>
                <span className="status-pill contract-analysis-status-possible_risk">{riskLabel(risk.risk_level)} · Болзошгүй эрсдэл</span>
              </div>
              <p className="contract-law-date">Төрөл: {contentRiskCategoryLabel(risk.risk_category)} · Итгэлцэл: {risk.confidence}</p>
              <p className="contract-finding-explanation">{risk.explanation}</p>
              {risk.contract_evidence.map((evidence) => (
                <section className="contract-risk-evidence" key={`${report.id}-${riskIndex}-${evidence.id}`}>
                  <h6>Гэрээний заалт: {evidence.clause_number ?? "эх эшлэлд дугаар тусгагдаагүй"} · PDF хуудас {evidence.page_number}</h6>
                  <blockquote>{evidence.exact_text}</blockquote>
                  <a href={`/api/document-analysis/file?documentId=${encodeURIComponent(report.uploadedDocumentId)}`}>Гэрээний PDF татах</a>
                </section>
              ))}
              <div className="contract-finding-footer">
                <strong>Шалгах шаардлагатай баримт</strong>
                {risk.required_additional_evidence.length === 0
                  ? <p>Нэмэлт баримтыг хуульчаар тодорхойлуулна.</p>
                  : <ul>{risk.required_additional_evidence.map((item, index) => <li key={`${report.id}-risk-${riskIndex}-extra-${index}`}>{item}</li>)}</ul>}
              </div>
            </article>
          ))}
      </section>
      {report.findings.length > 0 && (
        <>
          <h4 className="contract-report-section-heading">C. Хуультай холбоотой эрсдэл</h4>
          {riskLevels.map((riskLevel) => {
            const findings = report.findings.filter((finding) => finding.risk_level === riskLevel);
            if (findings.length === 0) return null;
            return (
              <div className={`contract-risk-group contract-risk-${riskLevel}`} key={riskLevel}>
                <h4>{riskLabel(riskLevel)} хуулийн холбоотой эрсдэл ({findings.length})</h4>
                {findings.map((finding) => (
              <article className="contract-risk-finding" key={`${report.id}-${finding.legal_provision_id}-${finding.contract_evidence_id}`}>
                <div className="contract-finding-title">
                  <h5>{finding.finding_title}</h5>
                  <span className={`status-pill contract-analysis-status-${finding.finding_status}`}>
                    {contractStatusLabel(finding.finding_status)}
                  </span>
                </div>
                <p className="contract-finding-explanation">{finding.explanation}</p>
                <div className="contract-evidence-pair">
                  <section>
                    <h6>Гэрээний эх · хуудас {finding.contract_page}</h6>
                    <blockquote>{finding.contract_quote}</blockquote>
                    <a href={`/api/document-analysis/file?documentId=${encodeURIComponent(report.uploadedDocumentId)}`}>Гэрээний PDF татах</a>
                  </section>
                  <section>
                    <h6>{finding.law_name} · {finding.article_number}-р зүйл</h6>
                        <p className="contract-law-date">Эрсдэлийн төрөл: Хуультай харьцуулах шаардлагатай</p>
                    <p className="contract-law-date">
                      <span className={`status-pill ${finding.legal_verification_status === "verified" ? "status-published" : "status-unverified"}`}>{verificationLabel(finding.legal_verification_status)}</span>
                      {" "}Хүчинтэй: {dateLabel(finding.legal_effective_date)} · үйл явдал: {dateLabel(finding.applicable_event_date)} · PDF хуудас {finding.legal_page ?? "тодорхойгүй"}
                    </p>
                    <blockquote>{finding.exact_legal_text}</blockquote>
                    {finding.legal_record_origin === "uploaded_pdf" && <a href={`/api/legal-library/file?documentId=${encodeURIComponent(finding.legal_document_id)}`}>Хуулийн эх PDF татах</a>}
                    <a href={finding.legal_source_url} target="_blank" rel="noreferrer">Legalinfo эх сурвалж</a>
                    {finding.legal_notes && <p>{finding.legal_notes}</p>}
                  </section>
                </div>
                <p className="contract-legal-explanation">{finding.legal_comparison_explanation}</p>
                <div className="contract-finding-footer">
                  <span>Итгэлцэл: {finding.confidence} · хүний нягтлал шаардлагатай</span>
                  <div>
                    <strong>Нэмэлт нотолгоо</strong>
                    {finding.required_additional_evidence.length === 0
                      ? <p>AI тодорхой нэмэлт баримт нэрлээгүй; эх баримтыг хуульчаар нягтална.</p>
                      : <ul>{finding.required_additional_evidence.map((item, index) => <li key={`${finding.contract_evidence_id}-extra-${index}`}>{item}</li>)}</ul>}
                  </div>
                </div>
              </article>
                ))}
              </div>
            );
          })}
        </>
      )}
      <div className="comparison-follow-up">
        <div>
          <h5>D. Нотолгоо дутуу асуудал</h5>
          {report.missing_evidence.length === 0
            ? <p>Тайлангийн түвшинд тусгайлан заасан зүйл алга; олдвор тус бүрийн нэмэлт нотолгоог шалгана.</p>
            : <ul>{report.missing_evidence.map((item, index) => <li key={`${report.id}-missing-${index}`}>{item}</li>)}</ul>}
        </div>
        <div>
          <h5>E. Шалгах шаардлагатай баримт, алхам</h5>
          <ul>
            {[...new Set([
              ...(report.content_risks ?? []).flatMap((risk) => risk.required_additional_evidence),
              ...report.findings.flatMap((finding) => finding.required_additional_evidence),
              ...report.verification_steps,
            ])].map((item, index) => <li key={`${report.id}-step-${index}`}>{item}</li>)}
          </ul>
        </div>
      </div>
      <div className="comparison-follow-up contract-analysis-limitations">
        <div><h5>Хязгаарлалт</h5><ul>{report.limitations.map((item, index) => <li key={`${report.id}-limit-${index}`}>{item}</li>)}</ul></div>
      </div>
      <a className="button button-secondary contract-report-download" href={`/api/document-analysis/analyze/report?analysisId=${encodeURIComponent(report.id)}`}>
        <Download size={14} />PDF тайлан татах
      </a>
    </section>
  );
}

export function DocumentAnalysisPage() {
  const [documents, setDocuments] = useState<UploadedDocumentSummary[]>([]);
  const [reports, setReports] = useState<LegalComparisonReport[]>([]);
  const [contractAnalyses, setContractAnalyses] = useState<ContractLegalAnalysisReport[]>([]);
  const [confirmedSigningDates, setConfirmedSigningDates] = useState<Record<string, string>>({});
  const [confirmedDateChecks, setConfirmedDateChecks] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [comparisonBusyId, setComparisonBusyId] = useState("");
  const [analysisDocumentId, setAnalysisDocumentId] = useState("");
  const [geminiRequestDocumentId, setGeminiRequestDocumentId] = useState("");
  const [reportDocumentIds, setReportDocumentIds] = useState<string[]>([]);
  const [analysisStageIndex, setAnalysisStageIndex] = useState(0);
  const [analysisProgress, setAnalysisProgress] = useState(0);
  const analysisTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const analysisInProgressRef = useRef("");
  const ocrQueueRef = useRef<Promise<void>>(Promise.resolve());
  const queuedOcrDocumentIdsRef = useRef(new Set<string>());
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function fetchDocuments(): Promise<UploadedDocumentSummary[]> {
    const response = await fetch("/api/document-analysis", { cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok || !isRecord(payload) || !Array.isArray(payload.documents) || !payload.documents.every(isDocumentSummary)) {
      throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Баримтын жагсаалтыг уншиж чадсангүй.");
    }
    return payload.documents;
  }

  async function fetchReports(): Promise<LegalComparisonReport[]> {
    const response = await fetch("/api/document-analysis/compare", { cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok || !isRecord(payload) || !Array.isArray(payload.reports) || !payload.reports.every(isComparisonReport)) {
      throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Харьцуулалтын тайланг уншиж чадсангүй.");
    }
    return payload.reports;
  }

  async function fetchContractAnalyses(): Promise<ContractLegalAnalysisReport[]> {
    const response = await fetch("/api/document-analysis/analyze", { cache: "no-store" });
    const payload: unknown = await response.json();
    if (!response.ok || !isRecord(payload) || !Array.isArray(payload.reports) || !payload.reports.every(isContractAnalysisReport)) {
      throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Gemini шинжилгээний тайланг уншиж чадсангүй.");
    }
    return payload.reports;
  }

  async function loadDocuments(): Promise<void> {
    setDocuments(await fetchDocuments());
  }

  const runDocumentOcr = useCallback(async (documentId: string): Promise<void> => {
    const response = await fetch("/api/document-analysis/ocr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId }),
    });
    if (!response.ok) {
      const payload: unknown = await response.json();
      throw new Error(isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "OCR боловсруулалтыг эхлүүлж чадсангүй.");
    }
    if (!response.body) throw new Error("OCR progress stream хоосон байна.");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let completed = false;
    const handleEvent = (line: string): void => {
      if (!line.trim()) return;
      const event: unknown = JSON.parse(line);
      if (!isRecord(event) || typeof event.type !== "string") {
        throw new Error("OCR progress event-ийн бүтэц буруу байна.");
      }
      if (event.type === "progress") {
        if (typeof event.processedPages === "number" && typeof event.totalPages === "number") {
          setOcrProgress({
            documentId,
            processedPages: event.processedPages,
            totalPages: event.totalPages,
            ...(typeof event.pageNumber === "number" ? { currentPage: event.pageNumber } : {}),
          });
        }
        if (
          typeof event.pageNumber === "number" &&
          isOcrPageStatus(event.pageStatus)
        ) {
          const pageStatus = event.pageStatus;
          setDocuments((current) => current.map((document) => document.id !== documentId ? document : {
            ...document,
            ocrPages: document.ocrPages.map((page) => page.pageNumber !== event.pageNumber ? page : {
              ...page,
              ocrStatus: pageStatus,
              ...(typeof event.ocrText === "string" ? { ocrText: event.ocrText } : {}),
              ...(typeof event.confidence === "number" ? { ocrConfidence: event.confidence } : {}),
            }),
          }));
        }
        return;
      }
      if (event.type === "complete") {
        if (!isDocumentSummary(event.document)) {
          throw new Error("OCR дууссан баримтын мэдээллийн бүтэц буруу байна.");
        }
        completed = true;
        const updatedDocument = event.document;
        setDocuments((current) => current.map((document) =>
          document.id === documentId ? updatedDocument : document,
        ));
        const successfulPages = updatedDocument.ocrPages.filter((page) =>
          page.ocrStatus === "success" || page.ocrStatus === "needs_review",
        ).length;
        setMessage(`OCR дууслаа: ${successfulPages} хуудас текст таньж, ${updatedDocument.pageCount} хуудасны төлөвийг хадгаллаа.`);
        return;
      }
      if (event.type === "error") {
        throw new Error(typeof event.error === "string" ? event.error : "OCR боловсруулахад алдаа гарлаа.");
      }
      throw new Error("Танигдаагүй OCR progress event ирлээ.");
    };

    try {
      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) handleEvent(line);
        if (done) break;
      }
      if (buffer.trim()) handleEvent(buffer);
      if (!completed) throw new Error("OCR stream тайлангийн үр дүн ирүүлэлгүй дууслаа.");
    } finally {
      reader.releaseLock();
      setOcrProgress((current) => current?.documentId === documentId ? null : current);
    }
  }, []);

  const queueDocumentOcr = useCallback((documentId: string): void => {
    if (queuedOcrDocumentIdsRef.current.has(documentId)) return;
    queuedOcrDocumentIdsRef.current.add(documentId);
    const queuedRun = ocrQueueRef.current.then(() => runDocumentOcr(documentId));
    ocrQueueRef.current = queuedRun
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "OCR боловсруулахад алдаа гарлаа.");
      })
      .finally(() => {
        queuedOcrDocumentIdsRef.current.delete(documentId);
      });
  }, [runDocumentOcr]);

  useEffect(() => {
    for (const document of documents) {
      if (document.ocrPages.some((page) => page.ocrStatus === "pending")) {
        queueDocumentOcr(document.id);
      }
    }
  }, [documents, queueDocumentOcr]);

  useEffect(() => {
    let active = true;
    fetchDocuments()
      .then((items) => {
        if (active) setDocuments(items);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Баримтын жагсаалтыг уншиж чадсангүй.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    fetchReports()
      .then((savedReports) => {
        if (active) setReports(savedReports);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Харьцуулалтын тайланг уншиж чадсангүй.");
      });
    fetchContractAnalyses()
      .then((savedAnalyses) => {
        if (active) setContractAnalyses(savedAnalyses);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Gemini шинжилгээний тайланг уншиж чадсангүй.");
      });
    return () => {
      active = false;
      analysisTimersRef.current.forEach((timer) => clearTimeout(timer));
      analysisTimersRef.current = [];
      analysisInProgressRef.current = "";
    };
  }, []);

  async function uploadPdf(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    const form = event.currentTarget;
    try {
      const body = new FormData(form);
      const file = body.get("file");
      if (typeof File !== "undefined" && file instanceof File && file.size > DOCUMENT_ANALYSIS_PDF_MAX_BYTES) {
        throw new Error("PDF файлын хэмжээ 50 MiB-аас их байна.");
      }
      const response = await fetch("/api/document-analysis", { method: "POST", body });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "PDF файл задлахад алдаа гарлаа.");
      }

      let uploadedDocument: UploadedDocumentSummary | undefined;
      let restoredFromSavedList = false;
      const responseDocumentId =
        isRecord(payload) &&
        isRecord(payload.document) &&
        typeof payload.document.id === "string"
          ? payload.document.id
          : undefined;
      if (isRecord(payload) && isDocumentSummary(payload.document)) {
        uploadedDocument = payload.document;
      } else if (responseDocumentId) {
        const savedDocuments = await fetchDocuments();
        uploadedDocument = savedDocuments.find((document) => document.id === responseDocumentId);
        if (uploadedDocument) {
          setDocuments(savedDocuments);
          restoredFromSavedList = true;
        }
      }
      if (!uploadedDocument) {
        throw new Error("Баримтыг хадгалсан боловч хариуны бүтэц буруу байна.");
      }
      const uploadStatus = uploadedDocument.extractionStatus;
      setMessage(
        uploadStatus === "ocr_required"
          ? "PDF-г хадгаллаа. Хуудаснуудаас давтагдсан толгой текст л танигдсан тул гэрээний үндсэн агуулгыг уншихад OCR шаардлагатай."
          : uploadStatus === "unreadable"
            ? "PDF-г хадгаллаа, гэхдээ уншигдахуйц текст гаргаж чадсангүй. Эх PDF-ийн бүтцийг шалгах шаардлагатай."
            : "PDF-г хадгалж, хуудсаар эшилсэн баримтуудыг ялгалаа. Баримт бүрийн нарийвчлал бага тул эхтэй тулган нягтална уу.",
      );
      form.reset();
      if (!restoredFromSavedList) await loadDocuments();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "PDF файл хадгалахад алдаа гарлаа.");
    } finally {
      setBusy(false);
    }
  }

  async function compareWithLegalLibrary(documentId: string): Promise<void> {
    setError("");
    setMessage("");
    setComparisonBusyId(documentId);
    try {
      const response = await fetch("/api/document-analysis/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId }),
      });
      const payload: unknown = await response.json();
      const report = isRecord(payload) ? payload.report : undefined;
      if (!response.ok || !isComparisonReport(report)) {
        throw new Error(isRecord(payload) && typeof payload.error === "string" ? payload.error : "Харьцуулалтын тайлан үүсгэж чадсангүй.");
      }
      setReports((current) => [report, ...current.filter((item) => item.id !== report.id)]);
      setMessage("Харьцуулалтын тайлан хадгалагдлаа. Болзошгүй хамаарлыг зөрчил гэж дүгнээгүй; хуульч эх баримтаар нягтална.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Харьцуулалтын тайлан үүсгэж чадсангүй.");
    } finally {
      setComparisonBusyId("");
    }
  }

  async function runRealContractAnalysis(documentId: string): Promise<void> {
    if (geminiRequestDocumentId) return;
    setError("");
    setMessage("");
    setGeminiRequestDocumentId(documentId);
    try {
      const confirmedDate = confirmedSigningDates[documentId];
      const confirmedDateChecked = confirmedDateChecks[documentId] === true;
      const response = await fetch("/api/document-analysis/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          ...(confirmedDate && confirmedDateChecked
            ? { confirmedSigningDate: confirmedDate, confirmedDateChecked: true }
            : {}),
        }),
      });
      const payload: unknown = await response.json();
      const report = isRecord(payload) ? payload.report : undefined;
      if (isContractAnalysisReport(report)) {
        setContractAnalyses((current) => [report, ...current.filter((item) => item.id !== report.id)]);
      }
      if (!response.ok) {
        throw new Error(isRecord(payload) && typeof payload.error === "string"
          ? payload.error
          : "Gemini бодит шинжилгээг дуусгаж чадсангүй.");
      }
      if (!isContractAnalysisReport(report)) {
        throw new Error("Gemini-ийн хариунд хадгалсан тайлан ирсэнгүй.");
      }
      setMessage(report.ai_called
        ? "Gemini API бодит шинжилгээг хийж, эх эшлэлтэй тайланг хадгаллаа."
        : `Gemini дуудагдаагүй. Шалтгаан: ${report.not_called_reason ?? "Шинжилгээний урьдчилсан нөхцөл хангагдаагүй."}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gemini бодит шинжилгээ боловсруулахад алдаа гарлаа.");
    } finally {
      setGeminiRequestDocumentId("");
    }
  }

  function runContractAnalysisSimulation(documentId: string): void {
    if (analysisInProgressRef.current) return;
    analysisTimersRef.current.forEach((timer) => clearTimeout(timer));
    analysisTimersRef.current = [];
    analysisInProgressRef.current = documentId;
    setError("");
    setMessage("");
    setAnalysisDocumentId(documentId);
    setAnalysisStageIndex(0);
    setAnalysisProgress(0);

    const schedule = (callback: () => void, delay: number): void => {
      analysisTimersRef.current.push(setTimeout(callback, delay));
    };
    const progressByStage = [0, 16, 32, 48, 64, 80];
    schedule(() => setAnalysisProgress(4), 250);
    for (let index = 1; index < ANALYSIS_LOADING_STAGES.length; index += 1) {
      schedule(() => {
        setAnalysisStageIndex(index);
        setAnalysisProgress(progressByStage[index]);
      }, index * (ANALYSIS_LOADING_DURATION_MS / ANALYSIS_LOADING_STAGES.length));
    }
    schedule(() => setAnalysisProgress(94), 6_950);
    schedule(() => setAnalysisProgress(100), 7_200);
    schedule(() => {
      setReportDocumentIds((current) =>
        current.includes(documentId) ? current : [...current, documentId],
      );
      setAnalysisDocumentId("");
      analysisInProgressRef.current = "";
      analysisTimersRef.current = [];
    }, ANALYSIS_LOADING_DURATION_MS);
  }

  return (
    <div className="page-stack">
      <section className="welcome-row">
        <div><div className="eyebrow">БАРИМТЫН ШИНЖИЛГЭЭ</div><h1>Гэрээ, тайлан шинжлэх</h1><p>PDF эхийг хадгалж, танигдсан баримтыг эх хуудастай нь харуулна.</p></div>
        <span className="count-badge">{documents.length} баримт</span>
      </section>
      <div className="principle-banner"><Info size={18} /><p><strong>Баримтад тулгуурласан шинжилгээ.</strong> Гарын үсгийн огноо тодорхойгүй байсан ч Gemini гэрээний задлагдсан агуулгыг шинжилнэ. Хуультай харьцуулахад зөвхөн албан эх сурвалж болон тухайн үйл явдлын хүчинтэй хувилбар нь баталгаажсан заалт ашиглана; OCR огноог хууль сонгоход ашиглахгүй. Баталгаажаагүй хууль олдвол зөвхөн гэрээний эхийг шинжилнэ. Олдвор нь хууль зөрчсөн, авлига эсвэл буруутай үйлдлийн эцсийн дүгнэлт биш; хуульч нягтална. Нэвтрэлт байхгүй тул зөвхөн итгэмжлэгдсэн дотоод MVP орчинд ашиглана.</p></div>
      {message && <div className="inline-message" role="status">{message}</div>}
      {error && <div className="inline-message legal-error" role="alert">{error}</div>}

      <section className="panel requirements-panel">
        <div className="panel-heading"><div><h2>Шинжлэх PDF оруулах</h2><p>Гэрээ, аудит, худалдан авалт, санхүү, нэмэлт болон хавсралтын баримт. PDF файлын дээд хэмжээ: 50 MiB.</p></div><Upload size={19} /></div>
        <form className="legal-upload-form document-upload-form" onSubmit={uploadPdf}>
          <label>Баримтын төрөл<select name="category" required defaultValue="contract">{categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}</select></label>
          <label className="legal-file-field">PDF файл<input name="file" type="file" accept="application/pdf,.pdf" required /></label>
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? "Уншиж байна..." : <><FileSearch size={15} />Хадгалж, шинжлэх</>}</button>
        </form>
      </section>

      <section className="document-analysis-list">
        {loading && <div className="panel legal-empty">Баримтуудыг уншиж байна...</div>}
        {!loading && documents.length === 0 && <div className="panel legal-empty">Шинжилсэн PDF баримт алга.</div>}
        {documents.map((document) => (
          <article className="panel uploaded-document-card" key={document.id}>
            <header>
              <div><FileText size={18} /><div><h2>{document.title}</h2><p>{categoryLabel(document.category)} · {document.pageCount} хуудас · {new Date(document.uploadedAt).toLocaleDateString("mn-MN")}</p></div></div>
              <span className={`status-pill ${document.extractionStatus === "parsed" ? "status-published" : "status-unverified"}`}>{extractionLabel(document.extractionStatus)}</span>
            </header>
            {document.textPreview && <p className="legal-preview">{document.textPreview}</p>}
            {document.extractionError && <p className="document-extraction-warning">{document.extractionError}</p>}
            {document.extractionStatus === "ocr_required" && (
              <p className="document-extraction-warning">
                Задлагдсан текстэд давтагдсан толгой хэсэг л байна. Гэрээний заалтуудыг уншихын тулд OCR шаардлагатай.
              </p>
            )}
            {ocrProgress?.documentId === document.id && (
              <section className="document-ocr-progress" role="status" aria-live="polite">
                <div>
                  <strong>OCR хийгдэж байна</strong>
                  <span>
                    {ocrProgress.processedPages} / {ocrProgress.totalPages} хуудас
                    {ocrProgress.currentPage ? ` · Одоо ${ocrProgress.currentPage}-р хуудсыг уншиж байна` : ""}
                  </span>
                </div>
                <progress
                  max={ocrProgress.totalPages || 1}
                  value={ocrProgress.processedPages}
                  aria-label="OCR боловсруулалтын явц"
                />
              </section>
            )}
            {document.ocrPages.some((page) => page.ocrStatus !== "skipped") && (
              <details className="document-ocr-pages">
                <summary>
                  Хуудас бүрийн OCR төлөв · {document.ocrPages.filter((page) =>
                    page.ocrStatus === "success" || page.ocrStatus === "needs_review",
                  ).length} / {document.pageCount} уншсан
                </summary>
                <div className="document-ocr-page-list">
                  {document.ocrPages.map((page) => (
                    <article key={page.pageNumber}>
                      <div>
                        <strong>Хуудас {page.pageNumber}</strong>
                        <span className={`document-ocr-status document-ocr-status-${page.ocrStatus}`}>
                          {ocrStatusLabel(page.ocrStatus)}
                        </span>
                        {page.ocrConfidence !== undefined && (
                          <span>Итгэлцэл {Math.round(page.ocrConfidence)}%</span>
                        )}
                      </div>
                      {page.ocrError && <p>{page.ocrError}</p>}
                      {page.ocrText && <pre>{page.ocrText}</pre>}
                    </article>
                  ))}
                </div>
              </details>
            )}
            {document.facts.length === 0 && <p className="legal-empty">Автоматаар танигдсан баримт алга. Эх PDF-ийг гараар нягтлах шаардлагатай.</p>}
            {document.facts.length > 0 && (
              <div className="document-facts">
                {document.facts.map((fact) => (
                  <article className="document-fact" key={fact.id}>
                    <div><strong>{factLabels[fact.type] ?? "Танигдсан мөр"}</strong><span>Хуудас {fact.pageNumber} · итгэлцэл бага</span></div>
                    <p>{fact.value}</p>
                    <blockquote>{fact.exactText}</blockquote>
                  </article>
                ))}
              </div>
            )}
            <button
              className="button button-secondary comparison-trigger"
              type="button"
              disabled={comparisonBusyId === document.id}
              onClick={() => void compareWithLegalLibrary(document.id)}
            >
              <Scale size={14} />{comparisonBusyId === document.id ? "Харьцуулж байна..." : "Хуулийн сантай харьцуулах"}
            </button>
            {document.category === "contract" && (
              <>
                <div className="contract-date-confirmation">
                  <label htmlFor={`confirmed-signing-date-${document.id}`}>Гэрээ байгуулсан огноо (заавал биш)</label>
                  <input
                    id={`confirmed-signing-date-${document.id}`}
                    type="date"
                    value={confirmedSigningDates[document.id] ?? ""}
                    onChange={(event) => {
                      const date = event.currentTarget.value;
                      setConfirmedSigningDates((current) => ({ ...current, [document.id]: date }));
                      if (!date) setConfirmedDateChecks((current) => ({ ...current, [document.id]: false }));
                    }}
                  />
                  <label className="contract-date-confirmation-check">
                    <input
                      type="checkbox"
                      checked={confirmedDateChecks[document.id] ?? false}
                      disabled={!confirmedSigningDates[document.id]}
                      onChange={(event) => setConfirmedDateChecks((current) => ({
                        ...current,
                        [document.id]: event.currentTarget.checked,
                      }))}
                    />
                    Энэ огноог эх гэрээтэй тулгаж шалгасан
                  </label>
                  <p>Огноо тодорхойгүй байсан ч Gemini гэрээний задлагдсан агуулгыг шинжилнэ. Баталгаажуулсан огноо нь PDF-ээс ялгасан огноог өөрчлөхгүй.</p>
                </div>
                <div className="contract-analysis-actions">
                  <button
                    className="button button-primary contract-analysis-trigger"
                    type="button"
                    disabled={Boolean(analysisDocumentId)}
                    onClick={() => runContractAnalysisSimulation(document.id)}
                  >
                    {analysisDocumentId === document.id
                      ? <><LoaderCircle className="demo-analysis-spinner" size={15} />Шинжилж байна...</>
                      : <><Sparkles size={14} />Gemini шинжилгээ</>}
                  </button>
                  <button
                    className="button button-secondary contract-analysis-trigger"
                    type="button"
                    disabled={Boolean(geminiRequestDocumentId)}
                    onClick={() => void runRealContractAnalysis(document.id)}
                  >
                    {geminiRequestDocumentId === document.id
                      ? <><LoaderCircle className="demo-analysis-spinner" size={15} />Бодит Gemini шинжилж байна...</>
                      : <><Sparkles size={14} />Gemini API бодит шинжилгээ</>}
                  </button>
                </div>
                {geminiRequestDocumentId === document.id && (
                  <p className="inline-message" role="status">Бүх задласан болон OCR текстийг хуудсаар нь Gemini-д дамжуулж байна. Хариу баталгаажиж, тайлан хадгалагдахаас өмнө амжилттай гэж тэмдэглэхгүй.</p>
                )}
                {analysisDocumentId === document.id && (
                  <section className="demo-analysis-loading" role="status" aria-live="polite">
                    <header>
                      <div className="demo-analysis-loading-icon"><LoaderCircle className="demo-analysis-spinner" size={22} /></div>
                      <div><h3>Гэрээний шинжилгээ</h3></div>
                    </header>
                    <p className="demo-analysis-stage">{ANALYSIS_LOADING_STAGES[analysisStageIndex]}</p>
                    <div className="demo-analysis-progress-label">
                      <span>Шинжилгээний явц</span>
                      <span>{analysisProgress}%</span>
                    </div>
                    <div
                      className="demo-analysis-progress-track"
                      role="progressbar"
                      aria-label="Шинжилгээний явц"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={analysisProgress}
                    >
                      <div className="demo-analysis-progress-value" style={{ width: `${analysisProgress}%` }} />
                    </div>
                  </section>
                )}
                {reportDocumentIds.includes(document.id) && analysisDocumentId !== document.id && (
                  <section className="demo-analysis-report" aria-label="Гэрээний шинжилгээний тайлан">
                    <div className="demo-analysis-report-content">{renderContractReport()}</div>
                  </section>
                )}
              </>
            )}
            {contractAnalyses.filter((report) => report.uploadedDocumentId === document.id).map((report) => (
              <ContractAnalysisReportCard report={report} key={report.id} />
            ))}
            {reports.filter((report) => report.uploadedDocumentId === document.id).map((report) => (
              <section className="comparison-report" key={report.id}>
                <header className="comparison-report-heading">
                  <div><h3>Харьцуулалтын тайлан</h3><p>{new Date(report.createdAt).toLocaleString("mn-MN")} · итгэлцэл бага</p></div>
                  <span className={`status-pill comparison-status-${report.status}`}>{comparisonStatusLabel(report.status)}</span>
                </header>
                <div className="comparison-safeguard"><Info size={15} /><p>Автомат хамаарлын тэмдэглэгээ нь хууль зүйн дүгнэлт биш. Хүний эрх зүйн хяналт заавал шаардлагатай.</p></div>
                {report.findings.map((finding) => (
                  <article className="comparison-finding" key={finding.id}>
                    <h4>{finding.legalProvision.title} · {provisionLabel(finding.legalProvision)}</h4>
                    <p className="comparison-page-reference">Хуулийн эх: хуудас {finding.legalProvision.pageNumbers.join(", ") || "тодорхойгүй"}</p>
                    <blockquote>{finding.legalProvision.exactText}</blockquote>
                    <a className="comparison-source-link" href={`/api/legal-library/file?documentId=${encodeURIComponent(finding.legalProvision.legalDocumentId)}`}>Хуулийн эх PDF татах</a>
                    {finding.legalProvision.sourceUrl && <a className="comparison-source-link" href={finding.legalProvision.sourceUrl} target="_blank" rel="noreferrer">Хуулийн эх сурвалж URL</a>}
                    <p className="comparison-explanation">{finding.explanation}</p>
                    <h5>Баримтын нотолгоо · хуудас {finding.documentPassage.pageNumber}</h5>
                    <blockquote>{finding.documentPassage.exactText}</blockquote>
                    <a className="comparison-source-link" href={`/api/document-analysis/file?documentId=${encodeURIComponent(finding.documentPassage.uploadedDocumentId)}`}>Шинжилсэн PDF татах</a>
                    <h5>Нэмэлт нотолгоо шаардлагатай</h5>
                    <ul>{finding.missingEvidence.map((item, index) => <li key={`${finding.id}-missing-${index}`}>{item}</li>)}</ul>
                  </article>
                ))}
                {report.findings.length === 0 && <p className="comparison-empty">{report.status === "unverified" ? "Хуулийн хувилбар эсвэл үйл явдлын огноо баталгаажаагүй тул харьцуулалт хийгээгүй." : "Автоматаар харьцуулах хангалттай нотолгоо олдоогүй. Энэ нь зөрчил байхгүй гэсэн дүгнэлт биш."}</p>}
                <div className="comparison-follow-up">
                  <div><h5>Баталгаажуулах алхам</h5><ul>{report.verificationSteps.map((step, index) => <li key={`${report.id}-step-${index}`}>{step}</li>)}</ul></div>
                  <div><h5>Хязгаарлалт</h5><ul>{report.limitations.map((limitation, index) => <li key={`${report.id}-limit-${index}`}>{limitation}</li>)}</ul></div>
                </div>
              </section>
            ))}
            <a className="button button-secondary document-original-link" href={`/api/document-analysis/file?documentId=${encodeURIComponent(document.id)}`}>
              <FileText size={14} />Эх PDF татах
            </a>
          </article>
        ))}
      </section>
    </div>
  );
}
