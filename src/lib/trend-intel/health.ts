/**
 * Source health: per source and geography, per day — how often it answered, how fast, how much,
 * how fresh. The counters are pure data; `recordSourceRun` persists them through the store.
 * Never throws: health must not be able to fail a scan.
 */
import { getTrendStore, type HealthRow } from "./store";
import type { TrendSignal, TrendSourceId } from "./types";

const MAX_SAMPLES = 200;

export type RunOutcome = "ok" | "empty" | "error";

export interface SourceRun {
  source: TrendSourceId;
  geoKey: string;
  outcome: RunOutcome;
  latencyMs: number;
  itemCount: number;
  /** Age in hours of the newest item that has a date; undefined when none has one. */
  newestItemAgeH?: number;
  http429?: boolean;
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Age in hours of the newest dated signal (pure; `now` passed in). */
export function newestAgeHours(signals: Pick<TrendSignal, "publishedAt">[], now: number): number | undefined {
  const times = signals.map((s) => (s.publishedAt ? Date.parse(s.publishedAt) : NaN)).filter((t) => Number.isFinite(t));
  if (!times.length) return undefined;
  return Math.max(0, (now - Math.max(...times)) / 3_600_000);
}

/** Folds one run into a day's row. Pure. */
export function foldRun(prev: HealthRow | null, run: SourceRun, day: string): HealthRow {
  const base: HealthRow = prev ?? {
    source: run.source,
    geoKey: run.geoKey,
    day,
    attempts: 0,
    ok: 0,
    empty: 0,
    error: 0,
    http429: 0,
    latencySamples: [],
    p50Ms: 0,
    p95Ms: 0,
    itemCount: 0,
    newestItemAgeH: null,
  };
  const samples = [...base.latencySamples, Math.round(run.latencyMs)].slice(-MAX_SAMPLES);
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    ...base,
    attempts: base.attempts + 1,
    ok: base.ok + (run.outcome === "ok" ? 1 : 0),
    empty: base.empty + (run.outcome === "empty" ? 1 : 0),
    error: base.error + (run.outcome === "error" ? 1 : 0),
    http429: base.http429 + (run.http429 ? 1 : 0),
    latencySamples: samples,
    p50Ms: percentile(sorted, 0.5),
    p95Ms: percentile(sorted, 0.95),
    // Latest successful answer's size and freshness (a failed run says nothing about the content).
    itemCount: run.outcome === "error" ? base.itemCount : run.itemCount,
    newestItemAgeH: run.outcome === "error" ? base.newestItemAgeH : (run.newestItemAgeH ?? base.newestItemAgeH),
  };
}

export async function recordSourceRun(run: SourceRun, now = Date.now()): Promise<void> {
  try {
    const store = await getTrendStore();
    const day = utcDay(now);
    const prev = await store.getHealth(run.source, run.geoKey, day);
    await store.putHealth(foldRun(prev, run, day));
  } catch (err) {
    console.warn(`[sitare/trends] health not recorded for ${run.source}:`, err instanceof Error ? err.message : err);
  }
}
