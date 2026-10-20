import { fetchBestHashtags, fetchTrends24 } from "./sources";
import type { HashtagCandidate } from "./types";

const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_KEYWORDS = 3;
const SPACING_MS = 300;

export interface HashtagPoolRequest {
  /** Industry/topic words, most important first ("dentist", "dental clinic"). */
  keywords: string[];
  /** Country or state code ("IN", "IN-UP"); picks the "trending now" list. */
  region: string;
  fetch?: typeof fetch;
}

const cache = new Map<string, { at: number; value: HashtagCandidate[] }>();

/** Test hook. */
export function clearHashtagCache() {
  cache.clear();
}

async function cached(key: string, load: () => Promise<HashtagCandidate[]>, now: number): Promise<HashtagCandidate[]> {
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  try {
    const value = await load();
    // An empty answer is probably a blocked or changed page: do not pin it for six hours.
    if (value.length) cache.set(key, { at: now, value });
    return value;
  } catch {
    return hit?.value ?? [];
  }
}

/**
 * Everything the scrapers know that could be tagged on a post for this business: industry hashtags per
 * keyword plus what is trending in the country. Never throws; a source that is down contributes nothing,
 * and a stale cached answer is preferred to none.
 */
export async function scrapeHashtagPool({ keywords, region, fetch: fetchImpl = fetch }: HashtagPoolRequest, now = Date.now()): Promise<HashtagCandidate[]> {
  const unique = [...new Set(keywords.map((k) => k.trim().toLowerCase()).filter(Boolean))].slice(0, MAX_KEYWORDS);
  const pool: HashtagCandidate[] = [];
  for (const [i, keyword] of unique.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, SPACING_MS));
    pool.push(...(await cached(`bh:${keyword}`, () => fetchBestHashtags(keyword, fetchImpl), now)));
  }
  pool.push(...(await cached(`t24:${region.split("-")[0]}`, () => fetchTrends24(region, fetchImpl), now)));
  return pool;
}
