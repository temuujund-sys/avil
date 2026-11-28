import { lookup as dnsLookup } from "node:dns/promises";
import { isIP, type LookupFunction } from "node:net";
import { load } from "cheerio";
import { Agent } from "undici";
import { analyzePdf, analyzeSpreadsheet, documentAnalyzerLimits } from "@/lib/crawler/document-analyzer";
import { parseExplicitDate, parseExplicitPublishedDate } from "@/lib/crawler/publication-date";
import type { CrawlCoverage, OrganizationAvailability, ScannedLinkCheck as LinkCheckRecord } from "@/types";

const USER_AGENT = "TransparencyGapAI/0.1 (public-transparency research)";
const REQUEST_TIMEOUT_MS = 9_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_LENGTH = 100_000;
const MAX_REDIRECTS = 5;
const MAX_CRAWL_DEPTH = 2;
const MAX_PAGES = 12;
const MAX_SCAN_DURATION_MS = 60_000;
const MAX_LINK_CHECKS = 8;
const MAX_PDF_CHECKS = 3;
const MAX_LINKS_PER_PAGE = 500;
const MAX_PDF_BYTES = 5 * 1024 * 1024;
const MAX_SPREADSHEET_BYTES = 5 * 1024 * 1024;
const MIN_PAGES_FOR_NOT_FOUND = 2;
const TRANSPARENCY_TERMS = [
  "ил тод",
  "төсв",
  "санхүү",
  "тайлан",
  "аудит",
  "худалдан авах ажиллагаа",
  "тендер",
  "шилэн данс",
  "орлого",
  "зарлага",
];

export interface ScannedLink {
  url: string;
  text: string;
  label: string;
  isDocument: boolean;
  documentType?: string;
}

export type ScannedLinkCheck = LinkCheckRecord;

export interface ScannedPage {
  url: string;
  fetchedAt: string;
  httpStatus: number;
  title: string;
  description: string;
  headings: string[];
  paragraphs: string[];
  textContent: string;
  links: ScannedLink[];
  publishedAt?: string;
}

export interface WebsiteScan {
  pages: ScannedPage[];
  linkChecks: ScannedLinkCheck[];
  linkChecksTruncated: boolean;
  coverage: CrawlCoverage;
  attemptedUrls: string[];
  successfulUrls: string[];
  errors: string[];
  warnings: string[];
  scopeComplete: boolean;
}

export interface ScannerDependencies {
  fetch?: typeof fetch;
  lookup?: (hostname: string) => Promise<string[]>;
}

interface FetchResult {
  response: Response;
  finalUrl: URL;
  redirects: string[];
  close: () => Promise<void>;
}

interface SafeTarget {
  url: URL;
  addresses: string[];
}

interface PageCandidate {
  url: URL;
  depth: number;
  priority: number;
  order: number;
  sourceUrl?: string;
  link?: ScannedLink;
}

interface DocumentCandidate {
  sourceUrl: string;
  link: ScannedLink;
  priority: number;
  order: number;
}

type FetchWithDispatcher = (
  input: RequestInfo | URL,
  init?: RequestInit & { dispatcher?: Agent },
) => Promise<Response>;

const fetchWithDispatcher = fetch as FetchWithDispatcher;

class ResourceFetchError extends Error {
  constructor(
    message: string,
    readonly finalUrl: string,
    readonly redirects: string[],
    readonly httpStatus?: number,
    readonly redirectLoop = false,
    readonly blockedByRobots = false,
  ) {
    super(message);
  }
}

function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "Тодорхойгүй сүлжээний алдаа.";
  if (error.cause instanceof Error) return `${error.message}: ${error.cause.message}`;
  return error.message;
}

function isPublicIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return false;
  const [a, b, c] = octets;
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113) ||
    (a === 192 && b === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 255 && b === 255)
  );
}

function isPublicIpv6(address: string): boolean {
  const normalized = address.toLowerCase().split("%")[0];
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice(7);
    if (isIP(mapped) === 4) return isPublicIpv4(mapped);
    const hex = mapped.split(":").slice(-2).map((part) => parseInt(part || "0", 16));
    if (hex.length !== 2 || hex.some((part) => Number.isNaN(part))) return false;
    return isPublicIpv4(`${hex[0] >> 8}.${hex[0] & 255}.${hex[1] >> 8}.${hex[1] & 255}`);
  }
  const firstGroup = parseInt(normalized.split(":")[0] || "0", 16);
  const secondGroup = parseInt(normalized.split(":")[1] || "0", 16);
  const special2001 = firstGroup === 0x2001 && (
    secondGroup <= 0x01ff ||
    secondGroup === 0x0db8 ||
    (secondGroup >= 0x0010 && secondGroup <= 0x002f)
  );
  return (firstGroup & 0xe000) === 0x2000 && firstGroup !== 0x2002 && !special2001;
}

function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPublicIpv4(address);
  if (version === 6) return isPublicIpv6(address);
  return false;
}

async function systemLookup(hostname: string): Promise<string[]> {
  const records = await dnsLookup(hostname, { all: true, verbatim: true });
  return records.map((record) => record.address);
}

