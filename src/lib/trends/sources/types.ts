import type { TrendSignalInput, TrendSignalSource } from "@/lib/types";
import type { TopicQuery } from "../topics";

export interface SourceFetchContext {
  region: string;
  /** News queries derived from the industries of all workspaces. */
  topics: TopicQuery[];
  now: Date;
  fetch: typeof fetch;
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

export async function fetchOrThrow(fetchImpl: typeof fetch, source: string, url: string, init?: RequestInit): Promise<Response> {
  const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(15_000), headers: { "User-Agent": "SitareTrendFetcher/1.0", ...init?.headers } });
  if (res.status === 429) throw new SourceRateLimitedError(source);
  if (!res.ok) throw new Error(`${source} returned HTTP ${res.status}`);
  return res;
}
