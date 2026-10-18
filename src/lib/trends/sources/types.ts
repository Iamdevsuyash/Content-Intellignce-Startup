import type { LocalEvent, TrendSignalInput, TrendSignalSource } from "@/lib/types";
import type { TrendPlace } from "../location/types";
import type { TopicQuery } from "../topics";

export interface SourceFetchContext {
  region: string;
  /** News queries derived from the industries of all workspaces. */
  topics: TopicQuery[];
  /** For a city region (`IN-MH:pune`): the city, its coordinates when known and its customers' languages. */
  place?: TrendPlace;
  /** The festival calendar: bundled events plus LocalEvent rows (the bundled ones when omitted). */
  localEvents?: LocalEvent[];
  now: Date;
  fetch: typeof fetch;
  /** Epoch ms. Sources that make several requests stop starting new ones once they would run past it. */
  deadline: number;
}

/**
 * A free trend source. Each source lives behind this interface so adding or replacing one
 * (YouTube mostPopular, Wikimedia pageviews, RSSHub…) is a new file in this folder.
 */
export interface TrendSource {
  id: TrendSignalSource;
  /** Minimum hours between fetches for one region; 0 = every run. */
  minIntervalHours: number;
  enabled(): boolean;
  supports(region: string): boolean;
  fetch(ctx: SourceFetchContext): Promise<TrendSignalInput[]>;
}

/** The source asked us to back off (HTTP 429). The fetcher skips its remaining regions this run. */
export class SourceRateLimitedError extends Error {
  constructor(source: string) {
    super(`${source} rate limited (HTTP 429)`);
  }
}

/** Per-request timeout used by fetchOrThrow. */
export const SOURCE_REQUEST_TIMEOUT_MS = 15_000;

export async function fetchOrThrow(fetchImpl: typeof fetch, source: string, url: string, init?: RequestInit): Promise<Response> {
  const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(SOURCE_REQUEST_TIMEOUT_MS), headers: { "User-Agent": "SitareTrendFetcher/1.0", ...init?.headers } });
  if (res.status === 429) throw new SourceRateLimitedError(source);
  if (!res.ok) throw new Error(`${source} returned HTTP ${res.status}`);
  return res;
}