async function resolvePublicUrl(input: string | URL, lookup: ScannerDependencies["lookup"] = systemLookup): Promise<SafeTarget> {
  let url: URL;
  try {
    url = input instanceof URL ? new URL(input.href) : new URL(input);
  } catch {
    throw new Error("Эх сурвалжийн URL буруу байна.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Зөвхөн HTTP эсвэл HTTPS эх сурвалж зөвшөөрнө.");
  if (url.username || url.password) throw new Error("URL-д нэвтрэх мэдээлэл агуулахыг зөвшөөрөхгүй.");
  if ((url.protocol === "http:" && url.port && url.port !== "80") || (url.protocol === "https:" && url.port && url.port !== "443")) {
    throw new Error("Зөвхөн HTTP/HTTPS стандарт порт зөвшөөрнө.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".test")
  ) {
    throw new Error("Дотоод сүлжээний эх сурвалжийг хориглосон.");
  }
  const addresses = isIP(hostname) ? [hostname] : await lookup(hostname).catch(() => []);
  if (addresses.length === 0 || addresses.some((address) => !isPublicAddress(address))) {
    throw new Error("Эх сурвалжийн хаяг нийтийн IP рүү заахгүй байна.");
  }
  url.hash = "";
  return { url, addresses };
}

async function validatePublicUrl(input: string | URL, lookup: ScannerDependencies["lookup"] = systemLookup): Promise<URL> {
  return (await resolvePublicUrl(input, lookup)).url;
}

function pinnedLookup(addresses: string[]): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all) {
      callback(null, addresses.map((address) => ({ address, family: isIP(address) })));
      return;
    }
    callback(null, addresses[0], isIP(addresses[0]));
  };
}

