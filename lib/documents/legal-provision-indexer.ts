import { randomUUID } from "node:crypto";
import type { ExtractedPdfPage, LegalProvision } from "@/types";

interface SourceLine {
  pageNumber: number;
  text: string;
}

interface ArticleBlock {
  number: string;
  heading: string;
  chapterTitle?: string;
  lines: SourceLine[];
}

const CHAPTER_HEADING = /^\s*((?:[А-ЯӨҮЁ\d]+|[IVXLCDM]+)\s+БҮЛЭГ)\s*\.?\s*(.*)$/iu;
const ARTICLE_HEADING = /^\s*(\d+(?:\.\d+)*)\s*(?:дугаар|дүгээр)\s*зүйл\.?\s*(.*)$/iu;
const NUMBERED_SECTION = /^\s*(\d+(?:\.\d+)+)\.\s*(.*)$/u;
const LABELED_CLAUSE = /^\s*(?:\(([А-ЯӨҮЁа-яөүё]|\d+)\)|([А-ЯӨҮЁа-яөүё]|\d+)[.)])\s*(.*)$/u;

function makeProvision(
  legalDocumentId: string,
  provision: Omit<LegalProvision, "id" | "legalDocumentId">,
): LegalProvision {
  return {
    id: randomUUID(),
    legalDocumentId,
    ...provision,
  };
}

function sourceText(lines: SourceLine[]): string {
  return lines.map((line) => line.text).join("\n").trim();
}

function pageNumbers(lines: SourceLine[]): number[] {
  return [...new Set(lines.map((line) => line.pageNumber))];
}

function indexArticleClauses(
  legalDocumentId: string,
  article: ArticleBlock,
  chapterTitle: string | undefined,
): LegalProvision[] {
  const provisions: LegalProvision[] = [];
  let currentLines: SourceLine[] = [];
  let currentType: "section" | "clause" | undefined;
  let sectionNumber: string | undefined;
  let clauseNumber: string | undefined;

  const flush = (): void => {
    if (currentType && currentLines.length > 0) {
      provisions.push(makeProvision(legalDocumentId, {
        provisionType: currentType,
        articleNumber: article.number,
        chapterTitle,
        ...(sectionNumber ? { sectionNumber } : {}),
        ...(clauseNumber ? { clauseNumber } : {}),
        pageNumbers: pageNumbers(currentLines),
        sourceText: sourceText(currentLines),
      }));
    }
    currentLines = [];
    currentType = undefined;
    sectionNumber = undefined;
    clauseNumber = undefined;
  };

  for (const line of article.lines.slice(1)) {
    const numbered = line.text.match(NUMBERED_SECTION);
    if (numbered && (numbered[1] === article.number || numbered[1].startsWith(`${article.number}.`))) {
      flush();
      const levels = numbered[1].split(".");
      currentType = levels.length === 2 ? "section" : "clause";
      sectionNumber = levels.length >= 2 ? levels.slice(0, 2).join(".") : undefined;
      clauseNumber = currentType === "clause" ? numbered[1] : undefined;
      currentLines = [line];
      continue;
    }

    const labeled = line.text.match(LABELED_CLAUSE);
    if (labeled && currentType) {
      const parentSection = sectionNumber;
      flush();
      currentType = "clause";
      sectionNumber = parentSection;
      clauseNumber = labeled[1] ?? labeled[2];
      currentLines = [line];
      continue;
    }

    if (currentType) currentLines.push(line);
  }
  flush();
  return provisions;
}

export function indexLegalProvisions(legalDocumentId: string, pages: ExtractedPdfPage[]): LegalProvision[] {
  const provisions: LegalProvision[] = [];
  const articles: ArticleBlock[] = [];
  const unclassifiedByPage = new Map<number, SourceLine[]>();
  let chapterTitle: string | undefined;
  let currentArticle: ArticleBlock | undefined;

  const flushArticle = (): void => {
    if (!currentArticle) return;
    articles.push(currentArticle);
    currentArticle = undefined;
  };

  for (const page of pages) {
    for (const text of page.text.split(/\r?\n/u)) {
      if (!text.trim()) continue;
      const line = { pageNumber: page.pageNumber, text };
      const chapter = text.match(CHAPTER_HEADING);
      if (chapter) {
        flushArticle();
        chapterTitle = text.trim();
        provisions.push(makeProvision(legalDocumentId, {
          provisionType: "chapter",
          chapterTitle,
          heading: chapter[2]?.trim() || undefined,
          pageNumbers: [page.pageNumber],
          sourceText: text,
        }));
        continue;
      }

      const article = text.match(ARTICLE_HEADING);
      if (article) {
        flushArticle();
        currentArticle = {
          number: article[1],
          heading: article[2]?.trim() ?? "",
          chapterTitle,
          lines: [line],
        };
        continue;
      }

      if (currentArticle) {
        currentArticle.lines.push(line);
      } else {
        const pageLines = unclassifiedByPage.get(page.pageNumber) ?? [];
        pageLines.push(line);
        unclassifiedByPage.set(page.pageNumber, pageLines);
      }
    }
  }
  flushArticle();

  for (const article of articles) {
    provisions.push(makeProvision(legalDocumentId, {
      provisionType: "article",
      chapterTitle: article.chapterTitle,
      articleNumber: article.number,
      heading: article.heading || undefined,
      pageNumbers: pageNumbers(article.lines),
      sourceText: sourceText(article.lines),
    }));
    provisions.push(...indexArticleClauses(legalDocumentId, article, article.chapterTitle));
  }

  for (const [pageNumber, lines] of unclassifiedByPage) {
    provisions.push(makeProvision(legalDocumentId, {
      provisionType: "unclassified",
      pageNumbers: [pageNumber],
      sourceText: sourceText(lines),
    }));
  }

  return provisions;
}
