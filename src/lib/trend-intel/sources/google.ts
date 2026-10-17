/**
 * Google sources (no key needed):
 *  - Trends: the public "Trending now" RSS for the state (geo=IN-UP), falling back to the country
 *    when the state feed is empty (sub-national support is unverified). Each item carries
 *    approximate search volume, a picture and news links.
 *  - News: Google News RSS search for the city in English and the customers' regional language,
 *    plus the locality when known.
 *  - Suggest: autocomplete for "<service> <locality or city>" in the customers' language.
 */
import { fetchWithFallback } from "../geo";
import { decodeEntities, fetchJson, fetchText, parseCount, signalId, stripTags, xmlBlocks, xmlText } from "../http";
import type { ResolvedLocation, TrendQuery, TrendSignal, TrendSource } from "../types";

/* ---------------------------------- Google Trends ---------------------------------- */

export function parseTrendsRss(xml: string, locality: TrendSignal["locality"], fetchedAt: string): TrendSignal[] {
  return xmlBlocks(xml, "item").flatMap((item, i) => {
    const title = xmlText(item, "title");
    if (!title) return [];
    const news = xmlBlocks(item, "ht:news_item").map((n) => ({
      title: xmlText(n, "ht:news_item_title"),
      url: xmlText(n, "ht:news_item_url"),
      source: xmlText(n, "ht:news_item_source"),
    }));
    return [
      {
        id: signalId("google-trends", title),
        source: "google-trends" as const,
        kind: "search" as const,
        title,
        summary: news[0]?.title,
        url: news[0]?.url ?? `https://trends.google.com/trends/explore?q=${encodeURIComponent(title)}`,
        imageUrl: xmlText(item, "ht:picture"),
        imageCredit: xmlText(item, "ht:picture_source"),
        hashtags: [],
        locality,
        metrics: { searches: parseCount(xmlText(item, "ht:approx_traffic")), rank: i + 1 },
        publishedAt: toIso(xmlText(item, "pubDate")),
        fetchedAt,
      },
    ];
  });
}

/** The feed levels to try, most local first. Sub-national feeds are unverified, so empty ones fall back. */
export function trendsLevels(location: ResolvedLocation) {
  const t = location.targets?.trendsRss ?? [
    ...(location.regionCode ? [{ geo: location.regionCode, level: "state" as const }] : []),
    { geo: location.country, level: "country" as const },
  ];
  return t.map((x) => ({ level: x.level, key: x.geo }));
}

const MIN_TREND_ITEMS = 3;

export const googleTrendsSource: TrendSource = {
  id: "google-trends",
  label: "Google Trends",
  platform: "Google Search",
  async fetch(q: TrendQuery) {
    const fetchedAt = new Date().toISOString();
    const { location } = q;
    const result = await fetchWithFallback(trendsLevels(location), async ({ level, key }) => {
      const xml = await fetchText(`https://trends.google.com/trending/rss?geo=${key}`, { signal: q.signal });
      return parseTrendsRss(xml, level === "state" ? { level: "region", name: location.region } : { level: "country", name: location.countryName }, fetchedAt);
    }, MIN_TREND_ITEMS);
    const failed = result.tried.filter((t) => t.error);
    if (!result.items.length && failed.length === result.tried.length && failed.length) throw new Error(failed[0].error);
    const used = result.tried.find((t) => t.level === result.levelUsed);
    if (result.tried.length > 1 || !result.levelUsed) {
      console.info(`[sitare/trends] google-trends levels: ${result.tried.map((t) => `${t.key}=${t.error ? "error" : t.count}`).join(", ")} -> ${result.levelUsed ?? "none"}`);
    }
    const seen = new Set<string>();
    const signals = result.items.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true))).slice(0, q.limit * 2);
    return { signals, via: used ? `rss:${used.key}` : "rss" };
  },
};

/* ---------------------------------- Google News ---------------------------------- */

