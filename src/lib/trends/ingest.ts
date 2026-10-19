import "server-only";
import { getRepository } from "@/lib/data";
import type { Repository } from "@/lib/data";
import type { TrendSignal, TrendSignalInput } from "@/lib/types";
import { mergeEvents } from "./events";
import { foldRun, utcDay, type SourceRun } from "./health";
import type { TrendPlace } from "./location/types";
import { DUPLICATE_SIMILARITY, keySimilarity } from "./normalise";
import { defaultCountry, placeOf, regionsForWorkspace } from "./regions";
import { SourceRateLimitedError, TREND_SOURCES, type TrendSource } from "./sources";
import { topicQueries } from "./topics";

/** Signals not seen for this long are deleted (upcoming calendar events are kept). */
export const RETENTION_DAYS = 14;
/** Window for matching new signals against stored ones when de-duplicating. */
export const DEDUPE_WINDOW_DAYS = 7;
/** Time sources may spend fetching; leaves headroom for storing and pruning under the route's 60 s maxDuration. */
export const FETCH_BUDGET_MS = 40_000;

const DAY = 86_400_000;

export interface FetchSourceReport {
  source: string;
  region: string;
  status: "ok" | "skipped" | "rate_limited" | "error";
  fetched?: number;
  created?: number;
  updated?: number;
  error?: string;
}

export interface FetchReport {
  startedAt: string;
  regions: string[];
  sources: FetchSourceReport[];
  pruned: number;
}

export interface RunTrendFetchOptions {
  now?: Date;
  sources?: TrendSource[];
  fetchImpl?: typeof fetch;
  budgetMs?: number;
}

/**
 * One fetch cycle: poll every enabled source for every region Sitare's workspaces are in (country,
 * states, and the cities of their service areas), de-duplicate, store, and prune old signals. One
 * failing source never stops the others; each fetch is counted in the source's daily health.
 */
export async function runTrendFetch(opts: RunTrendFetchOptions = {}): Promise<FetchReport> {
  const now = opts.now ?? new Date();
  const deadline = Date.now() + (opts.budgetMs ?? FETCH_BUDGET_MS);
  const repo = await getRepository();
  const workspaces = await repo.listAllWorkspaces();
  const areas = new Map((await repo.listWorkspaceLocations()).map((l) => [l.workspaceId, l]));
  const regions = [...new Set([defaultCountry(), ...workspaces.flatMap((w) => regionsForWorkspace(w, areas.get(w.id)))])].sort();
  const places = new Map<string, TrendPlace>();
  for (const w of workspaces) {
    const place = placeOf(w, areas.get(w.id));
    if (place && !places.has(place.key)) places.set(place.key, place);
  }
  const topics = topicQueries(workspaces, areas);
  const localEvents = mergeEvents(await repo.listLocalEvents());
  const recent = await repo.listTrendSignals({ seenSince: new Date(now.getTime() - DEDUPE_WINDOW_DAYS * DAY) });
  const report: FetchReport = { startedAt: now.toISOString(), regions, sources: [], pruned: 0 };

  for (const source of (opts.sources ?? TREND_SOURCES).filter((s) => s.enabled())) {
    for (const region of regions.filter(source.supports)) {
      const stored = recent.filter((s) => s.source === source.id && s.region === region);
      if (source.minIntervalHours > 0 && fetchedWithin(stored, now, source.minIntervalHours)) {
        report.sources.push({ source: source.id, region, status: "skipped" });
        continue;
      }
      if (Date.now() >= deadline) {
        report.sources.push({ source: source.id, region, status: "skipped", error: "fetch time budget used up" });
        continue;
      }
      const started = Date.now();
      try {
        const raw = await source.fetch({ region, topics, place: places.get(region), localEvents, now, fetch: opts.fetchImpl ?? fetch, deadline });
        const latencyMs = Date.now() - started;
        const signals = dedupeSignals(raw, stored);
        const { created, updated } = await repo.recordTrendSignals(signals, now);
        report.sources.push({ source: source.id, region, status: "ok", fetched: raw.length, created, updated });
        await recordHealth(repo, { source: source.id, region, outcome: raw.length ? "ok" : "empty", latencyMs, itemCount: raw.length }, now);
      } catch (err) {
        const rateLimited = err instanceof SourceRateLimitedError;
        report.sources.push({ source: source.id, region, status: rateLimited ? "rate_limited" : "error", error: err instanceof Error ? err.message : String(err) });
        await recordHealth(repo, { source: source.id, region, outcome: "error", latencyMs: Date.now() - started, itemCount: 0, http429: rateLimited }, now);
        if (rateLimited) break;
      }
    }
  }

  report.pruned = await repo.pruneTrendSignals(new Date(now.getTime() - RETENTION_DAYS * DAY));
  console.info("[sitare/trends] fetch", JSON.stringify(report.sources));
  return report;
}

/** Health must never fail a fetch run. */
async function recordHealth(repo: Repository, run: SourceRun, now: Date) {
  try {
    const day = utcDay(now.getTime());
    await repo.saveSourceHealth(foldRun(await repo.getSourceHealth(run.source, run.region, day), run, day));
  } catch (err) {
    console.warn(`[sitare/trends] health not recorded for ${run.source}:`, err instanceof Error ? err.message : err);
  }
}

function fetchedWithin(stored: TrendSignal[], now: Date, hours: number) {
  return stored.some((s) => now.getTime() - Date.parse(s.lastSeenAt) < hours * 3_600_000);
}

/**
 * Collapses near-duplicates within a batch, and maps a new signal onto a stored one from the same
 * source and region when their keys are similar enough, so it updates that row instead of adding one.
 */
export function dedupeSignals(incoming: TrendSignalInput[], stored: Pick<TrendSignal, "key">[]): TrendSignalInput[] {
  const out: TrendSignalInput[] = [];
  for (const signal of incoming) {
    if (!signal.key) continue;
    const twin = out.find((s) => s.region === signal.region && keySimilarity(s.key, signal.key) >= DUPLICATE_SIMILARITY);
    if (twin) {
      twin.traffic = Math.max(twin.traffic, signal.traffic);
      const urls = new Set(twin.newsItems.map((n) => n.url));
      twin.newsItems.push(...signal.newsItems.filter((n) => !urls.has(n.url)).slice(0, Math.max(0, 5 - twin.newsItems.length)));
      continue;
    }
    const existing = stored.find((s) => s.key === signal.key) ?? stored.find((s) => keySimilarity(s.key, signal.key) >= DUPLICATE_SIMILARITY);
    out.push({ ...signal, key: existing?.key ?? signal.key, newsItems: [...signal.newsItems] });
  }
  return out;
}
