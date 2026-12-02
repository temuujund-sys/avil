import type { ExtractedPdfPage } from "@/types";

export const MIN_NATIVE_PAGE_TEXT_CHARACTERS = 80;

export type PdfPageTextSource = "extracted" | "ocr";

export function getAvailablePageTexts(
  page: ExtractedPdfPage,
): Array<{ source: PdfPageTextSource; text: string }> {
  const sources: Array<{ source: PdfPageTextSource; text: string }> = [
    { source: "extracted", text: page.text },
  ];
  if (page.ocrText !== undefined) sources.push({ source: "ocr", text: page.ocrText });
  return sources.filter((item) => item.text.trim().length > 0);
}

export function hasExactPageText(
  page: ExtractedPdfPage,
  exactText: string,
  source?: PdfPageTextSource,
): boolean {
  return getAvailablePageTexts(page).some((item) =>
    (!source || item.source === source) && item.text.includes(exactText),
  );
}

export function containsOnlyRepeatedShortPageText(pages: ExtractedPdfPage[]): boolean {
  const pageTexts = pages
    .map((page) => page.text.replace(/\s+/gu, " ").trim().toLocaleLowerCase())
    .filter(Boolean);
  if (pageTexts.length < 3) return false;

  const frequencies = new Map<string, number>();
  for (const text of pageTexts) {
    frequencies.set(text, (frequencies.get(text) ?? 0) + 1);
  }
  const repeatedEntry = [...frequencies.entries()]
    .sort((left, right) => right[1] - left[1])[0];
  if (!repeatedEntry) return false;
  const [repeatedText, repeatedCount] = repeatedEntry;
  const totalCharacters = pageTexts.reduce((total, text) => total + text.length, 0);

  return repeatedText.length <= 120 &&
    repeatedCount >= Math.ceil(pageTexts.length * 0.75) &&
    (repeatedText.length * repeatedCount) / totalCharacters >= 0.8;
}

export function shouldOcrPdfPage(page: ExtractedPdfPage, pages: ExtractedPdfPage[]): boolean {
  if (page.ocrText?.trim()) return false;
  return page.text.trim().length < MIN_NATIVE_PAGE_TEXT_CHARACTERS ||
    containsOnlyRepeatedShortPageText(pages);
}

export function getPageTextForAnalysis(page: ExtractedPdfPage): string {
  const nativeText = page.text.trim();
  if (nativeText.length >= MIN_NATIVE_PAGE_TEXT_CHARACTERS) return nativeText;
  const ocrText = page.ocrText?.trim();
  if (ocrText) return ocrText;
  if (page.ocrStatus === "pending" || page.ocrStatus === "processing" || page.ocrStatus === "failed") {
    return "";
  }
  return nativeText;
}
