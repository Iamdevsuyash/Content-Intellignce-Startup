/**
 * Instagram, directly: the Instagram API with Instagram Login (`graph.instagram.com`) for a
 * professional (Business or Creator) account.
 *
 *   Publishing  POST /{ig-user-id}/media (an image_url, or media_type=REELS + video_url) makes a
 *               container; GET /{container-id}?fields=status_code until FINISHED;
 *               POST /{ig-user-id}/media_publish?creation_id=… posts it.
 *   Insights    GET /{media-id}/insights?metric=…
 *   OAuth       authorize at instagram.com/oauth/authorize, code -> short-lived token
 *               (api.instagram.com/oauth/access_token) -> long-lived, 60 days
 *               (graph.instagram.com/access_token) -> refreshed (graph.instagram.com/refresh_access_token).
 *
 * Written to Meta's documentation. It has never been run against a live account, and using it with
 * anyone but the app's own testers needs Meta App Review (advanced access to the instagram_business_*
 * permissions) and a business-verified app. Instagram has no scheduling and no idempotency key, so a
 * scheduled post is refused and a step that may have taken effect is never retried blindly.
 */
import type { Platform } from "@/lib/types";
import { expiresWithin, parseCredentials, serializeCredentials, withPlatform, type InstagramCredentials } from "../credentials";
import { PublishProviderError, type MetaAppConfig, type PostInsights, type PublishAccount, type PublishProvider, type PublishRequest, type PublishResult, type ResolvedPublishConfig } from "../types";
import { FORM_HEADERS, formBody, http } from "./http";

export const INSTAGRAM_SCOPES = ["instagram_business_basic", "instagram_business_content_publish", "instagram_business_manage_insights"];
export const DEFAULT_GRAPH_VERSION = "v23.0";
const AUTHORIZE_URL = "https://www.instagram.com/oauth/authorize";
const SHORT_TOKEN_URL = "https://api.instagram.com/oauth/access_token";
const GRAPH = "https://graph.instagram.com";
/** A token is renewed once it has less than this left (Meta allows it from 24 hours of age until it expires). */
const REFRESH_MARGIN_MS = 10 * 24 * 3600_000;

/** How long to wait for Instagram to finish processing an upload. Mutable so tests need not sleep. */
export const containerPolling = { intervalMs: 3_000, maxWaitMs: 150_000 };

interface GraphError {
  error?: { message?: string; type?: string; code?: number; error_subcode?: number };
}

const base = (app: MetaAppConfig) => `${GRAPH}/${app.graphVersion}`;
const fail = (message: string, status?: number, retryable = false) => new PublishProviderError(message, "meta", status, retryable);

/** Turns a Graph error answer into an error: server faults and temporary errors are retryable, the rest are not. */
function graphFailure(what: string, status: number, body: GraphError, retryable = true): PublishProviderError {
  const e = body.error;
  if (e?.code === 190 || status === 401) return fail(`${what}: Instagram rejected the connection (the token expired or was revoked). Connect Instagram again in Settings.`, status);
  const temporary = status >= 500 || e?.code === 1 || e?.code === 2;
  return fail(`${what}: ${e?.message ?? `Instagram returned ${status}`}${e?.code ? ` (code ${e.code})` : ""}`, status, retryable && temporary);
}

/* ---------------------------------- OAuth ---------------------------------- */

export function buildInstagramAuthorizeUrl(app: MetaAppConfig, redirectUri: string, state: string): string {
  const q = new URLSearchParams({ client_id: app.appId, redirect_uri: redirectUri, response_type: "code", scope: INSTAGRAM_SCOPES.join(","), state });
  return `${AUTHORIZE_URL}?${q}`;
}

interface TokenAnswer {
  access_token?: string;
  expires_in?: number;
  user_id?: string | number;
  data?: { access_token?: string; user_id?: string | number }[];
}

