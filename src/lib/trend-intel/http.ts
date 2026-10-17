/**
 * Polite HTTP for scrapers: browser-like headers, per-attempt timeout, per-host spacing (so a
 * scan never bursts one site), retry with backoff on 429/5xx, and a process-wide TTL cache so
 * businesses in the same city share one fetch per source per window.
 */

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

export interface FetchTextOptions {
  headers?: Record<string, string>;
  /** Per-attempt timeout (default 15 s). */
  timeoutMs?: number;
  /** Cache lifetime; 0 disables caching (default 30 min). */
  ttlMs?: number;
  /** Attempts on 429/5xx/network errors (default 2). */
  attempts?: number;
  signal?: AbortSignal;
  method?: "GET" | "POST";
  body?: string;
}

export class ScrapeError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ScrapeError";
  }
}

interface CacheEntry {
  at: number;
  ttl: number;
  value: Promise<string>;
}

const g = globalThis as unknown as {
  __sitareTrendCache?: Map<string, CacheEntry>;
  __sitareHostSlots?: Map<string, number>;
};
const cache = (g.__sitareTrendCache ??= new Map());
const hostSlots = (g.__sitareHostSlots ??= new Map());

/** Minimum gap between requests to the same host. Reddit throttles anonymous clients hard. */
const HOST_GAP_MS: Record<string, number> = {
  "www.reddit.com": 5_000,
  "oauth.reddit.com": 700,
  "www.youtube.com": 800,
  "news.google.com": 400,
  "trends.google.com": 400,
};
const DEFAULT_GAP_MS = 250;
const MAX_CACHE_ENTRIES = 500;

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (ms <= 0) return resolve();
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });
}

/** Reserve the next request slot for a host; returns how long to wait for it. */
function reserveSlot(host: string): number {
  const gap = HOST_GAP_MS[host] ?? DEFAULT_GAP_MS;
  const now = Date.now();
  const next = Math.max(now, hostSlots.get(host) ?? 0);
  hostSlots.set(host, next + gap);
  return next - now;
}

async function fetchOnce(url: string, opts: FetchTextOptions): Promise<string> {
  const host = new URL(url).host;
  const attempts = Math.max(1, opts.attempts ?? 2);
  let lastError: unknown;
  let backoff = 0;
  for (let i = 0; i < attempts; i++) {
    await wait(reserveSlot(host) + backoff, opts.signal);
    backoff = 2_000 * (i + 1);
    const timeout = AbortSignal.timeout(opts.timeoutMs ?? 15_000);
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
    try {
      const res = await fetch(url, {
        method: opts.method ?? "GET",
        body: opts.body,
        headers: { "user-agent": UA, "accept-language": "en-IN,en;q=0.9", ...opts.headers },
        signal,
        redirect: "follow",
      });
      if (res.ok) return await res.text();
      lastError = new ScrapeError(`${host} ${res.status}`, res.status);
      if (res.status !== 429 && res.status < 500) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      if (retryAfter > 0) backoff = Math.min(10_000, retryAfter * 1000);
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      lastError = new ScrapeError(`${host} ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw lastError instanceof Error ? lastError : new ScrapeError(`${host} failed`);
}

/** GET (or POST) a URL as text. Concurrent callers of the same URL share one request. */
export async function fetchText(url: string, opts: FetchTextOptions = {}): Promise<string> {
  const ttl = opts.ttlMs ?? 30 * 60_000;
  const key = `${opts.method ?? "GET"} ${url} ${opts.body ?? ""}`;
  const hit = ttl > 0 ? cache.get(key) : undefined;
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value;

  const value = fetchOnce(url, opts);
  if (ttl > 0) {
    if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(key, { at: Date.now(), ttl, value });
    value.catch(() => cache.delete(key)); // never cache failures
  }
  return value;
}

export async function fetchJson<T>(url: string, opts: FetchTextOptions = {}): Promise<T> {
  const text = await fetchText(url, { ...opts, headers: { accept: "application/json", ...opts.headers } });
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ScrapeError(`${new URL(url).host} returned invalid JSON`);
  }
}

/** True when the URL was fetched successfully within its cache window. */
export function isCached(url: string): boolean {
  const hit = cache.get(`GET ${url} `);
  return Boolean(hit && Date.now() - hit.at < hit.ttl);
}

export function clearTrendCache() {
  cache.clear();
  hostSlots.clear();
}

/* ------------------------------------------------------------------------------------------ */
/* Tiny XML/HTML helpers — feeds are simple and stable, so no parser dependency.               */
/* ------------------------------------------------------------------------------------------ */

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };

export function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z#0-9]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
}

export function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Content of every `<tag>…</tag>` block (namespaced tags allowed, e.g. "ht:news_item"). */
export function xmlBlocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

/** Decoded text of the first `<tag>` in a block, or undefined. */
export function xmlText(block: string, tag: string): string | undefined {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  if (!m) return undefined;
  const v = decodeEntities(m[1]).trim();
  return v || undefined;
}

export function xmlAttr(block: string, tag: string, attr: string): string | undefined {
  const m = block.match(new RegExp(`<${tag}\\b[^>]*\\b${attr}="([^"]*)"`));
  return m ? decodeEntities(m[1]) : undefined;
}

export { extractHashtags, hashId, normaliseTitle, parseCount, signalId } from "./text";
