/**
 * Runs every enabled trend source in parallel with a per-source time budget. A broken, blocked or
 * disabled source never fails the scan: it shows up in the report (`error` / `skipped`) and the
 * others still count.
 *
 * Around each source: registry gate (legal opt-in, missing key) → shared cache with single-flight
 * → annotate signals with geography → health counters.
 */
import { cacheGeoKey, geoKeyForLocality, toGeoLevel } from "./geo";
import { newestAgeHours, recordSourceRun, utcDay } from "./health";
import { ScrapeError } from "./http";
import { resolveEnabledSources, SOURCE_REGISTRY, sourceSkipReason, sourceTtlMs, warnOptedInRisks } from "./registry";
import { cachedSourceFetch, queryHash } from "./source-cache";
import { googleNewsSource, googleSuggestSource, googleTrendsSource } from "./sources/google";
import { calendarSource } from "./sources/calendar";
import { instagramSource } from "./sources/instagram";
import { linkedinSource } from "./sources/linkedin";
import { localConditionsSource } from "./sources/local-conditions";
import { memesSource } from "./sources/memes";
import { redditSource } from "./sources/reddit";
import { xSource } from "./sources/x";
import { youtubeShortsSource } from "./sources/youtube";
import type { SourceFetchResult, SourceReport, TrendQuery, TrendSignal, TrendSource, TrendSourceId } from "./types";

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
  calendarSource,
];

export interface CollectOptions {
  /** Only these sources (default: every enabled one). Still subject to the registry gate. */
  sources?: TrendSourceId[];
  /** Per-source budget in ms (default 30 s). */
  timeoutMs?: number;
  /** Override `TREND_SOURCES_ENABLED` (tests, CLI). */
  enabledEnv?: string;
  /** Skip the shared cache (CLI `--fresh`). */
  noCache?: boolean;
}

export interface CollectResult {
  signals: TrendSignal[];
  reports: SourceReport[];
}

function annotate(signals: TrendSignal[], q: TrendQuery): TrendSignal[] {
  const lang = q.location.hl.split("-")[0];
  return signals.map((s, i) => ({
    ...s,
    geoLevel: s.geoLevel ?? toGeoLevel(s.locality.level),
    geoKey: s.geoKey ?? geoKeyForLocality(s.locality.level, q.location),
    lang: s.lang ?? s.language ?? lang,
    sourceRank: s.sourceRank ?? s.metrics.rank ?? i + 1,
  }));
}

export async function collectSignals(query: TrendQuery, opts: CollectOptions = {}): Promise<CollectResult> {
  const { enabled, unknown } = resolveEnabledSources(opts.enabledEnv ?? process.env.TREND_SOURCES_ENABLED);
  if (unknown.length) console.warn(`[sitare/trends] TREND_SOURCES_ENABLED has unknown ids: ${unknown.join(", ")}`);
  warnOptedInRisks(enabled);

  const selected = TREND_SOURCES.filter((s) => !opts.sources || opts.sources.includes(s.id));
  const now = query.now ?? Date.now();
  const hash = queryHash([query.industry, query.keywords, query.seedHashtags, query.subreddits, query.limit]);
  // Momentum of calendar events changes with the date, so its cache entry is per day.
  const calendarHash = queryHash([hash, utcDay(now)]);
  const lang = query.location.hl.split("-")[0];

  const results = await Promise.all(
    selected.map(async (source): Promise<{ signals: TrendSignal[]; report: SourceReport }> => {
      const base = { source: source.id, label: source.label, count: 0, latencyMs: 0 };
      if (!enabled.has(source.id)) {
        const entry = SOURCE_REGISTRY[source.id];
        return { signals: [], report: { ...base, status: "skipped", note: `off by default (${entry.legalStatus}); set TREND_SOURCES_ENABLED=${source.id} to opt in` } };
      }
      const missing = sourceSkipReason(source.id, process.env);
      if (missing) return { signals: [], report: { ...base, status: "skipped", note: missing } };

      const started = Date.now();
      const timeout = AbortSignal.timeout(opts.timeoutMs ?? 30_000);
      const signal = query.signal ? AbortSignal.any([query.signal, timeout]) : timeout;
      const geoKey = cacheGeoKey(source.id, query.location);
      const run = () => source.fetch({ ...query, now, signal });
      try {
        const { value, cached } = opts.noCache
          ? { value: await run(), cached: false }
          : await cachedSourceFetch<SourceFetchResult>({ source: source.id, geoKey, lang, queryHash: source.id === "calendar" ? calendarHash : hash }, sourceTtlMs(source.id), run, {
              signal,
              shouldStore: (v) => v.signals.length > 0,
            });
        const clean = annotate(value.signals.filter((s) => s.title.trim().length > 1), query);
        const latencyMs = Date.now() - started;
        const status = clean.length ? "ok" : "empty";
        if (!cached) await recordSourceRun({ source: source.id, geoKey, outcome: status, latencyMs, itemCount: clean.length, newestItemAgeH: newestAgeHours(clean, Date.now()) });
        return { signals: clean, report: { ...base, status, count: clean.length, latencyMs, via: value.via, cached } };
      } catch (err) {
        const message = timeout.aborted ? "timed out" : err instanceof Error ? err.message : String(err);
        console.warn(`[sitare/trends] ${source.id} failed: ${message}`);
        const latencyMs = Date.now() - started;
        await recordSourceRun({ source: source.id, geoKey, outcome: "error", latencyMs, itemCount: 0, http429: err instanceof ScrapeError && err.status === 429 });
        return { signals: [], report: { ...base, status: "error", latencyMs, error: message.slice(0, 200) } };
      }
    }),
  );
  return { signals: results.flatMap((r) => r.signals), reports: results.map((r) => r.report) };
}
