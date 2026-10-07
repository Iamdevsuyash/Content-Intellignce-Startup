/**
 * Runs every trend source in parallel with a per-source time budget. A broken or blocked source
 * never fails the scan: it shows up in the report with its error, and the others still count.
 */
import { googleNewsSource, googleSuggestSource, googleTrendsSource } from "./sources/google";
import { instagramSource } from "./sources/instagram";
import { linkedinSource } from "./sources/linkedin";
import { localConditionsSource } from "./sources/local-conditions";
import { memesSource } from "./sources/memes";
import { redditSource } from "./sources/reddit";
import { xSource } from "./sources/x";
import { youtubeShortsSource } from "./sources/youtube";
import type { SourceReport, TrendQuery, TrendSignal, TrendSource, TrendSourceId } from "./types";

export const TREND_SOURCES: TrendSource[] = [
  googleTrendsSource,
  googleNewsSource,
  googleSuggestSource,
  xSource,
  youtubeShortsSource,
  instagramSource,
  redditSource,
  memesSource,
  linkedinSource,
  localConditionsSource,
];

export interface CollectOptions {
  /** Only these sources (default: all). */
  sources?: TrendSourceId[];
  /** Per-source budget in ms (default 30 s). */
  timeoutMs?: number;
}

export interface CollectResult {
  signals: TrendSignal[];
  reports: SourceReport[];
}

export async function collectSignals(query: TrendQuery, opts: CollectOptions = {}): Promise<CollectResult> {
  const selected = TREND_SOURCES.filter((s) => !opts.sources || opts.sources.includes(s.id));
  const results = await Promise.all(
    selected.map(async (source): Promise<{ signals: TrendSignal[]; report: SourceReport }> => {
      const started = Date.now();
      const timeout = AbortSignal.timeout(opts.timeoutMs ?? 30_000);
      const signal = query.signal ? AbortSignal.any([query.signal, timeout]) : timeout;
      try {
        const { signals, via } = await source.fetch({ ...query, signal });
        const clean = signals.filter((s) => s.title.trim().length > 1);
        return {
          signals: clean,
          report: { source: source.id, label: source.label, status: clean.length ? "ok" : "empty", count: clean.length, latencyMs: Date.now() - started, via },
        };
      } catch (err) {
        const message = timeout.aborted ? "timed out" : err instanceof Error ? err.message : String(err);
        console.warn(`[sitare/trends] ${source.id} failed: ${message}`);
        return { signals: [], report: { source: source.id, label: source.label, status: "error", count: 0, latencyMs: Date.now() - started, error: message.slice(0, 200) } };
      }
    }),
  );
  return { signals: results.flatMap((r) => r.signals), reports: results.map((r) => r.report) };
}