/** The code arrives as `…#_` on some redirects; the suffix is not part of it. */
const cleanCode = (code: string) => code.replace(/#_$/, "");

/** Code -> short-lived token -> long-lived token, plus the account's id and handle. */
export async function exchangeInstagramCode(app: MetaAppConfig, redirectUri: string, code: string): Promise<InstagramCredentials> {
  const short = await http<TokenAnswer & GraphError>("meta", "Instagram sign-in", SHORT_TOKEN_URL, {
    method: "POST",
    headers: FORM_HEADERS,
    body: formBody({ client_id: app.appId, client_secret: app.appSecret, grant_type: "authorization_code", redirect_uri: redirectUri, code: cleanCode(code) }),
  });
  const first = short.body.data?.[0] ?? short.body;
  if (!short.ok || !first.access_token) throw graphFailure("Instagram sign-in", short.status, short.body, false);

  const longLived = await http<TokenAnswer & GraphError>("meta", "Instagram token exchange", `${GRAPH}/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: app.appSecret, access_token: first.access_token })}`);
  if (!longLived.ok || !longLived.body.access_token) throw graphFailure("Instagram token exchange", longLived.status, longLived.body, false);
  const accessToken = longLived.body.access_token;

  const me = await http<{ user_id?: string | number; id?: string | number; username?: string } & GraphError>("meta", "Instagram profile", `${base(app)}/me?${new URLSearchParams({ fields: "user_id,username", access_token: accessToken })}`);
  if (!me.ok) throw graphFailure("Instagram profile", me.status, me.body, false);
  const igUserId = String(me.body.user_id ?? me.body.id ?? first.user_id ?? "");
  if (!igUserId) throw fail("Instagram did not say which account was connected.");
  return { accessToken, expiresAt: new Date(Date.now() + (longLived.body.expires_in ?? 60 * 24 * 3600) * 1000).toISOString(), igUserId, username: me.body.username };
}

/** A fresh long-lived token for an existing one (valid at least 24 hours old, not yet expired). */
export async function refreshInstagramToken(accessToken: string): Promise<{ accessToken: string; expiresAt: string }> {
  const res = await http<TokenAnswer & GraphError>("meta", "Instagram token refresh", `${GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: accessToken })}`);
  if (!res.ok || !res.body.access_token) throw graphFailure("Instagram token refresh", res.status, res.body);
  return { accessToken: res.body.access_token, expiresAt: new Date(Date.now() + (res.body.expires_in ?? 60 * 24 * 3600) * 1000).toISOString() };
}

/* ---------------------------------- adapter ---------------------------------- */

function appOf(cfg: ResolvedPublishConfig): MetaAppConfig {
  if (!cfg.meta) throw fail("Instagram publishing is not configured (META_APP_ID and META_APP_SECRET).");
  return cfg.meta;
}

/** The workspace's Instagram tokens, renewed (and handed back for storing) when close to lapsing. */
async function credentialsFor(account: PublishAccount): Promise<InstagramCredentials> {
  const all = parseCredentials(account.profileKey, "meta");
  const creds = all.instagram;
  if (!creds) throw fail("Instagram is not connected for this business. Connect it in Settings first.");
  if (!expiresWithin(creds.expiresAt, REFRESH_MARGIN_MS)) return creds;
  try {
    const renewed: InstagramCredentials = { ...creds, ...(await refreshInstagramToken(creds.accessToken)) };
    await account.onCredentialsChanged?.(serializeCredentials(withPlatform(all, "instagram", renewed)));
    return renewed;
  } catch (err) {
    // Still valid for now: carry on with it and try to renew next time. Lapsed: it cannot be used.
    if (!expiresWithin(creds.expiresAt, 0)) return creds;
    throw err instanceof PublishProviderError && !err.retryable ? err : fail("The Instagram connection has expired. Connect Instagram again in Settings.");
  }
}

/** Container parameters for an image post or a Reel. */
export function buildContainerBody(req: PublishRequest, accessToken: string): Record<string, string> {
  return req.isVideo
    ? { media_type: "REELS", video_url: req.mediaUrl, caption: req.caption, share_to_feed: "true", access_token: accessToken }
    : { image_url: req.mediaUrl, caption: req.caption, access_token: accessToken };
}

async function waitForContainer(app: MetaAppConfig, containerId: string, accessToken: string): Promise<void> {
  const deadline = Date.now() + containerPolling.maxWaitMs;
  for (;;) {
    const res = await http<{ status_code?: string; status?: string } & GraphError>("meta", "Instagram upload status", `${base(app)}/${containerId}?${new URLSearchParams({ fields: "status_code,status", access_token: accessToken })}`);
    if (!res.ok) throw graphFailure("Instagram upload status", res.status, res.body);
    const code = res.body.status_code;
    if (code === "FINISHED" || code === "PUBLISHED") return;
    if (code === "ERROR" || code === "EXPIRED") throw fail(`Instagram could not process the file (${code}${res.body.status ? `: ${res.body.status}` : ""}). Check it is a public HTTPS link to a supported file.`);
    if (Date.now() + containerPolling.intervalMs > deadline) throw fail("Instagram is still processing the file. Try publishing again in a few minutes.");
    await new Promise((r) => setTimeout(r, containerPolling.intervalMs));
  }
}

export const metaPublishProvider: PublishProvider = {
  name: "meta",

  async publish(req: PublishRequest, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PublishResult> {
    if (req.platform !== "instagram") throw fail(`Direct Instagram publishing cannot post to ${req.platform}.`);
    if (req.scheduledFor) throw fail("Instagram does not allow scheduled posts through its API. Publish now, or use a scheduling provider (Ayrshare).");
    const app = appOf(cfg);
    const creds = await credentialsFor(account);

    const container = await http<{ id?: string } & GraphError>("meta", "Instagram upload", `${base(app)}/${creds.igUserId}/media`, { method: "POST", headers: FORM_HEADERS, body: formBody(buildContainerBody(req, creds.accessToken)) });
    if (!container.ok || !container.body.id) throw graphFailure("Instagram upload", container.status, container.body);
    await waitForContainer(app, container.body.id, creds.accessToken);

    // The step that posts. Not retried on a dropped connection: it may have gone through, and a second one would duplicate the post.
    const published = await http<{ id?: string } & GraphError>("meta", "Instagram publish", `${base(app)}/${creds.igUserId}/media_publish`, { method: "POST", headers: FORM_HEADERS, body: formBody({ creation_id: container.body.id, access_token: creds.accessToken }) }, false);
    if (!published.ok || !published.body.id) throw graphFailure("Instagram publish", published.status, published.body, false);

    const link = await http<{ permalink?: string } & GraphError>("meta", "Instagram permalink", `${base(app)}/${published.body.id}?${new URLSearchParams({ fields: "permalink", access_token: creds.accessToken })}`).catch(() => null);
    return { externalId: published.body.id, permalink: link?.ok ? (link.body.permalink ?? null) : null, status: "published" };
  },

  async fetchInsights(externalId: string, platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PostInsights | null> {
    if (platform !== "instagram") return null;
    const app = appOf(cfg);
    const creds = await credentialsFor(account);

    // Reels have an extra watch-time metric, and asking for a metric a media type lacks fails the whole call.
    const media = await http<{ media_product_type?: string; like_count?: number; comments_count?: number } & GraphError>("meta", "Instagram post", `${base(app)}/${externalId}?${new URLSearchParams({ fields: "media_product_type,like_count,comments_count", access_token: creds.accessToken })}`);
    if (media.status >= 500 || media.body.error?.code === 190) throw graphFailure("Instagram post", media.status, media.body);
    if (!media.ok) return null; // not available (yet)
    const metrics = ["reach", "views", "likes", "comments", "shares", "saved", ...(media.body.media_product_type === "REELS" ? ["ig_reels_avg_watch_time"] : [])];

    const res = await http<{ data?: { name?: string; values?: { value?: number }[]; total_value?: { value?: number } }[] } & GraphError>("meta", "Instagram insights", `${base(app)}/${externalId}/insights?${new URLSearchParams({ metric: metrics.join(","), access_token: creds.accessToken })}`);
    if (res.status >= 500 || res.status === 429 || res.body.error?.code === 190) throw graphFailure("Instagram insights", res.status, res.body);
    if (!res.ok) return null;

    const byName = new Map<string, number>();
    for (const m of res.body.data ?? []) {
      const v = m.values?.[0]?.value ?? m.total_value?.value;
      if (m.name && typeof v === "number" && Number.isFinite(v)) byName.set(m.name, v);
    }
    if (!byName.size) return null;
    const watchMs = byName.get("ig_reels_avg_watch_time");
    return {
      views: byName.get("views") ?? null,
      reach: byName.get("reach") ?? null,
      likes: byName.get("likes") ?? media.body.like_count ?? 0,
      comments: byName.get("comments") ?? media.body.comments_count ?? 0,
      shares: byName.get("shares") ?? 0,
      saves: byName.get("saved") ?? 0,
      avgWatchSec: watchMs != null ? Math.round(watchMs) / 1000 : null,
      updatedAt: new Date().toISOString(),
    };
  },
};
