/**
 * Daily account-level snapshots: once a day per workspace, the account's own reach, impressions,
 * engagement, followers and profile visits are read through the publishing provider and written to
 * `DailyMetric` (one row per workspace per UTC day, an idempotent upsert), because platforms only
 * keep account insights for about 90 days and a longer trend line cannot be rebuilt later.
 * Server only; run by `/api/cron/insights/sync` next to the per-post sync.
 *
 * A normal run asks for yesterday and today (so yesterday is final) and is safe to repeat every few
 * hours. Backfill mode asks for as many days as the provider has, never more than 90: a provider that
 * can only report "now" (Ayrshare) fills just today, and history then builds up day by day.
 * A workspace is written only if every one of its platforms was read, so a transient failure on one
 * platform cannot leave a day recorded with a partial total.
 */
import "server-only";
import { buildDailyMetrics, SNAPSHOT_MAX_DAYS, utcDate } from "@/lib/analytics/daily-metrics";
import { decryptSecret } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import { errorMessage } from "@/lib/errors";
import { mapWithConcurrency } from "@/lib/pipeline/concurrency";
import type { Workspace } from "@/lib/types";
import { fetchAccountInsights, resolvePublishConfig, type AccountDay } from "./index";

const CONCURRENCY = 4;
const NORMAL_DAYS = 2;

export interface SnapshotSyncOptions {
  now?: Date;
  /** Ask the provider for as much history as it has (up to `days`, at most 90). */
  backfill?: boolean;
  /** Days wanted in backfill mode; default and ceiling 90. Ignored otherwise. */
  days?: number;
  /** Only this workspace (a backfill after connecting an account). */
  workspaceId?: string;
  /** Epoch ms after which no new workspace is started. */
  deadline?: number;
}

export interface SnapshotSyncReport {
  backfill: boolean;
  requestedDays: number;
  /** Workspaces with a connected account that were looked at. */
  workspaces: number;
  /** `DailyMetric` rows written (created or refreshed). */
  written: number;
  /** Workspaces for which the provider had no numbers. */
  skipped: number;
  failed: number;
  errors: string[];
  /** Oldest and newest date written, or null when nothing was. */
  range: { from: string; to: string } | null;
}

export async function syncAccountSnapshots({ now = new Date(), backfill = false, days, workspaceId, deadline }: SnapshotSyncOptions = {}): Promise<SnapshotSyncReport> {
  const requestedDays = backfill ? Math.min(SNAPSHOT_MAX_DAYS, Math.max(1, Math.floor(days ?? SNAPSHOT_MAX_DAYS))) : NORMAL_DAYS;
  const report: SnapshotSyncReport = { backfill, requestedDays, workspaces: 0, written: 0, skipped: 0, failed: 0, errors: [], range: null };
  const cfg = resolvePublishConfig();
  if (!cfg) return report;
  const repo = await getRepository();
  const today = utcDate(now);

  // Workspaces with their own connection, plus any that published through this provider (on a shared key).
  const published = new Set((await repo.listPublicationsToSync(new Date(now.getTime() - SNAPSHOT_MAX_DAYS * 24 * 3600_000))).filter((p) => p.provider === cfg.provider).map((p) => p.workspaceId));
  const candidates = (await repo.listAllWorkspaces()).filter((w) => !workspaceId || w.id === workspaceId);

  const snapshot = async (workspace: Workspace) => {
    const connection = await repo.getSocialConnection(workspace.id, cfg.provider);
    if (!connection && !published.has(workspace.id)) return;
    if (deadline && Date.now() > deadline) return;
    report.workspaces++;
    try {
      const account = connection ? { profileKey: decryptSecret(connection.secretEnc) } : {};
      const perPlatform: AccountDay[][] = [];
      for (const platform of workspace.platforms) {
        const got = await fetchAccountInsights(platform, account, { days: requestedDays, today }, cfg);
        if (got?.length) perPlatform.push(got);
      }
      if (!perPlatform.length) {
        report.skipped++;
        return;
      }
      const [existing, posts] = await Promise.all([repo.listMetrics(workspace.id), repo.listPosts(workspace.id)]);
      const postCounts = new Map<string, number>();
      for (const p of posts) postCounts.set(p.publishedAt.slice(0, 10), (postCounts.get(p.publishedAt.slice(0, 10)) ?? 0) + 1);
      const rows = buildDailyMetrics({ perPlatform, existing, postCounts, today });
      if (!rows.length) {
        report.skipped++;
        return;
      }
      report.written += await repo.upsertDailyMetrics(workspace.id, rows);
      const dates = rows.map((r) => r.date).sort();
      report.range = { from: report.range ? (dates[0] < report.range.from ? dates[0] : report.range.from) : dates[0], to: report.range ? (dates[dates.length - 1] > report.range.to ? dates[dates.length - 1] : report.range.to) : dates[dates.length - 1] };
    } catch (err) {
      report.failed++;
      report.errors.push(`${workspace.id}: ${errorMessage(err).slice(0, 160)}`);
    }
  };

  await mapWithConcurrency(candidates, CONCURRENCY, snapshot);
  return report;
}
