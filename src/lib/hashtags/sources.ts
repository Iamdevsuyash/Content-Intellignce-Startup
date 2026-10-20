import { extractHashtags } from "./normalise";
import type { HashtagCandidate, HashtagTier } from "./types";

/** Per-request timeout; the pages are ~300 KB of HTML. */
const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT = "SitareHashtagFetcher/1.0";

async function fetchHtml(fetchImpl: typeof fetch, url: string): Promise<string> {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`${new URL(url).host} returned HTTP ${res.status}`);
  return res.text();
}

/* ---------------------------------- best-hashtags.com ---------------------------------- */

/** The page's panels, by element id. Primary/secondary/popular are the biggest tags; easy/exact are niche. */
const BEST_HASHTAGS_PANELS: Record<string, HashtagTier> = {
  primaryTags: "top",
  secondaryTags: "top",
  popularTags: "popular",
  mediumTags: "medium",
  easyTags: "easy",
  exactTags: "exact",
};

/**
 * best-hashtags.com lists, for a keyword, the hashtags people use with it, grouped by how competitive
 * they are. Undocumented markup, so parsing is tolerant: a missing panel yields nothing, never an exception.
 */
export function parseBestHashtags(html: string, keyword: string): HashtagCandidate[] {
  const out: HashtagCandidate[] = [];
  for (const [id, tier] of Object.entries(BEST_HASHTAGS_PANELS)) {
    const panel = html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`));
    if (!panel) continue;
    extractHashtags(panel[1]).forEach((tag, rank) => out.push({ tag, source: "best_hashtags", tier, rank, keyword }));
  }
  return out;
}

export async function fetchBestHashtags(keyword: string, fetchImpl: typeof fetch = fetch): Promise<HashtagCandidate[]> {
  const slug = encodeURIComponent(keyword.trim().toLowerCase().replace(/\s+/g, ""));
  if (!slug) return [];
  return parseBestHashtags(await fetchHtml(fetchImpl, `https://best-hashtags.com/hashtag/${slug}/`), keyword);
}

/* ---------------------------------- trends24.in ---------------------------------- */

const TRENDS24_COUNTRIES: Record<string, string> = { IN: "india" };

/**
 * trends24.in mirrors what is trending on X (Twitter) per country, one card per hour, newest first.
 * Only the newest card is read, and only real "#tags" (the rest are plain-text topics).
 */
export function parseTrends24(html: string): HashtagCandidate[] {
  const card = html.match(/<ol class=["']?trend-card__list["']?>([\s\S]*?)<\/ol>/);
  if (!card) return [];
  const names = [...card[1].matchAll(/<a [^>]*class=["']?trend-link["']?[^>]*>([^<]*)<\/a>/g)].map((m) => m[1].trim());
  const tags = [...new Set(names.filter((n) => n.startsWith("#")).flatMap((n) => extractHashtags(n)))];
  return tags.map((tag, rank) => ({ tag, source: "trends24" as const, tier: "trending" as const, rank }));
}

export async function fetchTrends24(region: string, fetchImpl: typeof fetch = fetch): Promise<HashtagCandidate[]> {
  const country = TRENDS24_COUNTRIES[region.split("-")[0].toUpperCase()];
  if (!country) return [];
  return parseTrends24(await fetchHtml(fetchImpl, `https://trends24.in/${country}/`));
}
