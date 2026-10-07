/**
 * Google sources (no key needed):
 *  - Trends: the public "Trending now" RSS, for the country and — when known — the state
 *    (geo=IN-UP). Each item carries approximate search volume, a picture and news links.
 *  - News: Google News RSS search for the city (what is happening locally this week).
 *  - Suggest: autocomplete for "<service> <city>" — real local search demand.
 */
import { decodeEntities, fetchJson, fetchText, parseCount, signalId, stripTags, xmlBlocks, xmlText } from "../http";
import type { TrendQuery, TrendSignal, TrendSource } from "../types";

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

export const googleTrendsSource: TrendSource = {
  id: "google-trends",
  label: "Google Trends",
  platform: "Google Search",
  async fetch(q: TrendQuery) {
    const fetchedAt = new Date().toISOString();
    const { location } = q;
    const feeds: Promise<TrendSignal[]>[] = [
      fetchText(`https://trends.google.com/trending/rss?geo=${location.country}`, { signal: q.signal }).then((xml) =>
        parseTrendsRss(xml, { level: "country", name: location.countryName }, fetchedAt),
      ),
    ];
    if (location.regionCode) {
      feeds.push(
        fetchText(`https://trends.google.com/trending/rss?geo=${location.regionCode}`, { signal: q.signal }).then((xml) =>
          parseTrendsRss(xml, { level: "region", name: location.region }, fetchedAt),
        ),
      );
    }
    const settled = await Promise.allSettled(feeds);
    const ok = settled.filter((s) => s.status === "fulfilled").flatMap((s) => (s as PromiseFulfilledResult<TrendSignal[]>).value);
    if (!ok.length && settled.every((s) => s.status === "rejected")) throw (settled[0] as PromiseRejectedResult).reason;
    // Region first so the more local copy of a shared trend survives de-duplication.
    const seen = new Set<string>();
    const signals = ok
      .sort((a, b) => Number(b.locality.level === "region") - Number(a.locality.level === "region"))
      .filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)))
      .slice(0, q.limit * 2);
    return { signals, via: "rss" };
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
    const xml = await fetchText(googleNewsUrl(`${location.city} when:3d`, location.hl, location.country), { signal: q.signal });
    return { signals: parseNewsRss(xml, "google-news", { level: "city", name: location.city }, fetchedAt).slice(0, q.limit), via: "rss" };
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
    const seeds = q.keywords.slice(0, 3).map((k) => `${k} ${location.city.toLowerCase()}`);
    const lists = await Promise.all(
      seeds.map((seed) =>
        fetchJson<unknown>(
          `https://suggestqueries.google.com/complete/search?client=firefox&hl=${location.hl.split("-")[0]}&gl=${location.country.toLowerCase()}&q=${encodeURIComponent(seed)}`,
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
