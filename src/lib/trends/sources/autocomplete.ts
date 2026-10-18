import type { TrendSignalInput } from "@/lib/types";
import { normaliseKey, tokens } from "../normalise";
import { isCountryRegion } from "../regions";
import type { TopicQuery } from "../topics";
import { fetchOrThrow, SOURCE_REQUEST_TIMEOUT_MS, SourceRateLimitedError, type TrendSource } from "./types";

/** Pause between requests; the endpoint is unofficial, so stay gentle. */
const SPACING_MS = 300;
const MAX_PLACES = 3;
const MAX_PER_SEED = 6;

/** A query to ask Google to complete, and the industry it serves. */
export interface AutocompleteSeed {
  topic: TopicQuery["topic"];
  query: string;
}

/**
 * Google Autocomplete — free, keyless. Completing "dentist in lucknow" shows what people nearby
 * actually search for ("dentist in lucknow gomti nagar", "…near me"), which is local demand that
 * trending feeds never show. Each completion becomes a `demand` signal tagged with the industry, so
 * only that industry's workspaces see it. Undocumented: junk or a missing field yields no signals.
 */
export function createAutocompleteSource(spacingMs = SPACING_MS): TrendSource {
  return {
    id: "autocomplete",
    minIntervalHours: 12,
    enabled: () => process.env.TRENDS_AUTOCOMPLETE_DISABLED !== "true",
    supports: isCountryRegion,
    async fetch({ region, topics, fetch, deadline }) {
      const max = Math.max(1, Number(process.env.TRENDS_AUTOCOMPLETE_MAX_QUERIES) || 12);
      const out = new Map<string, TrendSignalInput>();
      for (const [i, seed] of buildSeeds(topics).slice(0, max).entries()) {
        if (i > 0) {
          if (Date.now() + spacingMs + SOURCE_REQUEST_TIMEOUT_MS > deadline) break;
          await new Promise((r) => setTimeout(r, spacingMs));
        }
        const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=${region.toLowerCase()}&q=${encodeURIComponent(seed.query)}`;
        try {
          const res = await fetchOrThrow(fetch, "autocomplete", url);
          for (const s of parseAutocomplete(await res.text(), seed.query, region, seed.topic)) if (!out.has(`${s.topic}|${s.key}`)) out.set(`${s.topic}|${s.key}`, s);
        } catch (err) {
          if (err instanceof SourceRateLimitedError && out.size > 0) break;
          throw err;
        }
      }
      return [...out.values()];
    },
  };
}

export const autocompleteSource = createAutocompleteSource();

/**
 * Seed queries per industry: its first two terms × the cities of its workspaces ("in", "best … in"),
 * "near me" for each term, and "cost" and "tips" for the first term.
 */
export function buildSeeds(topics: TopicQuery[]): AutocompleteSeed[] {
  const seeds: AutocompleteSeed[] = [];
  for (const { topic, terms, places } of topics) {
    const lead = terms.slice(0, 2);
    for (const term of lead) {
      for (const place of places.slice(0, MAX_PLACES)) {
        seeds.push({ topic, query: `${term} in ${place}` }, { topic, query: `best ${term} in ${place}` });
      }
      seeds.push({ topic, query: `${term} near me` });
    }
    if (lead[0]) seeds.push({ topic, query: `${lead[0]} cost` }, { topic, query: `${lead[0]} tips` });
  }
  return seeds;
}

/** Autocomplete answers `[query, [suggestion, …], …]`. Suggestions that only repeat the seed are dropped. */
export function parseAutocomplete(body: string, seed: string, region: string, topic: string): TrendSignalInput[] {
  let suggestions: unknown;
  try {
    suggestions = (JSON.parse(body) as unknown[])?.[1];
  } catch {
    return [];
  }
  if (!Array.isArray(suggestions)) return [];
  const seedKey = tokens(seed).join(" ");
  return suggestions
    .filter((s): s is string => typeof s === "string" && s.trim().length > 0)
    .map((s) => s.trim())
    .filter((s) => tokens(s).join(" ") !== seedKey)
    .slice(0, MAX_PER_SEED)
    .map((title) => ({
      source: "autocomplete" as const,
      key: normaliseKey(title),
      title,
      kind: "demand" as const,
      region,
      language: "en",
      traffic: 0,
      newsItems: [],
      topic,
    }));
}