export function parseNewsRss(xml: string, source: "google-news" | "linkedin", locality: TrendSignal["locality"], fetchedAt: string): TrendSignal[] {
  return xmlBlocks(xml, "item").flatMap((item, i) => {
    const raw = xmlText(item, "title");
    if (!raw) return [];
    const publisher = xmlText(item, "source");
    // Google News titles end with " - Publisher".
    const title = publisher && raw.endsWith(` - ${publisher}`) ? raw.slice(0, -publisher.length - 3) : raw.replace(/\s+-\s+[^-]+$/, "");
    return [
      {
        id: signalId(source, title),
        source,
        kind: source === "linkedin" ? ("topic" as const) : ("news" as const),
        title: title.slice(0, 240),
        summary: stripTags(xmlText(item, "description") ?? "").slice(0, 300) || undefined,
        url: xmlText(item, "link"),
        imageCredit: publisher,
        hashtags: [...title.matchAll(/#([\p{L}\p{M}\p{N}_]{2,40})/gu)].map((m) => m[1].toLowerCase()),
        locality,
        metrics: { rank: i + 1 },
        publishedAt: toIso(xmlText(item, "pubDate")),
        fetchedAt,
      },
    ];
  });
}

export function googleNewsUrl(query: string, hl: string, country: string) {
  const lang = hl.split("-")[0];
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${country}&ceid=${country}:${lang}`;
}

export const googleNewsSource: TrendSource = {
  id: "google-news",
  label: "Google News (local)",
  platform: "News",
  async fetch(q: TrendQuery) {
    const { location } = q;
    const fetchedAt = new Date().toISOString();
    const targets = location.targets?.googleNews ?? [{ hl: location.hl, gl: location.country, ceid: `${location.country}:${location.hl.split("-")[0]}`, lang: location.hl.split("-")[0], query: `${location.city} when:3d` }];
    const settled = await Promise.allSettled(
      targets.map(async (t): Promise<TrendSignal[]> => {
        const url = `https://news.google.com/rss/search?q=${encodeURIComponent(t.query)}&hl=${t.hl}&gl=${t.gl}&ceid=${t.ceid}`;
        const xml = await fetchText(url, { signal: q.signal });
        return parseNewsRss(xml, "google-news", { level: "city", name: location.city }, fetchedAt).map((s) => ({ ...s, lang: t.lang }));
      }),
    );
    const ok = settled.filter((s): s is PromiseFulfilledResult<TrendSignal[]> => s.status === "fulfilled");
    if (!ok.length) throw (settled[0] as PromiseRejectedResult).reason;
    const seen = new Set<string>();
    const signals = ok
      .flatMap((s) => s.value)
      .filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)))
      .slice(0, q.limit * Math.min(2, targets.length));
    return { signals, via: targets.length > 1 ? `rss:${targets.map((t) => t.lang).join("+")}` : "rss" };
  },
};

/* ---------------------------------- Google Suggest ---------------------------------- */

export function parseSuggest(json: unknown): string[] {
  return Array.isArray(json) && Array.isArray(json[1]) ? (json[1] as unknown[]).map(String) : [];
}

export const googleSuggestSource: TrendSource = {
  id: "google-suggest",
  label: "Google search demand",
  platform: "Google Search",
  async fetch(q: TrendQuery) {
    const { location } = q;
    const fetchedAt = new Date().toISOString();
    const t = location.targets?.suggest;
    const place = t?.place ?? location.city.toLowerCase();
    const seeds = q.keywords.slice(0, 3).map((k) => `${k} ${place}`);
    // Native-script and alternative spellings of the place, for the main service only.
    for (const alt of t?.extraPlaces ?? []) if (q.keywords[0]) seeds.push(`${q.keywords[0]} ${alt}`);
    const lists = await Promise.all(
      seeds.map((seed) =>
        fetchJson<unknown>(
          `https://suggestqueries.google.com/complete/search?client=firefox&hl=${t?.hl ?? location.hl.split("-")[0]}&gl=${t?.gl ?? location.country.toLowerCase()}&q=${encodeURIComponent(seed)}`,
          { signal: q.signal, ttlMs: 6 * 3600_000 },
        )
          .then(parseSuggest)
          .catch(() => [] as string[]),
      ),
    );
    const seen = new Set<string>();
    const signals = lists.flatMap((list, li) =>
      list
        .filter((s) => s !== seeds[li] && !/\bjobs?\b|vacanc/i.test(s))
        .filter((s) => (seen.has(s) ? false : (seen.add(s), true)))
        .map((s, i) => ({
          id: signalId("google-suggest", s),
          source: "google-suggest" as const,
          kind: "search" as const,
          title: decodeEntities(s),
          summary: `People in ${location.city} search for "${s}".`,
          url: `https://www.google.com/search?q=${encodeURIComponent(s)}`,
          hashtags: [],
          locality: { level: "city" as const, name: location.city },
          metrics: { rank: i + 1 },
          fetchedAt,
        })),
    );
    return { signals, via: "autocomplete" };
  },
};

function toIso(date: string | undefined): string | undefined {
  if (!date) return undefined;
  const t = Date.parse(date);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}