async function fetchWithSafeRedirects(
  input: URL,
  fetchImpl: typeof fetch,
  lookup: ScannerDependencies["lookup"],
  checkRedirect?: (url: URL) => Promise<boolean>,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<FetchResult> {
  const redirects: string[] = [];
  let current: SafeTarget;
  try {
    current = await resolvePublicUrl(input, lookup);
  } catch (error) {
    throw new ResourceFetchError(describeError(error), input.href, redirects);
  }
  const signal = AbortSignal.timeout(Math.max(1, Math.min(REQUEST_TIMEOUT_MS, timeoutMs)));
  const visited = new Set([current.url.href]);
  let lastHttpStatus: number | undefined;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const dispatcher = fetchImpl === fetch
      ? new Agent({ connect: { lookup: pinnedLookup(current.addresses) }, connections: 1, pipelining: 0 })
      : undefined;
    let response: Response;
    try {
      const requestInit: RequestInit = {
        method: "GET",
        redirect: "manual",
        cache: "no-store",
        signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,text/plain,*/*;q=0.5",
        },
      };
      response = dispatcher
        ? await fetchWithDispatcher(current.url, { ...requestInit, dispatcher })
        : await fetchImpl(current.url, requestInit);
    } catch (error) {
      await dispatcher?.destroy();
      throw new ResourceFetchError(
        describeError(error),
        current.url.href,
        redirects,
        lastHttpStatus,
      );
    }
    lastHttpStatus = response.status;
    if (![301, 302, 303, 307, 308].includes(response.status)) {
      return { response, finalUrl: current.url, redirects, close: async () => { await dispatcher?.close(); } };
    }
    const location = response.headers.get("location");
    if (!location) return { response, finalUrl: current.url, redirects, close: async () => { await dispatcher?.close(); } };
    await response.body?.cancel();
    await dispatcher?.close();
    if (redirectCount === MAX_REDIRECTS) {
      throw new ResourceFetchError("Эх сурвалжийн шилжүүлгийн хязгаарыг давлаа.", current.url.href, redirects, response.status);
    }
    let next: SafeTarget;
    try {
      next = await resolvePublicUrl(new URL(location, current.url), lookup);
    } catch (error) {
      throw new ResourceFetchError(describeError(error), current.url.href, redirects, response.status);
    }
    if (visited.has(next.url.href)) {
      throw new ResourceFetchError(
        `Шилжүүлгийн давталт илэрлээ: ${next.url.href}`,
        current.url.href,
        [...redirects, next.url.href],
        response.status,
        true,
      );
    }
    redirects.push(next.url.href);
    visited.add(next.url.href);
    if (checkRedirect && !(await checkRedirect(next.url))) {
      throw new ResourceFetchError(
        `robots.txt-ийн хязгаарлалтаар шилжүүлсэн URL-г шалгаагүй: ${next.url.href}`,
        next.url.href,
        redirects,
        response.status,
        false,
        true,
      );
    }
    current = next;
  }
  throw new ResourceFetchError("Эх сурвалжийн шилжүүлгийг гүйцээж чадсангүй.", current.url.href, redirects);
}

async function readLimitedBody(response: Response): Promise<string> {
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > MAX_RESPONSE_BYTES) throw new Error("Хуудасны хэмжээ зөвшөөрөгдсөн хязгаараас их байна.");
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error("Хуудасны хэмжээ зөвшөөрөгдсөн хязгаараас их байна.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function readLimitedBytes(response: Response, maxBytes: number): Promise<Uint8Array> {
  const contentLength = Number(response.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) throw new Error("Баримтын хэмжээ зөвшөөрөгдсөн хязгаараас их байна.");
  if (!response.body) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Баримтын хэмжээ зөвшөөрөгдсөн хязгаараас их байна.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function normalizeText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function parsePublishedDate($: ReturnType<typeof load>, text: string): string | undefined {
  const candidates = [
    $('meta[property="article:published_time"]').attr("content"),
    $('meta[name="datePublished"]').attr("content"),
    $('meta[itemprop="datePublished"]').attr("content"),
    $('time[itemprop="datePublished"][datetime]').first().attr("datetime"),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    const parsed = parseExplicitDate(candidate);
    if (parsed) return parsed;
  }
  return parseExplicitPublishedDate(text);
}

function parseHtml(url: string, html: string, httpStatus: number, fetchedAt: string): ScannedPage {
  const $ = load(html);
  $("script,style,noscript,svg,iframe,canvas,template").remove();
  const title = normalizeText($("title").first().text());
  const description = normalizeText($('meta[name="description"]').attr("content") ?? "");
  const headings = $("h1,h2,h3,h4,h5,h6").map((_, element) => normalizeText($(element).text())).get().filter(Boolean).slice(0, 100);
  const paragraphs = $("p").map((_, element) => normalizeText($(element).text())).get().filter(Boolean).slice(0, 300);
  const textContent = normalizeText($("body").text()).slice(0, MAX_TEXT_LENGTH);
  const links = $("a[href]").map((_, element): ScannedLink | null => {
    const raw = $(element).attr("href");
    const rel = ($(element).attr("rel") ?? "").toLowerCase().split(/\s+/);
    if (!raw || rel.includes("nofollow")) return null;
    try {
      const linkUrl = new URL(raw, url);
      if (linkUrl.protocol !== "http:" && linkUrl.protocol !== "https:") return null;
      linkUrl.hash = "";
      const target = linkUrl.href;
      const label = normalizeText($(element).text()) || normalizeText($(element).find("img[alt]").attr("alt") ?? "");
      const declaredType = supportedDocumentType($(element).attr("type"));
      const extension = documentExtension(linkUrl);
      const formatLabel = `${label} ${target}`;
      const formatHint = /(?:^|[\s._/-])(pdf|xlsx?|csv)(?=$|[\s._/?#-])/iu.test(formatLabel);
      const isDocument = Boolean(extension || declaredType || $(element).is("[download]") || formatHint);
      return {
        url: target,
        text: label || linkUrl.pathname.split("/").pop() || target,
        label,
        isDocument,
        documentType: isDocument ? documentType(linkUrl, undefined, declaredType) : undefined,
      } satisfies ScannedLink;
    } catch {
      return null;
    }
  }).get().filter((link): link is ScannedLink => link !== null)
    .sort((a, b) => linkPriority(b) - linkPriority(a))
    .slice(0, MAX_LINKS_PER_PAGE);

  return {
    url,
    fetchedAt,
    httpStatus,
    title,
    description,
    headings,
    paragraphs,
    textContent,
    links,
    publishedAt: parsePublishedDate($, textContent),
  };
}

function robotsAllows(robotsText: string, url: URL): boolean {
  const lines = robotsText.split(/\r?\n/);
  const rules: Array<{ allow: boolean; path: string }> = [];
  let applies = false;
  let groupHasRules = false;
  for (const rawLine of lines) {
    const line = rawLine.split("#", 1)[0].trim();
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    const key = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (key === "user-agent") {
      if (groupHasRules) {
        applies = false;
        groupHasRules = false;
      }
      if (value === "*" || USER_AGENT.toLowerCase().includes(value.toLowerCase())) applies = true;
      continue;
    }
    if (key === "allow" || key === "disallow") {
      groupHasRules = true;
      if (applies && value) rules.push({ allow: key === "allow", path: value });
    }
  }
  const path = `${url.pathname}${url.search}`;
  const matchingRules = rules.filter((rule) => {
    const anchored = rule.path.endsWith("$");
    const pattern = anchored ? rule.path.slice(0, -1) : rule.path;
    const expression = pattern.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${expression}${anchored ? "$" : ""}`).test(path);
  }).sort((a, b) => b.path.replace(/[*$]/g, "").length - a.path.replace(/[*$]/g, "").length);
  return matchingRules.length === 0 || matchingRules[0].allow;
}

interface RobotsPolicy {
  text?: string;
  warning?: string;
}

async function canCrawl(
  url: URL,
  fetchImpl: typeof fetch,
  lookup: ScannerDependencies["lookup"],
  timeoutMs: number,
  policyCache: Map<string, Promise<RobotsPolicy>>,
): Promise<{ allowed: boolean; disallowed: boolean; warning?: string }> {
  let policyRequest = policyCache.get(url.origin);
  if (!policyRequest) {
    policyRequest = (async (): Promise<RobotsPolicy> => {
      try {
        const fetched = await fetchWithSafeRedirects(new URL("/robots.txt", url.origin), fetchImpl, lookup, undefined, timeoutMs);
        try {
          const { response } = fetched;
          if (response.status === 404 || response.status === 410) {
            await response.body?.cancel();
            return { text: "" };
          }
          if (!response.ok) {
            await response.body?.cancel();
            return { warning: `robots.txt HTTP ${response.status}: тухайн эх сурвалжийг алгасав.` };
          }
          return { text: await readLimitedBody(response) };
        } finally {
          await fetched.close();
        }
      } catch (error) {
        return { warning: `robots.txt хүсэлт амжилтгүй: ${describeError(error)}; сайт руу хүсэлт явуулаагүй.` };
      }
    })();
    policyCache.set(url.origin, policyRequest);
  }
  const policy = await policyRequest;
  if (policy.text === undefined) return { allowed: false, disallowed: false, warning: policy.warning };
  if (!robotsAllows(policy.text, url)) {
    return { allowed: false, disallowed: true, warning: "robots.txt-ийн хязгаарлалтаар URL-г шалгаагүй." };
  }
  return { allowed: true, disallowed: false };
}

export async function checkWebsiteAvailability(
  organizationId: string,
  sourceUrl: string,
  dependencies: ScannerDependencies = {},
  now = new Date(),
): Promise<OrganizationAvailability> {
  const checkedAt = now.toISOString();
  const fetchImpl = dependencies.fetch ?? fetch;
  const lookup = dependencies.lookup;
  let url: URL;
  try {
    url = await validatePublicUrl(sourceUrl, lookup);
  } catch (error) {
    return {
      organizationId,
      status: "unverified",
      requestedUrl: sourceUrl,
      checkedAt,
      error: describeError(error),
    };
  }

  const robots = await canCrawl(url, fetchImpl, lookup, REQUEST_TIMEOUT_MS, new Map());
  if (!robots.allowed) {
    return {
      organizationId,
      status: robots.disallowed ? "restricted" : "unverified",
      requestedUrl: sourceUrl,
      checkedAt,
      error: robots.warning ?? "robots.txt-ийн хязгаарлалтаар URL-г шалгаагүй.",
    };
  }

  try {
    const fetched = await fetchWithSafeRedirects(
      url,
      fetchImpl,
      lookup,
      async (redirectedUrl) => (await canCrawl(redirectedUrl, fetchImpl, lookup, REQUEST_TIMEOUT_MS, new Map())).allowed,
    );
    try {
      const { response, finalUrl } = fetched;
      await response.body?.cancel();
      if (response.status === 401 || response.status === 403 || response.status === 429) {
        return {
          organizationId,
          status: "restricted",
          requestedUrl: sourceUrl,
          checkedAt,
          httpStatus: response.status,
          finalUrl: finalUrl.href,
          error: `HTTP ${response.status}: хандалт хязгаарлагдсан эсвэл зөвшөөрөл шаардаж байна.`,
        };
      }
      if (!response.ok) {
        return {
          organizationId,
          status: "unavailable",
          requestedUrl: sourceUrl,
          checkedAt,
          httpStatus: response.status,
          finalUrl: finalUrl.href,
          error: `HTTP ${response.status}: эх сурвалж боломжгүй байна.`,
        };
      }
      return {
        organizationId,
        status: "available",
        requestedUrl: sourceUrl,
        checkedAt,
        httpStatus: response.status,
        finalUrl: finalUrl.href,
      };
    } finally {
      await fetched.close();
    }
  } catch (error) {
    const details = error instanceof ResourceFetchError ? error : undefined;
    return {
      organizationId,
      status: details?.blockedByRobots ? "restricted" : "unavailable",
      requestedUrl: sourceUrl,
      checkedAt,
      httpStatus: details?.httpStatus,
      finalUrl: details?.finalUrl,
      error: describeError(error),
    };
  }
}

function normalizeCrawlUrl(value: string | URL, base?: string): URL | undefined {
  try {
    const url = value instanceof URL ? new URL(value.href) : new URL(value, base);
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password
    ) return undefined;
    url.hash = "";
    return url;
  } catch {
    return undefined;
  }
}

function crawlKey(url: URL): string {
  const key = new URL(url.href);
  for (const parameter of Array.from(key.searchParams.keys())) {
    if (/^(utm_.+|fbclid|gclid)$/i.test(parameter)) key.searchParams.delete(parameter);
  }
  key.searchParams.sort();
  return key.href;
}

function transparencyPriority(value: string): number {
  const normalized = value.toLocaleLowerCase("mn").replace(/%[0-9a-f]{2}/gi, " ");
  return TRANSPARENCY_TERMS.reduce((score, term) => score + (normalized.includes(term) ? 1 : 0), 0);
}

function linkPriority(link: ScannedLink): number {
  let decodedUrl = link.url;
  try {
    decodedUrl = decodeURIComponent(link.url);
  } catch {
    decodedUrl = link.url;
  }
  return transparencyPriority(`${link.text} ${decodedUrl}`);
}

type DocumentExtension = "pdf" | "xlsx" | "xls" | "csv";

function documentExtension(url: URL): DocumentExtension | undefined {
  for (const candidate of [url.pathname, ...url.searchParams.values()]) {
    const extension = candidate.match(/(?:^|[^a-z0-9])(pdf|xlsx?|csv)(?=$|[^a-z0-9])/i)?.[1]?.toLowerCase();
    if (extension === "pdf" || extension === "xlsx" || extension === "xls" || extension === "csv") return extension;
  }
  return undefined;
}

function supportedDocumentType(value?: string): string | undefined {
  const contentType = value?.split(";", 1)[0].trim().toLowerCase();
  if (
    contentType === "application/pdf" ||
    contentType === "text/csv" ||
    contentType === "application/csv" ||
    contentType === "application/vnd.ms-excel" ||
    contentType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  ) return contentType;
  return undefined;
}

function spreadsheetExtension(
  extension: DocumentExtension | undefined,
  contentType?: string,
): "xlsx" | "xls" | "csv" | undefined {
  if (extension === "csv" || extension === "xls" || extension === "xlsx") return extension;
  const normalizedType = supportedDocumentType(contentType);
  if (normalizedType === "text/csv" || normalizedType === "application/csv") return "csv";
  if (normalizedType === "application/vnd.ms-excel") return "xls";
  if (normalizedType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "xlsx";
  return undefined;
}

function documentType(url: URL, contentType?: string, declaredType?: string): string {
  const normalizedType = contentType?.split(";", 1)[0].trim().toLowerCase();
  if (normalizedType && normalizedType !== "application/octet-stream") return normalizedType;
  const declared = supportedDocumentType(declaredType);
  if (declared) return declared;
  const extension = documentExtension(url);
  if (extension === "pdf") return "application/pdf";
  if (extension === "csv") return "text/csv";
  if (extension === "xls") return "application/vnd.ms-excel";
  if (extension === "xlsx") return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  return normalizedType ?? declaredType ?? "application/octet-stream";
}

export async function scanWebsite(
  sourceUrl: string,
  dependencies: ScannerDependencies = {},
): Promise<WebsiteScan> {
  const fetchImpl = dependencies.fetch ?? fetch;
  const lookup = dependencies.lookup;
  const attemptedUrls: string[] = [];
  const successfulUrls: string[] = [];
  const pages: ScannedPage[] = [];
  const linkChecks: ScannedLinkCheck[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];
  const failedUrls = new Set<string>();
  const visitedPageKeys = new Set<string>();
  const parsedPageKeys = new Set<string>();
  const discoveredPageDepths = new Map<string, number>();
  const depthLimitedPageKeys = new Set<string>();
  const discoveredDocuments = new Map<string, DocumentCandidate>();
  const scanStartedAt = Date.now();
  const robotsPolicyCache = new Map<string, Promise<RobotsPolicy>>();
  let linkChecksTruncated = false;
  let discoveryOrder = 0;
  let crawlDepth = 0;
  const remainingTime = () => Math.max(0, MAX_SCAN_DURATION_MS - (Date.now() - scanStartedAt));
  const pageQueue: PageCandidate[] = [];

  const scanPage = async (candidate: PageCandidate): Promise<ScannedPage | undefined> => {
    const { url: target } = candidate;
    const targetKey = crawlKey(target);
    if (visitedPageKeys.has(targetKey) || pages.length >= MAX_PAGES) return undefined;
    visitedPageKeys.add(targetKey);
    attemptedUrls.push(target.href);

    const pageLinkCheck: ScannedLinkCheck | undefined = candidate.link && candidate.sourceUrl
      ? {
          sourceUrl: candidate.sourceUrl,
          url: candidate.link.url,
          label: candidate.link.label,
          isDocument: false,
          checkedAt: new Date().toISOString(),
          finalUrl: target.href,
          redirects: [],
        }
      : undefined;
    let pageLinkCheckRecorded = false;
    const recordPageLinkCheck = () => {
      if (pageLinkCheck && !pageLinkCheckRecorded) {
        linkChecks.push(pageLinkCheck);
        pageLinkCheckRecorded = true;
      }
    };

    const timeRemaining = remainingTime();
    if (timeRemaining <= 0) {
      warnings.push("Сканын нийт хугацааны хязгаарт хүрсэн тул үлдсэн URL-уудыг алгасав.");
      return undefined;
    }

    const robots = await canCrawl(target, fetchImpl, lookup, timeRemaining, robotsPolicyCache);
    if (!robots.allowed) {
      const message = robots.warning ?? "robots.txt-ийн хязгаарлалтаар URL-г шалгаагүй.";
      warnings.push(message);
      if (pageLinkCheck) {
        pageLinkCheck.error = message;
        pageLinkCheck.blockedByRobots = robots.disallowed;
        recordPageLinkCheck();
      }
      return undefined;
    }
    if (remainingTime() <= 0) {
      warnings.push("Сканын нийт хугацааны хязгаарт хүрсэн тул үлдсэн URL-уудыг алгасав.");
      return undefined;
    }

    try {
      const fetched = await fetchWithSafeRedirects(
        target,
        fetchImpl,
        lookup,
        async (redirectedUrl) => (await canCrawl(redirectedUrl, fetchImpl, lookup, remainingTime(), robotsPolicyCache)).allowed,
        remainingTime(),
      );
      try {
        const { response, finalUrl } = fetched;
        const contentType = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
        if (pageLinkCheck && contentType) pageLinkCheck.contentType = contentType;
        if (pageLinkCheck) {
          pageLinkCheck.httpStatus = response.status;
          pageLinkCheck.finalUrl = finalUrl.href;
          pageLinkCheck.redirects = fetched.redirects;
        }
        if (!response.ok) {
          await response.body?.cancel();
          const message = `${target.href}: HTTP ${response.status}`;
          errors.push(message);
          failedUrls.add(target.href);
          if (pageLinkCheck) {
            pageLinkCheck.error = `HTTP ${response.status}`;
            recordPageLinkCheck();
          }
          return undefined;
        }

        if (!contentType?.includes("text/html") && !contentType?.includes("application/xhtml+xml")) {
          await response.body?.cancel();
          warnings.push(`${target.href}: HTML биш эх сурвалж тул агуулгыг задлаагүй.`);
          successfulUrls.push(finalUrl.href);
          recordPageLinkCheck();
          return undefined;
        }

        const finalKey = crawlKey(finalUrl);
        if (parsedPageKeys.has(finalKey)) {
          await response.body?.cancel();
          successfulUrls.push(finalUrl.href);
          recordPageLinkCheck();
          return undefined;
        }
        const html = await readLimitedBody(response);
        const page = parseHtml(finalUrl.href, html, response.status, new Date().toISOString());
        pages.push(page);
        parsedPageKeys.add(finalKey);
        successfulUrls.push(finalUrl.href);
        crawlDepth = Math.max(crawlDepth, candidate.depth);
        recordPageLinkCheck();
        return page;
      } finally {
        await fetched.close();
      }
    } catch (error) {
      const message = describeError(error);
      if (error instanceof ResourceFetchError && pageLinkCheck) {
        pageLinkCheck.finalUrl = error.finalUrl;
        pageLinkCheck.redirects = error.redirects;
        pageLinkCheck.httpStatus = error.httpStatus;
        pageLinkCheck.redirectLoop = error.redirectLoop;
        pageLinkCheck.blockedByRobots = error.blockedByRobots;
        pageLinkCheck.error = message;
        recordPageLinkCheck();
      }
      if (error instanceof ResourceFetchError && error.blockedByRobots) warnings.push(message);
      else {
        errors.push(`${target.href}: ${message}`);
        failedUrls.add(target.href);
      }
      return undefined;
    }
  };

  let initial: URL;
  try {
    initial = await validatePublicUrl(sourceUrl, lookup);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Эх сурвалжийн URL буруу байна.";
    errors.push(`${sourceUrl}: ${message}`);
    return {
      pages,
      linkChecks,
      linkChecksTruncated,
      coverage: {
        pagesDiscovered: 0,
        pagesSuccessfullyFetched: 0,
        documentsDiscovered: 0,
        documentsSuccessfullyParsed: 0,
        crawlDepth: 0,
        maxCrawlDepth: MAX_CRAWL_DEPTH,
        failedUrls: [],
        limitations: [message],
        sufficientForNotFound: false,
      },
      attemptedUrls,
      successfulUrls,
      errors,
      warnings,
      scopeComplete: false,
    };
  }

  const initialKey = crawlKey(initial);
  discoveredPageDepths.set(initialKey, 0);
  pageQueue.push({ url: initial, depth: 0, priority: Number.MAX_SAFE_INTEGER, order: discoveryOrder++ });

  const addDiscoveredLinks = (page: ScannedPage, parentDepth: number): void => {
    for (const link of page.links) {
      const target = normalizeCrawlUrl(link.url, page.url);
      if (!target) continue;
      const priority = linkPriority(link);
      if (link.isDocument) {
        const documentKey = crawlKey(target);
        const current = discoveredDocuments.get(documentKey);
        if (!current || priority > current.priority) {
          discoveredDocuments.set(documentKey, {
            sourceUrl: page.url,
            link: { ...link, url: target.href },
            priority,
            order: current?.order ?? discoveryOrder++,
          });
        }
        continue;
      }
      if (target.origin !== initial.origin) continue;

      const key = crawlKey(target);
      const depth = parentDepth + 1;
      const knownDepth = discoveredPageDepths.get(key);
      if (knownDepth === undefined || depth < knownDepth) discoveredPageDepths.set(key, depth);
      const shortestDepth = discoveredPageDepths.get(key) ?? depth;
      if (shortestDepth > MAX_CRAWL_DEPTH) {
        depthLimitedPageKeys.add(key);
        continue;
      }
      depthLimitedPageKeys.delete(key);
      if (visitedPageKeys.has(key)) continue;
      const queued = pageQueue.find((item) => crawlKey(item.url) === key);
      if (queued) {
        queued.priority = Math.max(queued.priority, priority);
        if (depth < queued.depth) {
          queued.depth = depth;
          queued.sourceUrl = page.url;
          queued.link = link;
        }
        continue;
      }
      pageQueue.push({
        url: target,
        depth: shortestDepth,
        priority,
        order: discoveryOrder++,
        sourceUrl: page.url,
        link,
      });
    }
  };

  while (pageQueue.length > 0 && pages.length < MAX_PAGES && remainingTime() > 0) {
    pageQueue.sort((a, b) => a.depth - b.depth || b.priority - a.priority || a.order - b.order);
    const candidate = pageQueue.shift();
    if (!candidate) break;
    const page = await scanPage(candidate);
    if (page) addDiscoveredLinks(page, candidate.depth);
  }

  if (pageQueue.length > 0) {
    warnings.push(remainingTime() <= 0
      ? "Сканын нийт хугацааны хязгаарт багтаагүй дотоод хуудсууд үлдсэн."
      : "Хуудасны тооны хязгаарт багтаагүй дотоод хуудсууд үлдсэн.");
  }
  const depthLimitedPages = depthLimitedPageKeys.size;
  if (depthLimitedPages > 0) {
    warnings.push("Сканын гүний хязгаараас цааш дотоод хуудсууд илэрсэн.");
  }

  const orderedDocuments = Array.from(discoveredDocuments.values()).sort((a, b) =>
    b.priority - a.priority ||
    Number(documentExtension(new URL(b.link.url)) === "pdf" || b.link.documentType === "application/pdf") -
      Number(documentExtension(new URL(a.link.url)) === "pdf" || a.link.documentType === "application/pdf") ||
    a.order - b.order,
  );
  let pdfChecks = 0;
  let documentLinkChecks = 0;
  for (let index = 0; index < orderedDocuments.length; index += 1) {
    const candidate = orderedDocuments[index];
    const extension = documentExtension(new URL(candidate.link.url));
    const isPdf = extension === "pdf" || candidate.link.documentType === "application/pdf";
    if (documentLinkChecks >= MAX_LINK_CHECKS || remainingTime() <= 0) {
      linkChecksTruncated = true;
      break;
    }
    if (isPdf && pdfChecks >= MAX_PDF_CHECKS) {
      linkChecksTruncated = true;
      continue;
    }
    if (isPdf) pdfChecks += 1;

    const linkCheck: ScannedLinkCheck = {
      sourceUrl: candidate.sourceUrl,
      url: candidate.link.url,
      label: candidate.link.label,
      isDocument: true,
      checkedAt: new Date().toISOString(),
      finalUrl: candidate.link.url,
      redirects: [],
    };
    attemptedUrls.push(candidate.link.url);
    documentLinkChecks += 1;

    let target: URL;
    try {
      target = new URL(candidate.link.url);
    } catch (error) {
      linkCheck.error = describeError(error);
      linkChecks.push(linkCheck);
      failedUrls.add(candidate.link.url);
      continue;
    }

    const robots = await canCrawl(target, fetchImpl, lookup, remainingTime(), robotsPolicyCache);
    if (!robots.allowed) {
      linkCheck.error = robots.warning ?? "robots.txt-ийн хязгаарлалтаар URL-г шалгаагүй.";
      linkCheck.blockedByRobots = robots.disallowed;
      linkChecks.push(linkCheck);
      warnings.push(`${candidate.link.url}: холбоосыг robots.txt-ийн дагуу шалгаагүй.`);
      continue;
    }
    if (remainingTime() <= 0) {
      linkCheck.error = "Сканын нийт хугацааны хязгаарт хүрэв.";
      linkChecks.push(linkCheck);
      linkChecksTruncated = true;
      break;
    }

    try {
      const fetched = await fetchWithSafeRedirects(
        target,
        fetchImpl,
        lookup,
        async (redirectedUrl) => (await canCrawl(redirectedUrl, fetchImpl, lookup, remainingTime(), robotsPolicyCache)).allowed,
        remainingTime(),
      );
      try {
        linkCheck.httpStatus = fetched.response.status;
        linkCheck.finalUrl = fetched.finalUrl.href;
        linkCheck.contentType = fetched.response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
        linkCheck.documentType = documentType(fetched.finalUrl, linkCheck.contentType, candidate.link.documentType);
        linkCheck.redirects = fetched.redirects;
        if (!fetched.response.ok) {
          linkCheck.error = `HTTP ${fetched.response.status}`;
          failedUrls.add(candidate.link.url);
          await fetched.response.body?.cancel();
        } else if (isPdf || linkCheck.documentType === "application/pdf") {
          if (!isPdf) {
            if (pdfChecks >= MAX_PDF_CHECKS) {
              linkCheck.pdfError = "PDF задлалтын тооны хязгаарт хүрсэн.";
              linkChecksTruncated = true;
              await fetched.response.body?.cancel();
              linkChecks.push(linkCheck);
              continue;
            }
            pdfChecks += 1;
          }
          try {
            const bytes = await readLimitedBytes(fetched.response, MAX_PDF_BYTES);
            linkCheck.pdfAnalysis = await analyzePdf(bytes);
            if (linkCheck.pdfAnalysis.extractionError) linkCheck.pdfError = linkCheck.pdfAnalysis.extractionError;
            linkCheck.extractionStatus = linkCheck.pdfAnalysis.extractionError
              ? "failed"
              : linkCheck.pdfAnalysis.truncated || !linkCheck.pdfAnalysis.hasExtractableText
                ? "manual_review"
                : "parsed";
            linkCheck.extractedTextLength = linkCheck.pdfAnalysis.textLength;
            linkCheck.extractedTextSnippet = linkCheck.pdfAnalysis.textSnippet;
            linkCheck.publishedAt = linkCheck.pdfAnalysis.publishedAt;
          } catch (error) {
            linkCheck.pdfError = describeError(error);
            linkCheck.extractionError = linkCheck.pdfError;
            linkCheck.extractionStatus = "failed";
            await fetched.response.body?.cancel();
          }
        } else if (spreadsheetExtension(extension, linkCheck.contentType ?? candidate.link.documentType)) {
          try {
            const format = spreadsheetExtension(extension, linkCheck.contentType ?? candidate.link.documentType);
            if (!format) throw new Error("Хүснэгтийн баримтын төрлийг тодорхойлж чадсангүй.");
            const bytes = await readLimitedBytes(fetched.response, MAX_SPREADSHEET_BYTES);
            const analysis = await analyzeSpreadsheet(bytes, format);
            linkCheck.extractionStatus = analysis.truncated ? "manual_review" : "parsed";
            linkCheck.extractedTextLength = analysis.textLength;
            linkCheck.extractedTextSnippet = analysis.textSnippet;
            linkCheck.publishedAt = analysis.publishedAt;
            if (analysis.truncated) linkCheck.extractionError = "Хүснэгтийн агуулгын зөвшөөрөгдсөн хэсгийг л задлав.";
          } catch (error) {
            linkCheck.extractionStatus = "failed";
            linkCheck.extractionError = describeError(error);
          }
        } else {
          linkCheck.extractionStatus = "not_supported";
          await fetched.response.body?.cancel();
        }
      } finally {
        await fetched.close();
      }
    } catch (error) {
      if (error instanceof ResourceFetchError) {
        linkCheck.finalUrl = error.finalUrl;
        linkCheck.redirects = error.redirects;
        linkCheck.httpStatus = error.httpStatus;
        linkCheck.redirectLoop = error.redirectLoop;
        linkCheck.blockedByRobots = error.blockedByRobots;
      }
      linkCheck.error = describeError(error);
      if (!(error instanceof ResourceFetchError && error.blockedByRobots)) failedUrls.add(candidate.link.url);
    }
    linkChecks.push(linkCheck);
    if (
      linkCheck.error ||
      linkCheck.httpStatus === undefined ||
      linkCheck.httpStatus < 200 ||
      linkCheck.httpStatus >= 300 ||
      linkCheck.pdfError ||
      linkCheck.extractionError ||
      (linkCheck.isDocument && linkCheck.extractionStatus !== "parsed") ||
      linkCheck.pdfAnalysis?.truncated ||
      (linkCheck.pdfAnalysis && !linkCheck.pdfAnalysis.hasExtractableText)
    ) {
      warnings.push(`${candidate.link.url}: холбоосын агуулгыг бүрэн баталгаажуулж чадсангүй.`);
    }
  }
  if (linkChecksTruncated) warnings.push("Холбоос шалгах хязгаарт багтаахын тулд зарим URL-г алгасав.");

  const coverageLimitations = new Set<string>();
  for (const warning of warnings) coverageLimitations.add(warning);
  for (const error of errors) coverageLimitations.add(error);
  if (pages.length < MIN_PAGES_FOR_NOT_FOUND) {
    coverageLimitations.add("Мэдээлэл олдоогүй гэж ангилахад нэгээс олон хуудсын амжилттай шалгалт шаардлагатай.");
  }
  if (depthLimitedPages > 0) {
    coverageLimitations.add(`Гүний хязгаараас цааш ${depthLimitedPages} дотоод хуудас илэрсэн.`);
  }

  let documentsNotChecked = 0;
  let documentsWithoutParser = 0;
  let pdfsNotExtracted = 0;
  for (const candidate of orderedDocuments) {
    const check = linkChecks.find((item) => item.isDocument && crawlKey(new URL(item.url)) === crawlKey(new URL(candidate.link.url)));
    if (!check) {
      documentsNotChecked += 1;
      continue;
    }
    const isPdf = check.documentType === "application/pdf" || documentExtension(new URL(candidate.link.url)) === "pdf";
    if (!isPdf) {
      if (check.extractionStatus === "not_supported") documentsWithoutParser += 1;
    } else if (
      check.error ||
      check.pdfError ||
      !check.pdfAnalysis?.hasExtractableText ||
      check.pdfAnalysis.truncated
    ) {
      pdfsNotExtracted += 1;
    }
  }
  if (documentsNotChecked > 0) {
    coverageLimitations.add(`${documentsNotChecked} илэрсэн баримтын холбоос хязгаарт багтаагүй тул шалгагдаагүй.`);
  }
  if (documentsWithoutParser > 0) {
    coverageLimitations.add(`${documentsWithoutParser} spreadsheet/CSV баримтад текст задлагч байхгүй тул агуулгыг шалгаагүй.`);
  }
  if (pdfsNotExtracted > 0) {
    coverageLimitations.add(`${pdfsNotExtracted} PDF-ийн агуулгыг бүрэн задлаж чадсангүй.`);
  }

  const scopeComplete =
    errors.length === 0 &&
    warnings.length === 0 &&
    pageQueue.length === 0 &&
    linkChecks.every((item) =>
      !item.error &&
      item.httpStatus !== undefined &&
      item.httpStatus >= 200 &&
      item.httpStatus < 300 &&
      !item.pdfError &&
      !item.extractionError &&
      (!item.isDocument || item.extractionStatus === "parsed") &&
      !item.pdfAnalysis?.truncated &&
      (!item.pdfAnalysis || item.pdfAnalysis.hasExtractableText),
    ) &&
    pages.length > 0;
  const sufficientForNotFound =
    scopeComplete &&
    coverageLimitations.size === 0 &&
    pages.length >= MIN_PAGES_FOR_NOT_FOUND &&
    crawlDepth >= 1 &&
    depthLimitedPages === 0 &&
    !linkChecksTruncated &&
    failedUrls.size === 0 &&
    orderedDocuments.every((candidate) => {
      const check = linkChecks.find((item) => item.isDocument && crawlKey(new URL(item.url)) === crawlKey(new URL(candidate.link.url)));
      const isPdf = check?.documentType === "application/pdf" || documentExtension(new URL(candidate.link.url)) === "pdf";
      return Boolean(
        check &&
        !check.error &&
        !check.pdfError &&
        check.httpStatus !== undefined &&
        check.httpStatus >= 200 &&
        check.httpStatus < 300 &&
        (
          !isPdf ||
          Boolean(check.pdfAnalysis?.hasExtractableText && !check.pdfAnalysis.truncated)
        ) &&
        check.extractionStatus === "parsed",
      );
    });

  const documentsSuccessfullyParsed = linkChecks.filter((item) =>
    item.isDocument && item.extractionStatus === "parsed",
  ).length;

  return {
    pages,
    linkChecks,
    linkChecksTruncated,
    coverage: {
      pagesDiscovered: discoveredPageDepths.size,
      pagesSuccessfullyFetched: pages.length,
      documentsDiscovered: discoveredDocuments.size,
      documentsSuccessfullyParsed,
      crawlDepth,
      maxCrawlDepth: MAX_CRAWL_DEPTH,
      failedUrls: Array.from(failedUrls),
      limitations: Array.from(coverageLimitations),
      sufficientForNotFound,
    },
    attemptedUrls,
    successfulUrls,
    errors,
    warnings,
    scopeComplete,
  };
}

export const scannerLimits = {
  requestTimeoutMs: REQUEST_TIMEOUT_MS,
  maxResponseBytes: MAX_RESPONSE_BYTES,
  maxCrawlDepth: MAX_CRAWL_DEPTH,
  maxPages: MAX_PAGES,
  minPagesForNotFound: MIN_PAGES_FOR_NOT_FOUND,
  maxLinkChecks: MAX_LINK_CHECKS,
  maxPdfChecks: MAX_PDF_CHECKS,
  maxPdfBytes: MAX_PDF_BYTES,
  maxSpreadsheetBytes: MAX_SPREADSHEET_BYTES,
  pdfProcessingTimeoutMs: documentAnalyzerLimits.processingTimeoutMs,
  maxPdfPages: documentAnalyzerLimits.maxPages,
  maxScanDurationMs: MAX_SCAN_DURATION_MS,
};
