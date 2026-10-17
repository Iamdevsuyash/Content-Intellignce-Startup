/**
 * Observation and feedback logging. The pure parts (scrubbing, keys, contribution shares, row
 * builders) are unit-tested; the `record*` functions persist through the learning store and never
 * throw: logging must not be able to break a scan or a button click.
 *
 * Privacy (DPDP): no author, username or handle is ever stored. Titles are scrubbed of @mentions
 * and u/ names; signals have no author field to begin with.
 */
import { FEEDBACK_EVENTS, getLearningStore, type ClusterRow, type FeedbackEvent, type FeedbackRow, type ObservationRow } from "./learning-store";
import { hashId, normaliseTitle } from "./text";
import type { RankedTrend, SourceReport, TrendSignal, TrendSourceId } from "./types";

/** Reciprocal-rank-fusion constant (shared with rank v2). */
export const RRF_K = 60;

const HANDLE = /(^|[\s(])(@[\p{L}\p{N}_.]{2,}|u\/[\w-]{3,})/gu;

/** Removes @mentions and Reddit user names from public text. */
export function scrubHandles(text: string): string {
  return text.replace(HANDLE, "$1").replace(/\s{2,}/g, " ").trim();
}

/** Stable across scans: the same trend title gets the same key whichever source led the cluster. */
export function clusterKeyOf(title: string): string {
  return hashId(normaliseTitle(scrubHandles(title)));
}

export function toObservation(signal: TrendSignal, geoKey: string, now: number): ObservationRow {
  const m = signal.metrics;
  const volume = m.views ?? m.searches ?? m.posts;
  return {
    source: signal.source,
    geoKey,
    signalId: signal.id,
    kind: signal.kind,
    title: scrubHandles(signal.title).slice(0, 240),
    rawVolume: volume,
    sourceRank: signal.sourceRank ?? m.rank,
    intensity: m.intensity,
    observedAt: new Date(now).toISOString(),
  };
}

/**
 * How much each source contributed to a trend: reciprocal-rank share, `1 / (k + rank)` from the
 * best-placed signal of each source, normalised to sum to 1.
 */
export function contributionShares(trend: Pick<RankedTrend, "signals">, k = RRF_K): Record<string, number> {
  const best = new Map<TrendSourceId, number>();
  for (const s of trend.signals) {
    const rank = Math.max(1, s.sourceRank ?? s.metrics.rank ?? 1);
    best.set(s.source, Math.min(best.get(s.source) ?? Infinity, rank));
  }
  const raw = [...best].map(([source, rank]) => [source, 1 / (k + rank)] as const);
  const total = raw.reduce((a, [, v]) => a + v, 0);
  if (!total) return {};
  return Object.fromEntries(raw.map(([source, v]) => [source, Math.round((v / total) * 1e6) / 1e6]));
}

export function toClusterRow(trend: RankedTrend, workspaceId: string, scanId: string, now: number, safetyLabel?: string): ClusterRow {
  return {
    workspaceId,
    scanId,
    clusterKey: clusterKeyOf(trend.title),
    trendId: trend.id,
    title: scrubHandles(trend.title).slice(0, 240),
    kind: trend.kind,
    score: trend.score,
    momentum: trend.momentum,
    geoLevel: trend.locality.level,
    sources: trend.sources,
    safetyLabel,
    safe: trend.safety.safe,
    createdAt: new Date(now).toISOString(),
  };
}

export function toFeedbackRow(args: { workspaceId: string; scanId: string; trend: Pick<RankedTrend, "id" | "title" | "signals">; event: FeedbackEvent; position?: number; generationId?: string; userId?: string | null; now: number }): FeedbackRow {
  return {
    workspaceId: args.workspaceId,
    scanId: args.scanId,
    clusterKey: clusterKeyOf(args.trend.title),
    trendId: args.trend.id,
    event: args.event,
    position: args.position,
    contributingSources: contributionShares(args.trend),
    generationId: args.generationId,
    userId: args.userId ?? undefined,
    createdAt: new Date(args.now).toISOString(),
  };
}

export const isFeedbackEvent = (e: string): e is FeedbackEvent => (FEEDBACK_EVENTS as readonly string[]).includes(e);

/* ---------------------------------- persistence ---------------------------------- */

const warn = (what: string, err: unknown) => console.warn(`[sitare/trends] ${what} not recorded:`, err instanceof Error ? err.message : err);

/** Logs signals from sources that were really fetched this scan (cached answers are not new observations). */
export async function recordObservations(signals: TrendSignal[], reports: SourceReport[], now: number): Promise<number> {
  try {
    const fresh = new Set(reports.filter((r) => r.status === "ok" && !r.cached).map((r) => r.source));
    const rows = signals.filter((s) => fresh.has(s.source)).map((s) => toObservation(s, s.geoKey ?? "", now));
    await (await getLearningStore()).addObservations(rows);
    return rows.length;
  } catch (err) {
    warn("observations", err);
    return 0;
  }
}

export async function recordClusters(trends: RankedTrend[], workspaceId: string, scanId: string, now: number, labels: Record<string, string> = {}): Promise<void> {
  try {
    await (await getLearningStore()).addClusters(trends.map((t) => toClusterRow(t, workspaceId, scanId, now, labels[t.id])));
  } catch (err) {
    warn("clusters", err);
  }
}

export async function recordFeedbackRows(rows: FeedbackRow[]): Promise<void> {
  try {
    await (await getLearningStore()).addFeedback(rows);
  } catch (err) {
    warn("feedback", err);
  }
}
