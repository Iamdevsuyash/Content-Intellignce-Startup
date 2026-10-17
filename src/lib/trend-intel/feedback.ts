/**
 * Feedback on trends: what a workspace did with them (shown, dismissed, accepted, generated,
 * approved, published). Each row carries the share every source contributed, so reliability can
 * later credit the sources that produced trends people actually used.
 *
 * Human approval stays mandatory: nothing here publishes anything. `approved` / `published` are
 * only ever recorded after a person did it, by whatever screen does the approving.
 */
import "server-only";
import { getLearningStore, type FeedbackEvent, type FeedbackRow } from "./learning-store";
import { clusterKeyOf, contributionShares, isFeedbackEvent, recordFeedbackRows, toFeedbackRow } from "./observe";
import type { RankedTrend, TrendScanContent } from "./types";

export interface FeedbackItem {
  /** Trend id inside the scan (for shown / dismissed / accepted). */
  trendId?: string;
  /** Generation id (for approved / published; resolved through the post link). */
  generationId?: string;
  event: string;
  position?: number;
}

export interface LoggedFeedback {
  logged: number;
  skipped: number;
}

/** Logs a batch of events for a stored scan. Unknown trends / events are skipped, never errors. */
export async function logTrendFeedback(args: { workspaceId: string; userId: string | null; scanId: string; content: TrendScanContent; items: FeedbackItem[]; now?: number }): Promise<LoggedFeedback> {
  const now = args.now ?? Date.now();
  const byId = new Map<string, RankedTrend>(args.content.trends.map((t) => [t.id, t]));
  const rows: FeedbackRow[] = [];
  let skipped = 0;
  for (const item of args.items) {
    if (!isFeedbackEvent(item.event)) {
      skipped++;
      continue;
    }
    if (item.event === "approved" || item.event === "published") {
      // Those come from a generation, not from the trend list.
      const row = item.generationId ? await rowForGeneration(args.workspaceId, args.userId, item.generationId, item.event, now) : null;
      if (row) rows.push(row);
      else skipped++;
      continue;
    }
    const trend = item.trendId ? byId.get(item.trendId) : undefined;
    if (!trend) {
      skipped++;
      continue;
    }
    rows.push(toFeedbackRow({ workspaceId: args.workspaceId, scanId: args.scanId, trend, event: item.event, position: item.position, userId: args.userId, now }));
  }
  await recordFeedbackRows(rows);
  return { logged: rows.length, skipped };
}

async function rowForGeneration(workspaceId: string, userId: string | null, generationId: string, event: FeedbackEvent, now: number): Promise<FeedbackRow | null> {
  try {
    const store = await getLearningStore();
    const link = await store.getPostLinkByGeneration(workspaceId, generationId);
    if (!link) return null;
    if (event === "published") await store.updatePostLink(workspaceId, generationId, { publishedAt: new Date(now).toISOString() });
    return {
      workspaceId,
      scanId: link.scanId,
      clusterKey: link.clusterKey,
      trendId: link.trendId,
      event,
      contributingSources: link.contributingSources,
      generationId,
      userId: userId ?? undefined,
      createdAt: new Date(now).toISOString(),
    };
  } catch {
    return null;
  }
}

/** A generation started from a trend: log `generated` and link the post back to the trend. */
export async function recordTrendGeneration(args: { workspaceId: string; userId: string | null; scanId: string; trend: RankedTrend | undefined; trendId: string; title: string; generationId: string; now?: number }): Promise<void> {
  const now = args.now ?? Date.now();
  try {
    const shares = args.trend ? contributionShares(args.trend) : {};
    const clusterKey = clusterKeyOf(args.trend?.title ?? args.title);
    const store = await getLearningStore();
    await store.putPostLink({ workspaceId: args.workspaceId, generationId: args.generationId, scanId: args.scanId, clusterKey, trendId: args.trendId, contributingSources: shares, createdAt: new Date(now).toISOString() });
    await store.addFeedback([
      { workspaceId: args.workspaceId, scanId: args.scanId, clusterKey, trendId: args.trendId, event: "generated", contributingSources: shares, generationId: args.generationId, userId: args.userId ?? undefined, createdAt: new Date(now).toISOString() },
    ]);
  } catch (err) {
    console.warn("[sitare/trends] generation link not recorded:", err instanceof Error ? err.message : err);
  }
}

/** For screens that approve or publish a generation: records it if it came from a trend; otherwise a no-op. */
export async function recordGenerationEvent(workspaceId: string, userId: string | null, generationId: string, event: "approved" | "published", now = Date.now()): Promise<boolean> {
  const row = await rowForGeneration(workspaceId, userId, generationId, event, now);
  if (!row) return false;
  await recordFeedbackRows([row]);
  return true;
}

const RECENT_DAYS = 14;

/** Cluster keys this workspace dismissed or turned into a post in the last 14 days (not offered again). */
export async function recentKeysFor(workspaceId: string, now: number): Promise<Set<string>> {
  try {
    const rows = await (await getLearningStore()).listFeedback({ workspaceId, sinceMs: now - RECENT_DAYS * 86_400_000, events: ["dismissed", "generated", "approved", "published"] });
    return new Set(rows.map((r) => r.clusterKey));
  } catch {
    return new Set();
  }
}
