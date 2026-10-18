/**
 * Source health: per trend source, region and day, how often it answered, how fast and how much.
 * `foldRun` is pure; the fetcher stores the result through the repository. Shown by the debug
 * route (`GET /api/cron/trends/debug`).
 */
import type { SourceHealthDay } from "@/lib/types";

const MAX_SAMPLES = 200;

export type RunOutcome = "ok" | "empty" | "error";

export interface SourceRun {
  source: string;
  region: string;
  outcome: RunOutcome;
  latencyMs: number;
  itemCount: number;
  http429?: boolean;
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[idx];
}

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Folds one run into the day's row. */
export function foldRun(prev: SourceHealthDay | null, run: SourceRun, day: string): SourceHealthDay {
  const base: SourceHealthDay = prev ?? { source: run.source, region: run.region, day, attempts: 0, ok: 0, empty: 0, error: 0, http429: 0, latencySamples: [], p50Ms: 0, p95Ms: 0, itemCount: 0 };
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
    // A failed run says nothing about how much the source has.
    itemCount: run.outcome === "error" ? base.itemCount : run.itemCount,
  };
}

/** Per source over the given days: attempts, the share of ok / empty / error runs, 429s and the worst p95. */
export function summariseHealth(rows: SourceHealthDay[]) {
  const by = new Map<string, SourceHealthDay[]>();
  for (const r of rows) by.set(r.source, [...(by.get(r.source) ?? []), r]);
  return [...by.entries()]
    .map(([source, list]) => {
      const sum = (k: "attempts" | "ok" | "empty" | "error" | "http429") => list.reduce((s, r) => s + r[k], 0);
      const attempts = sum("attempts");
      const share = (n: number) => (attempts ? Math.round((n / attempts) * 100) / 100 : 0);
      return {
        source,
        regions: new Set(list.map((r) => r.region)).size,
        attempts,
        okRate: share(sum("ok")),
        emptyRate: share(sum("empty")),
        errorRate: share(sum("error")),
        http429: sum("http429"),
        p95Ms: Math.max(...list.map((r) => r.p95Ms)),
      };
    })
    .sort((a, b) => a.source.localeCompare(b.source));
}
