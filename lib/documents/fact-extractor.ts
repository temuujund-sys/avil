import { randomUUID } from "node:crypto";
import type { DocumentFact, DocumentFactType, ExtractedPdfPage } from "@/types";
import { parseExplicitDate } from "@/lib/crawler/publication-date";

const PARTY_LINE = /^(?:захиалагч(?:\s+байгууллага)?|гүйцэтгэгч(?:\s+байгууллага)?|нийлүүлэгч|худалдан\s+авагч)\s*[:：–-]\s*(.+)$/iu;
const CONTRACT_NUMBER = /гэрээний\s*(?:дугаар|№|no\.?)\s*[:№#]?\s*([A-ZА-ЯӨҮЁ0-9][A-ZА-ЯӨҮЁ0-9/_.-]{1,39})/iu;
const REGISTRATION_NUMBER = /^(?:(?:улсын\s+)?бүртгэлийн|регистрийн|регистр|registration)(?:\s*(?:дугаар|№|no\.?))?\s*[:：#-]\s*(.+)$/iu;
const DATE_TOKEN = /\b(?:\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})\b/gu;
const AMOUNT_TOKEN = /(?:[0-9][0-9\s,]*(?:\.\d{1,2})?\s*(?:₮|төгрөг|MNT|USD|EUR|\$|€))/giu;

function dateFactType(line: string): DocumentFactType {
  if (/(?:дуусах|дуусгавар|хүчинтэй\s+хугацаа|expiry|expiration)/iu.test(line)) return "expiry_date";
  if (/(?:хүчин\s+төгөлдөр|мөрдөж\s+эхлэх|effective)/iu.test(line)) return "effective_date";
  if (/(?:байгуулсан|гарын\s+үсэг|signing|signed)/iu.test(line)) return "signing_date";
  return "relevant_date";
}

export function extractDocumentFacts(pages: ExtractedPdfPage[]): DocumentFact[] {
  const facts: DocumentFact[] = [];
  const seen = new Set<string>();

  const addFact = (
    type: DocumentFactType,
    value: string,
    pageNumber: number,
    exactText: string,
  ): void => {
    const normalizedValue = value.trim();
    const key = `${type}\0${pageNumber}\0${normalizedValue}\0${exactText}`;
    if (!normalizedValue || seen.has(key)) return;
    seen.add(key);
    facts.push({
      id: randomUUID(),
      type,
      value: normalizedValue,
      pageNumber,
      exactText,
      confidence: "low",
    });
  };

  for (const page of pages) {
    for (const rawLine of page.text.split(/\r?\n/u)) {
      const line = rawLine.trim();
      if (!line) continue;

      const party = line.match(PARTY_LINE);
      if (party) addFact("party", party[1], page.pageNumber, rawLine);

      const contractNumber = line.match(CONTRACT_NUMBER);
      if (contractNumber) addFact("contract_number", contractNumber[1], page.pageNumber, rawLine);

      const registrationNumber = line.match(REGISTRATION_NUMBER);
      if (registrationNumber) addFact("registration_number", registrationNumber[1], page.pageNumber, rawLine);

      const dateMatches = [...line.matchAll(DATE_TOKEN)];
      for (const match of dateMatches) {
        const date = match[0];
        if (parseExplicitDate(date)) addFact(dateFactType(line), date, page.pageNumber, rawLine);
      }

      for (const match of line.matchAll(AMOUNT_TOKEN)) {
        addFact("amount", match[0], page.pageNumber, rawLine);
      }

      if (/(?:үүрэг|заавал|хүлээнэ|гүйцэтгэх|гүйцэтгэнэ)/iu.test(line)) {
        addFact("obligation", line, page.pageNumber, rawLine);
      }
      if (/(?:төлбөр|төлөх|урьдчилгаа|санхүүжилт)/iu.test(line)) {
        addFact("payment_condition", line, page.pageNumber, rawLine);
      }
      if (/(?:хүргэх|нийлүүлэх|хүлээлгэн\s+өгөх|дуусгах\s+хугацаа)/iu.test(line)) {
        addFact("delivery_schedule", line, page.pageNumber, rawLine);
      }
      if (/(?:гэрээний\s+(?:хүчинтэй\s+)?хугацаа|гэрээ\s+.*(?:жил|сар|хоног)|хугацаа\s*[:：])/iu.test(line)) {
        addFact("contract_duration", line, page.pageNumber, rawLine);
      }
      if (/(?:алданги|торгууль|торгох|пенальти)/iu.test(line)) {
        addFact("penalty", line, page.pageNumber, rawLine);
      }
      if (/(?:хариуцлага|хариуцна|нөхөн\s+төлбөр|хохирол\s+барагдуулах)/iu.test(line)) {
        addFact("liability", line, page.pageNumber, rawLine);
      }
      if (/(?:цуцлах|цуцлагдах|дуусгавар\s+болгох|гэрээ\s+дуусгавар)/iu.test(line)) {
        addFact("termination", line, page.pageNumber, rawLine);
      }
      if (/(?:сунгах|сунгана|сунгалт|хугацааг\s+сунгасан)/iu.test(line)) {
        addFact("extension", line, page.pageNumber, rawLine);
      }
      if (/(?:зөвшөөрөл|батлах|баталгаажуулах|эрх\s+бүхий\s+байгууллагын\s+шийдвэр)/iu.test(line)) {
        addFact("approval", line, page.pageNumber, rawLine);
      }
      if (/(?:нотлох\s+баримт|баримт\s+бичиг|гэрчилгээ|хавсралт|хүлээлцсэн\s+акт|нэхэмжлэх)/iu.test(line)) {
        addFact("supporting_document", line, page.pageNumber, rawLine);
      }
      if (/(?:нэмэлт\s+өөрчлөлт|хавсралт|өөрчлөлт\s+оруулах)/iu.test(line)) {
        addFact("amendment", line, page.pageNumber, rawLine);
      }
    }
  }

  return facts;
}
