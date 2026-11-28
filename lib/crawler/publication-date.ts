export function datePartsToIso(year: number, month: number, day: number): string | undefined {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return undefined;
  }
  return date.toISOString();
}

export function parseExplicitDate(value: string): string | undefined {
  const trimmed = value.trim();
  const isoDate = trimmed.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[T\s].*)?$/);
  if (isoDate) {
    const date = datePartsToIso(Number(isoDate[1]), Number(isoDate[2]), Number(isoDate[3]));
    if (!date) return undefined;
    if (trimmed.includes("T") || trimmed.includes(" ")) {
      const timestamp = new Date(trimmed);
      return Number.isNaN(timestamp.getTime()) ? undefined : timestamp.toISOString();
    }
    return date;
  }

  const localDate = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  return localDate
    ? datePartsToIso(Number(localDate[3]), Number(localDate[2]), Number(localDate[1]))
    : undefined;
}

export function parseExplicitPublishedDate(text: string): string | undefined {
  const labeledDate = text.match(
    /(?:нийтэлсэн(?:\s+огноо)?|хэвлэгдсэн(?:\s+огноо)?|огноо|published(?:\s+date)?|publication\s+date)\s*[:：]?\s*(\d{4}[./-]\d{1,2}[./-]\d{1,2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?|\d{1,2}[./-]\d{1,2}[./-]\d{4})/i,
  )?.[1];
  return labeledDate ? parseExplicitDate(labeledDate) : undefined;
}
