/**
 * Ayrshare (https://www.ayrshare.com/docs): one API that posts to Instagram, YouTube, Facebook and
 * more, and reports each post's analytics. `POST /post` with the platform, caption and media URL;
 * `POST /analytics/post` with the post id. A workspace with its own Profile Key (Ayrshare Business
 * plan) posts to its own linked accounts; without one, posts go to the account the API key belongs to.
 *
 * Written to the documented contract; verify against a real account before relying on it (the
 * analytics unit for Reels watch time is not documented, so it is not used).
 */
import type { Platform } from "@/lib/types";
import { PublishProviderError, type AccountDay, type AccountInsightsOptions, type PostInsights, type PublishAccount, type PublishProvider, type PublishRequest, type PublishResult, type ResolvedPublishConfig } from "../types";

export const DEFAULT_AYRSHARE_URL = "https://api.ayrshare.com/api";
const TIMEOUT_MS = 60_000;

interface AyrshareError {
  code?: number;
  message?: string;
  platform?: string;
}
interface AyrsharePost {
  status?: string;
  id?: string;
  postIds?: { id?: string; postUrl?: string; platform?: string; status?: string }[];
  errors?: AyrshareError[];
}

function headers(cfg: ResolvedPublishConfig, account: PublishAccount): Record<string, string> {
  return { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${cfg.apiKey}`, ...(account.profileKey ? { "profile-key": account.profileKey } : {}) };
}

/** Ayrshare wants `YYYY-MM-DDThh:mm:ssZ`, no milliseconds. */
export function formatScheduleDate(iso: string): string {
  return new Date(iso).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function buildPostBody(req: PublishRequest): Record<string, unknown> {
  return {
    post: req.caption,
    platforms: [req.platform],
    mediaUrls: [req.mediaUrl],
    isVideo: req.isVideo,
    idempotencyKey: req.idempotencyKey,
    ...(req.scheduledFor ? { scheduleDate: formatScheduleDate(req.scheduledFor) } : {}),
    ...(req.platform === "youtube" ? { youTubeOptions: { title: (req.title ?? "").slice(0, 100) || "New video" } } : {}),
  };
}

async function call<T>(url: string, init: RequestInit, signal?: AbortSignal): Promise<{ status: number; body: T }> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: signal ?? AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    throw new PublishProviderError(`Ayrshare could not be reached: ${err instanceof Error ? err.message : String(err)}`, "ayrshare", undefined, true);
  }
  const text = await res.text();
  let body: unknown = {};
  try {
    body = JSON.parse(text);
  } catch {
    if (res.ok) throw new PublishProviderError("Ayrshare returned a response that is not JSON.", "ayrshare", res.status, true);
  }
  return { status: res.status, body: body as T };
}

export const ayrsharePublishProvider: PublishProvider = {
  name: "ayrshare",

  async publish(req: PublishRequest, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PublishResult> {
    const { status, body } = await call<AyrsharePost & { posts?: AyrsharePost[] }>(`${cfg.baseUrl ?? DEFAULT_AYRSHARE_URL}/post`, { method: "POST", headers: headers(cfg, account), body: JSON.stringify(buildPostBody(req)) });
    // With a Profile Key the answer is wrapped in `posts[]`.
    const post: AyrsharePost = body.posts?.[0] ?? body;
    const errors = [...(post.errors ?? []), ...(body.errors ?? [])];
    if (status >= 400 || post.status === "error" || errors.length) {
      const first = errors[0];
      const reason = first?.message ?? (status === 401 || status === 403 ? "Ayrshare rejected the API key." : `Ayrshare returned ${status}`);
      throw new PublishProviderError(`${first?.platform ? `${first.platform}: ` : ""}${reason}${first?.code ? ` (code ${first.code})` : ""}`, "ayrshare", status, status >= 500 || status === 429);
    }
    if (!post.id) throw new PublishProviderError("Ayrshare did not return a post id.", "ayrshare", status, true);
    const live = post.postIds?.find((p) => p.platform === req.platform) ?? post.postIds?.[0];
    return { externalId: post.id, permalink: live?.postUrl ?? null, status: post.status === "scheduled" || req.scheduledFor ? "scheduled" : "published" };
  },

  async fetchInsights(externalId: string, platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PostInsights | null> {
    const { status, body } = await call<Record<string, unknown> & { status?: string }>(`${cfg.baseUrl ?? DEFAULT_AYRSHARE_URL}/analytics/post`, {
      method: "POST",
      headers: headers(cfg, account),
      body: JSON.stringify({ id: externalId, platforms: [platform] }),
    });
    if (status >= 500 || status === 429) throw new PublishProviderError(`Ayrshare analytics returned ${status}`, "ayrshare", status, true);
    if (status >= 400) return null; // not available (yet)
    const block = body[platform] as { analytics?: Record<string, number | undefined>; lastUpdated?: string } | undefined;
    const a = block?.analytics;
    if (!a) return null;
    const n = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const views = platform === "youtube" ? n(a.views) : (n(a.viewsCount) ?? n(a.playsCount));
    return {
      views,
      reach: n(a.reachCount),
      likes: n(platform === "youtube" ? a.likes : a.likeCount) ?? 0,
      comments: n(platform === "youtube" ? a.comments : a.commentsCount) ?? 0,
      shares: n(a.sharesCount) ?? 0,
      saves: n(a.savedCount) ?? 0,
      avgWatchSec: platform === "youtube" ? n(a.averageViewDuration) : null,
      updatedAt: block?.lastUpdated ?? new Date().toISOString(),
    };
  },

  /**
   * `POST /analytics/social`: the account's numbers as they are now. It is a snapshot, not a
   * history, so this returns only today (a backfill gets one day from this provider; the snapshots
   * then build up day by day). Field names follow the documented per-platform analytics and are
   * unverified against a live account: anything missing is null and a platform with none returns null.
   */
  async fetchAccountInsights(platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount, opts: AccountInsightsOptions): Promise<AccountDay[] | null> {
    const { status, body } = await call<Record<string, unknown>>(`${cfg.baseUrl ?? DEFAULT_AYRSHARE_URL}/analytics/social`, {
      method: "POST",
      headers: headers(cfg, account),
      body: JSON.stringify({ platforms: [platform] }),
    });
    if (status >= 500 || status === 429) throw new PublishProviderError(`Ayrshare account analytics returned ${status}`, "ayrshare", status, true);
    if (status >= 400) return null; // not linked or not available
    const a = (body[platform] as { analytics?: Record<string, number | undefined> } | undefined)?.analytics;
    if (!a) return null;
    const n = (v: number | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    const parts = [n(a.likeCount), n(a.commentsCount), n(a.sharesCount), n(a.savedCount)].filter((v): v is number => v != null);
    const day: AccountDay = {
      date: opts.today,
      reach: n(a.reachCount),
      impressions: n(a.impressionsCount) ?? n(a.viewsCount),
      engagement: parts.length ? parts.reduce((s, v) => s + v, 0) : null,
      followers: n(a.followersCount) ?? n(a.subscribers),
      profileVisits: n(a.profileViewsCount),
    };
    return Object.values(day).slice(1).every((v) => v === null) ? null : [day];
  },
};
