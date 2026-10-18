import type { TrendSignalInput } from "@/lib/types";
import { normaliseKey } from "../normalise";
import { isCountryRegion } from "../regions";
import { fetchOrThrow, SOURCE_REQUEST_TIMEOUT_MS, SourceRateLimitedError, type TrendSource } from "./types";

/** Google News edition parameters for the countries Sitare serves. */
const EDITION: Record<string, { hl: string; ceid: string }> = {
  IN: { hl: "en-IN", ceid: "IN:en" },
  US: { hl: "en-US", ceid: "US:en" },
  GB: { hl: "en-GB", ceid: "GB:en" },
  AE: { hl: "en-AE", ceid: "AE:en" },
  AU: { hl: "en-AU", ceid: "AU:en" },
  CA: { hl: "en-CA", ceid: "CA:en" },
  SG: { hl: "en-SG", ceid: "SG:en" },
};

/** Headlines kept per query. */
const MAX_ITEMS_PER_QUERY = 10;

/**
 * Google News RSS search — free, keyless, country edition, last 2 days. One query per industry
 * (see topics.ts); each headline becomes a `news` signal tagged with the industry, so only that
 * industry's workspaces see it. Replaces GDELT as the industry news source (GDELT throttles).
 *
 * Undocumented feed: parsing is tolerant. Queries stop before they would run past the fetch
 * deadline, and a 429 after earlier queries succeeded keeps what they returned.
 */
export const googleNewsSource: TrendSource = {
  id: "google_news",
  minIntervalHours: 2,
  enabled: () => process.env.TRENDS_GOOGLE_NEWS_DISABLED !== "true",
  supports: isCountryRegion,
  async fetch({ region, topics, fetch, deadline }) {
    const max = Math.max(1, Number(process.env.TRENDS_GOOGLE_NEWS_MAX_QUERIES) || 6);
    const edition = EDITION[region] ?? { hl: "en", ceid: `${region}:en` };
    const out: TrendSignalInput[] = [];
    for (const [i, q] of topics.slice(0, max).entries()) {
      if (i > 0 && Date.now() + SOURCE_REQUEST_TIMEOUT_MS > deadline) break;
      const terms = q.terms.map((t) => (t.includes(" ") ? `"${t}"` : t));
      const query = `${terms.length > 1 ? `(${terms.join(" OR ")})` : terms[0]} when:2d`;
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${edition.hl}&gl=${encodeURIComponent(region)}&ceid=${encodeURIComponent(edition.ceid)}`;
      try {
        const res = await fetchOrThrow(fetch, "google_news", url);
        out.push(...parseGoogleNewsRss(await res.text(), region, q.topic, edition.hl));
      } catch (err) {
        if (err instanceof SourceRateLimitedError && out.length > 0) break;
        throw err;
      }
    }
    return out;
  },
};

export function parseGoogleNewsRss(xml: string, region: string, topic: string, hl = "en"): TrendSignalInput[] {
  const out: TrendSignalInput[] = [];
  const seen = new Set<string>();
  for (const item of blocks(xml, "item")) {
    const raw = field(item, "title");
    const url = field(item, "link");
    if (!raw || !url) continue;
    const { title, outlet } = splitOutlet(raw, field(item, "source"));
    const key = normaliseKey(title);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({
      source: "google_news",
      key,
      title,
      kind: "news",
      region,
      language: hl.split("-")[0].toLowerCase(),
      traffic: 0,
      newsItems: [{ title, url, source: outlet || undefined }],
      imageUrl: null,
      topic,
    });
    if (out.length >= MAX_ITEMS_PER_QUERY) break;
  }
  return out;
}

/** "Headline - Outlet" → headline and outlet. Prefers the <source> element; falls back to the title suffix. */
function splitOutlet(raw: string, sourceTag: string): { title: string; outlet: string } {
  const suffix = sourceTag && raw.endsWith(` - ${sourceTag}`) ? ` - ${sourceTag}` : null;
  if (suffix) return { title: raw.slice(0, -suffix.length).trim(), outlet: sourceTag };
  const at = raw.lastIndexOf(" - ");
  if (at > 0) return { title: raw.slice(0, at).trim(), outlet: sourceTag || raw.slice(at + 3).trim() };
  return { title: raw.trim(), outlet: sourceTag };
}

function blocks(xml: string, tag: string): string[] {
  const re = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

/** Text of the first <tag>, which may carry attributes (Google's <source url="…">). */
function field(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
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
