import type { TrendNewsItem, TrendSignalInput } from "@/lib/types";
import { normaliseKey } from "../normalise";
import { isCountryRegion, isStateRegion } from "../regions";
import { fetchOrThrow, type TrendSource } from "./types";

/**
 * Google Trends "Trending Now" RSS — free, keyless, for a country (geo=IN) and for an Indian state
 * (geo=IN-UP, mostly local-language searches). Undocumented, so parsing is tolerant: a missing
 * field yields an empty value, never an exception. ~10 items per fetch.
 */
export const googleTrendsRssSource: TrendSource = {
  id: "google_trends",
  minIntervalHours: 0,
  enabled: () => process.env.TRENDS_GOOGLE_DISABLED !== "true",
  supports: (region) => isCountryRegion(region) || isStateRegion(region),
  async fetch({ region, fetch }) {
    const res = await fetchOrThrow(fetch, "google_trends", `https://trends.google.com/trending/rss?geo=${encodeURIComponent(region)}`);
    return parseGoogleTrendsRss(await res.text(), region);
  },
};

export function parseGoogleTrendsRss(xml: string, region: string): TrendSignalInput[] {
  const out: TrendSignalInput[] = [];
  for (const item of blocks(xml, "item")) {
    const title = field(item, "title");
    if (!title) continue;
    const newsItems: TrendNewsItem[] = blocks(item, "ht:news_item")
      .map((n) => ({ title: field(n, "ht:news_item_title"), url: field(n, "ht:news_item_url"), source: field(n, "ht:news_item_source") || undefined }))
      .filter((n) => n.title && n.url);
    out.push({
      source: "google_trends",
      key: normaliseKey(title),
      title,
      kind: "topic",
      region,
      language: "en",
      traffic: parseTraffic(field(item, "ht:approx_traffic")),
      newsItems,
      imageUrl: field(item, "ht:picture") || null,
    });
  }
  return out;
}

/** "10,000+" → 10000; unknown → 0. */
export function parseTraffic(bucket: string): number {
  const n = Number(bucket.replace(/[^\d]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function blocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

function field(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
  return m ? decodeXml(m[1].trim()) : "";
}

function decodeXml(s: string): string {
  return s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
