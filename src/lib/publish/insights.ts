/**
 * Reads how published posts are doing and feeds it back. For every published or scheduled
 * publication from the last 90 days it asks the provider for the post's numbers, turns them into a
 * `Post` (the same shape the analytics and recommendations use) and updates it each run. A
 * scheduled post that has gone live becomes published. Server only; run by `/api/cron/insights/sync`.
 *
 * A Post only exists once it has real numbers, so a post that was just published never drags the
 * averages down with zeros. Platforms keep insights for about 90 days, hence the window.
 */
import "server-only";
import { engagementRateOf, performanceScoreOf } from "@/lib/analytics/post-score";
import { mapWithConcurrency } from "@/lib/pipeline/concurrency";
import { decryptSecret } from "@/lib/crypto/secret-box";
import { getRepository } from "@/lib/data";
import { errorMessage } from "@/lib/errors";
import { inferCategory } from "@/lib/scoring/performance-score";
import type { Post, Publication, Workspace } from "@/lib/types";
import { fetchPostInsights, resolvePublishConfig, type PostInsights, type PublishAccount } from "./index";
import { hourIn } from "./service";

const WINDOW_DAYS = 90;
const CONCURRENCY = 4;

export interface InsightsSyncReport {
  /** Publications looked at. */
  checked: number;
  /** Posts created or refreshed with new numbers. */
  updated: number;
  /** Scheduled posts that turned out to be live now. */
  wentLive: number;
  /** No numbers yet (scheduled for later, or the platform has none yet). */
  waiting: number;
  failed: number;
  errors: string[];
  /** Mean absolute gap between the predicted and the actual score, over posts that had a prediction. */
  predictionError: { posts: number; meanAbsolute: number | null };
}

/** The Post a publication's numbers belong to. */
export function postFromInsights(pub: Publication, workspace: Workspace | null, isVideo: boolean, publishedAt: string, i: PostInsights): Omit<Post, "id" | "workspaceId"> & { externalId: string } {
  const reach = i.reach ?? i.views ?? 0;
  const counts = { reach, likes: i.likes, comments: i.comments, shares: i.shares, saves: i.saves };
  const title = pub.caption.split(/[.!?\n]/)[0].trim().slice(0, 120) || "Post";
  return {
    externalId: pub.externalId!,
    generationId: pub.generationId,
    title,
    caption: pub.caption,
    platform: pub.platform,
    format: isVideo ? "reel" : "image",
    category: inferCategory(`${title} ${pub.caption}`),
    thumbnailColor: workspace?.brand.colors[0] ?? "#6d5dfc",
    thumbnailEmoji: "✨",
    hashtags: pub.hashtags,
    publishedAt,
    hour: hourIn(workspace?.timezone, new Date(publishedAt)),
    reach,
    impressions: i.views ?? reach,
    likes: i.likes,
    comments: i.comments,
    shares: i.shares,
    saves: i.saves,
    ...(i.views != null ? { views: i.views } : {}),
    engagementRate: engagementRateOf(counts),
    performanceScore: performanceScoreOf(counts),
    hookStrength: 50,
    metricsUpdatedAt: i.updatedAt,
  };
}

export async function syncPublicationInsights({ now = new Date(), deadline }: { now?: Date; deadline?: number } = {}): Promise<InsightsSyncReport> {
  const report: InsightsSyncReport = { checked: 0, updated: 0, wentLive: 0, waiting: 0, failed: 0, errors: [], predictionError: { posts: 0, meanAbsolute: null } };
  const cfg = resolvePublishConfig();
  if (!cfg) return report;
  const repo = await getRepository();
  const due = (await repo.listPublicationsToSync(new Date(now.getTime() - WINDOW_DAYS * 24 * 3600_000))).filter(
    // A post scheduled for later is not live yet; one made by another provider cannot be read with this one.
    (p) => p.provider === cfg.provider && !(p.status === "scheduled" && p.scheduledFor && new Date(p.scheduledFor) > now),
  );

  const workspaces = new Map<string, Promise<Workspace | null>>();
  const accounts = new Map<string, Promise<PublishAccount>>();
  const workspaceOf = (id: string) => workspaces.get(id) ?? workspaces.set(id, repo.getWorkspace(id)).get(id)!;
  const accountOf = (id: string) =>
    accounts.get(id) ??
    accounts
      .set(
        id,
        repo.getSocialConnection(id, cfg.provider).then((c) => (c ? { profileKey: decryptSecret(c.secretEnc) } : {})),
      )
      .get(id)!;
  const errorsBy: number[] = [];

  await mapWithConcurrency(due, CONCURRENCY, async (pub) => {
    if (deadline && Date.now() > deadline) return;
    report.checked++;
    try {
      const insights = await fetchPostInsights(pub.externalId!, pub.platform, await accountOf(pub.workspaceId), cfg);
      if (!insights) {
        report.waiting++;
        return;
      }
      let publishedAt = pub.publishedAt;
      if (pub.status === "scheduled") {
        publishedAt = pub.scheduledFor ?? now.toISOString();
        await repo.updatePublication(pub.workspaceId, pub.id, { status: "published", publishedAt });
        report.wentLive++;
      }
      const asset = await repo.getAsset(pub.workspaceId, pub.assetId);
      const post = await repo.upsertPublishedPost(pub.workspaceId, postFromInsights(pub, await workspaceOf(pub.workspaceId), Boolean(asset?.mimeType.startsWith("video/")), publishedAt ?? pub.createdAt, insights));
      report.updated++;
      if (pub.predictedScore != null) {
        errorsBy.push(Math.abs(pub.predictedScore - post.performanceScore));
      }
    } catch (err) {
      report.failed++;
      report.errors.push(`${pub.platform} ${pub.externalId}: ${errorMessage(err).slice(0, 160)}`);
    }
  });

  if (errorsBy.length) report.predictionError = { posts: errorsBy.length, meanAbsolute: Math.round((errorsBy.reduce((s, v) => s + v, 0) / errorsBy.length) * 10) / 10 };
  return report;
}
