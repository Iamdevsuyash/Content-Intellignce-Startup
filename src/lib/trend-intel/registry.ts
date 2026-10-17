/**
 * Source registry: which trend sources exist, which are allowed to run, how long their answers
 * may be cached and what we assume about their reliability before we have measurements.
 *
 * Sources that rely on scraping pages whose terms do not allow it (or on APIs that need written
 * approval) are OFF by default. Turn them on explicitly with `TREND_SOURCES_ENABLED`:
 *
 *   TREND_SOURCES_ENABLED=reddit,x     add these to the defaults
 *   TREND_SOURCES_ENABLED=-google-news remove one from the defaults ("-" prefix)
 *   TREND_SOURCES_ENABLED=all          every source, including the legally risky ones
 *
 * `priorWeight` is the static starting weight (it equals the v1 `SOURCE_WEIGHT`); the adaptive
 * weights in `reliability.ts` start from it.
 */
import type { LocalityLevel, TrendSourceId } from "./types";

export type LegalStatus =
  /** Official feed or API intended for this use. */
  | "ok"
  /** Works but the data is thinner or needs a key to be useful. */
  | "downgraded"
  /** Public pages scraped against the site's terms or without an API licence. */
  | "scrape-risk"
  /** Needs written approval from the platform before commercial use (Reddit). */
  | "approval-required";

export interface SourceRegistryEntry {
  id: TrendSourceId;
  /** On unless the environment says otherwise. */
  defaultEnabled: boolean;
  geoLevelsSupported: LocalityLevel[];
  /** How long one answer may be reused across scans and instances. */
  ttlMinutes: number;
  /** Starting weight before any reliability data exists (== v1 `SOURCE_WEIGHT`). */
  priorWeight: number;
  legalStatus: LegalStatus;
  /** Environment variable that must be set for the source to be useful (checked by `sourceSkipReason`). */
  requiresEnv?: string;
  note?: string;
}

export const SOURCE_REGISTRY: Record<TrendSourceId, SourceRegistryEntry> = {
  "google-trends": { id: "google-trends", defaultEnabled: true, geoLevelsSupported: ["region", "country"], ttlMinutes: 15, priorWeight: 1, legalStatus: "ok", note: "Public Trending now RSS; state feed is unverified and may be empty." },
  "google-news": { id: "google-news", defaultEnabled: true, geoLevelsSupported: ["city", "region", "country"], ttlMinutes: 30, priorWeight: 0.7, legalStatus: "ok" },
  "google-suggest": { id: "google-suggest", defaultEnabled: true, geoLevelsSupported: ["city", "country"], ttlMinutes: 24 * 60, priorWeight: 0.7, legalStatus: "ok" },
  "local-conditions": { id: "local-conditions", defaultEnabled: true, geoLevelsSupported: ["city"], ttlMinutes: 60, priorWeight: 0.9, legalStatus: "ok", note: "Open-Meteo forecast + air quality." },
  "youtube-shorts": {
    id: "youtube-shorts",
    defaultEnabled: true,
    geoLevelsSupported: ["country"],
    ttlMinutes: 6 * 60,
    priorWeight: 0.9,
    legalStatus: "downgraded",
    requiresEnv: "YOUTUBE_API_KEY",
    note: "YouTube Data API search.list for '<service> <city>' (last 7 days, by views). mostPopular is music/movies/gaming only, so it is not used. Without a key the source is skipped; page scraping was removed.",
  },
  calendar: { id: "calendar", defaultEnabled: true, geoLevelsSupported: ["city", "region", "country"], ttlMinutes: 24 * 60, priorWeight: 0.85, legalStatus: "ok", note: "Curated festival and local-event calendar." },
  reddit: { id: "reddit", defaultEnabled: false, geoLevelsSupported: ["city", "country"], ttlMinutes: 30, priorWeight: 0.75, legalStatus: "approval-required", note: "Reddit requires written approval for commercial use." },
  x: { id: "x", defaultEnabled: false, geoLevelsSupported: ["city", "country"], ttlMinutes: 30, priorWeight: 0.9, legalStatus: "scrape-risk", note: "trends24.in / getdaytrends.com pages; the official trends API is paid." },
  instagram: { id: "instagram", defaultEnabled: false, geoLevelsSupported: ["city", "global"], ttlMinutes: 12 * 60, priorWeight: 0.8, legalStatus: "scrape-risk", note: "Graph API route is official (needs IG_ACCESS_TOKEN); the public-web and best-hashtags fallbacks are scraping." },
  memes: { id: "memes", defaultEnabled: false, geoLevelsSupported: ["country", "global"], ttlMinutes: 60, priorWeight: 0.8, legalStatus: "scrape-risk", note: "Reddit meme subs + YouTube page scraping; third-party images." },
  linkedin: { id: "linkedin", defaultEnabled: false, geoLevelsSupported: ["country"], ttlMinutes: 60, priorWeight: 0.6, legalStatus: "scrape-risk", note: "LinkedIn posts via Google News index." },
};

export const ALL_SOURCE_IDS = Object.keys(SOURCE_REGISTRY) as TrendSourceId[];

/** Static prior weights, exactly the v1 `SOURCE_WEIGHT` values (plus calendar). */
export function priorWeights(): Record<TrendSourceId, number> {
  return Object.fromEntries(ALL_SOURCE_IDS.map((id) => [id, SOURCE_REGISTRY[id].priorWeight])) as Record<TrendSourceId, number>;
}

export interface EnabledSources {
  enabled: Set<TrendSourceId>;
  /** Unknown ids found in the env value, for a warning. */
  unknown: string[];
}

/** Parses `TREND_SOURCES_ENABLED` (pure: the env value is passed in). */
export function resolveEnabledSources(envValue: string | undefined): EnabledSources {
  const enabled = new Set<TrendSourceId>(ALL_SOURCE_IDS.filter((id) => SOURCE_REGISTRY[id].defaultEnabled));
  const unknown: string[] = [];
  for (const raw of (envValue ?? "").split(",")) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    if (token === "all") {
      for (const id of ALL_SOURCE_IDS) enabled.add(id);
      continue;
    }
    const remove = token.startsWith("-");
    const id = (remove ? token.slice(1) : token) as TrendSourceId;
    if (!(id in SOURCE_REGISTRY)) {
      unknown.push(token);
      continue;
    }
    if (remove) enabled.delete(id);
    else enabled.add(id);
  }
  return { enabled, unknown };
}

/** Why an enabled source still cannot run (missing key), or null when it can. Pure. */
export function sourceSkipReason(id: TrendSourceId, env: Record<string, string | undefined>): string | null {
  const entry = SOURCE_REGISTRY[id];
  if (entry.requiresEnv && !env[entry.requiresEnv]) return `needs ${entry.requiresEnv}`;
  return null;
}

const warned = new Set<string>();

/** One-time log for sources that were opted in despite legal risk. */
export function warnOptedInRisks(enabled: Set<TrendSourceId>, log: (msg: string) => void = console.warn) {
  for (const id of enabled) {
    const entry = SOURCE_REGISTRY[id];
    if (entry.defaultEnabled || warned.has(id)) continue;
    warned.add(id);
    log(
      entry.legalStatus === "approval-required"
        ? `[sitare/trends] ${id} is enabled but requires written approval from the platform for commercial use.`
        : `[sitare/trends] ${id} is enabled (${entry.legalStatus}): ${entry.note ?? "check the platform terms."}`,
    );
  }
}

export function sourceTtlMs(id: TrendSourceId): number {
  return SOURCE_REGISTRY[id].ttlMinutes * 60_000;
}
