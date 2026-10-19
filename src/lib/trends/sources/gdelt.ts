import type { TrendSignalInput } from "@/lib/types";
import { normaliseKey } from "../normalise";
import { isCountryRegion } from "../regions";
import { fetchOrThrow, SOURCE_REQUEST_TIMEOUT_MS, SourceRateLimitedError, type TrendSource } from "./types";

/** GDELT `sourcecountry:` names for the countries Sitare serves. */
const GDELT_COUNTRY: Record<string, string> = { IN: "india", US: "unitedstates", GB: "unitedkingdom", AE: "unitedarabemirates", AU: "australia", CA: "canada", SG: "singapore" };

/** GDELT allows one request every 5 seconds per client. */
const GDELT_SPACING_MS = 5_500;

interface GdeltArticle {
  url?: string;
  title?: string;
  seendate?: string;
  socialimage?: string;
  domain?: string;
  language?: string;
}

/**
 * GDELT DOC 2.0 — free, machine-translated news in 65 languages. One query per industry
 * (see topics.ts), limited to outlets in the region's country, last 24 hours. Each article title
 * becomes a `news` signal tagged with the industry, so only that industry's workspaces see it.
 *
 * Opt-in (TRENDS_GDELT_ENABLED=true): it answers HTTP 429 to most clients, and Google News covers the same need.
 * GDELT throttles hard (and slowly: a 429 can take ~12 s). Queries stop before they would run past
 * the fetch deadline, and a 429 after earlier queries succeeded keeps what they returned.
 */
export function createGdeltSource(spacingMs = GDELT_SPACING_MS): TrendSource {
  return {
    id: "gdelt",
    minIntervalHours: 0,
    enabled: () => process.env.TRENDS_GDELT_ENABLED === "true",
    supports: (region) => isCountryRegion(region) && region in GDELT_COUNTRY,
    async fetch({ region, topics, fetch, deadline }) {
      const max = Math.max(1, Number(process.env.TRENDS_GDELT_MAX_QUERIES) || 4);
      const out: TrendSignalInput[] = [];
      for (const [i, q] of topics.slice(0, max).entries()) {
        if (i > 0) {
          if (Date.now() + spacingMs + SOURCE_REQUEST_TIMEOUT_MS > deadline) break;
          await new Promise((r) => setTimeout(r, spacingMs));
        }
        const terms = q.terms.map((t) => (t.includes(" ") ? `"${t}"` : t));
        const query = `${terms.length > 1 ? `(${terms.join(" OR ")})` : terms[0]} sourcecountry:${GDELT_COUNTRY[region]}`;
        const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(query)}&mode=artlist&format=json&maxrecords=15&timespan=24h&sort=hybridrel`;
        try {
          const res = await fetchOrThrow(fetch, "gdelt", url);
          out.push(...parseGdeltArticles(await res.text(), region, q.topic));
        } catch (err) {
          if (err instanceof SourceRateLimitedError && out.length > 0) break;
          throw err;
        }
      }
      return out;
    },
  };
}

export const gdeltSource = createGdeltSource();

export function parseGdeltArticles(body: string, region: string, topic: string): TrendSignalInput[] {
  let articles: GdeltArticle[] = [];
  try {
    articles = (JSON.parse(body) as { articles?: GdeltArticle[] }).articles ?? [];
  } catch {
    return []; // GDELT answers some errors with plain text
  }
  return articles
    .filter((a) => a.title && a.url)
    .map((a) => ({
      source: "gdelt" as const,
      key: normaliseKey(a.title!),
      title: a.title!.trim(),
      kind: "news" as const,
      region,
      language: (a.language ?? "English").toLowerCase(),
      traffic: 0,
      newsItems: [{ title: a.title!.trim(), url: a.url!, source: a.domain }],
      imageUrl: a.socialimage || null,
      topic,
    }));
}
