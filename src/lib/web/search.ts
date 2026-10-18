/**
 * Provider-agnostic web search for the business co-worker. Server-only; the browser never
 * calls a search provider. Configure with:
 *
 *   WEB_SEARCH_PROVIDER = tavily | brave | none   (default: first provider with a key, else none)
 *   TAVILY_API_KEY, BRAVE_SEARCH_API_KEY
 *
 * With no provider the co-worker still works from the curated industry playbooks and the
 * workspace's own data; it just cannot cite fresh web sources.
 */
import "server-only";
import type { WebSource } from "@/lib/types";

export type WebSearchProviderName = "tavily" | "brave" | "none";

export interface WebSearchOptions {
  maxResults?: number;
  signal?: AbortSignal;
}

interface WebSearchProvider {
  name: Exclude<WebSearchProviderName, "none">;
  search(query: string, apiKey: string, opts: Required<Pick<WebSearchOptions, "maxResults">> & WebSearchOptions): Promise<WebSource[]>;
}

const clean = (s: unknown, max: number) =>
  String(s ?? "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const tavily: WebSearchProvider = {
  name: "tavily",
  async search(query, apiKey, opts) {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ query, max_results: opts.maxResults, search_depth: "basic", topic: "general" }),
      signal: opts.signal,
    });
    if (!res.ok) throw new Error(`Tavily ${res.status}`);
    const json = (await res.json()) as { results?: { title?: string; url?: string; content?: string }[] };
    return (json.results ?? []).map((r) => ({ title: clean(r.title, 160), url: String(r.url ?? ""), snippet: clean(r.content, 500) }));
  },
};

const brave: WebSearchProvider = {
  name: "brave",
  async search(query, apiKey, opts) {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${opts.maxResults}`;
    const res = await fetch(url, { headers: { accept: "application/json", "x-subscription-token": apiKey }, signal: opts.signal });
    if (!res.ok) throw new Error(`Brave ${res.status}`);
    const json = (await res.json()) as { web?: { results?: { title?: string; url?: string; description?: string }[] } };
    return (json.web?.results ?? []).map((r) => ({ title: clean(r.title, 160), url: String(r.url ?? ""), snippet: clean(r.description, 500) }));
  },
};

const PROVIDERS = { tavily, brave } as const;
const KEYS: Record<keyof typeof PROVIDERS, () => string | undefined> = {
  tavily: () => process.env.TAVILY_API_KEY,
  brave: () => process.env.BRAVE_SEARCH_API_KEY,
};

export function resolveWebSearchProvider(): { provider: WebSearchProviderName; apiKey?: string } {
  const preferred = process.env.WEB_SEARCH_PROVIDER as WebSearchProviderName | undefined;
  if (preferred === "none") return { provider: "none" };
  if (preferred && preferred in PROVIDERS) {
    const key = KEYS[preferred as keyof typeof PROVIDERS]();
    return key ? { provider: preferred, apiKey: key } : { provider: "none" };
  }
  for (const name of Object.keys(PROVIDERS) as (keyof typeof PROVIDERS)[]) {
    const key = KEYS[name]();
    if (key) return { provider: name, apiKey: key };
  }
  return { provider: "none" };
}

export function webSearchEnabled() {
  return resolveWebSearchProvider().provider !== "none";
}

/** Runs one query. Never throws: errors are logged and yield no results. Results are de-duplicated by URL. */
export async function webSearch(query: string, opts: WebSearchOptions = {}): Promise<WebSource[]> {
  const { provider, apiKey } = resolveWebSearchProvider();
  if (provider === "none" || !apiKey) return [];
  const timeout = AbortSignal.timeout(12_000);
  const signal = opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout;
  try {
    const results = await PROVIDERS[provider].search(query, apiKey, { maxResults: opts.maxResults ?? 5, signal });
    return results.filter((r) => /^https?:\/\//.test(r.url) && r.title);
  } catch (err) {
    console.warn(`[sitare/web] ${provider} search failed:`, err instanceof Error ? err.message : err);
    return [];
  }
}

/** Runs several queries in parallel and merges results (first occurrence of a URL wins). */
export async function webSearchMany(queries: string[], perQuery = 4): Promise<WebSource[]> {
  const lists = await Promise.all(queries.map((q) => webSearch(q, { maxResults: perQuery })));
  const seen = new Set<string>();
  return lists.flat().filter((r) => (seen.has(r.url) ? false : (seen.add(r.url), true)));
}
