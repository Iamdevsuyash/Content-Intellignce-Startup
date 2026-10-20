/**
 * YouTube, directly: the YouTube Data API v3 for Shorts and the YouTube Analytics API for numbers.
 *
 *   Publishing  videos.insert with the resumable protocol: POST …/upload/youtube/v3/videos?uploadType=resumable
 *               (metadata as JSON) answers with a session URL in `Location`; PUT the bytes to it. A
 *               dropped upload asks the session how far it got (an empty PUT with a `Content-Range` of
 *               "bytes star-slash-total", answered 308 with a `Range`) and continues. A vertical video of 3 minutes or less is a Short; `#Shorts`
 *               is added to the description. A scheduled post is uploaded private with `status.publishAt`.
 *   Insights    videos.list (statistics, status) for views, likes and comments; youtubeanalytics reports for
 *               shares and average view duration (about two days behind, so optional).
 *   OAuth       accounts.google.com consent (offline access) -> code exchange at oauth2.googleapis.com/token
 *               -> access tokens refreshed from the refresh token.
 *
 * Written to Google's documentation. It has never been run against a live channel. Using it for
 * channels other than the Google Cloud project's own test users needs OAuth app verification for the
 * sensitive youtube.upload and yt-analytics scopes, and uploads from an unaudited API project are
 * locked to private until Google's API compliance audit. videos.insert costs 1,600 quota units of the
 * default 10,000 a day (about six uploads a day).
 */
import type { Platform } from "@/lib/types";
import { expiresWithin, parseCredentials, serializeCredentials, withPlatform, type YouTubeCredentials } from "../credentials";
import { PublishProviderError, type GoogleAppConfig, type PostInsights, type PublishAccount, type PublishProvider, type PublishRequest, type PublishResult, type ResolvedPublishConfig } from "../types";
import { FORM_HEADERS, formBody, http, TIMEOUT_MS } from "./http";

export const YOUTUBE_SCOPES = ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"];
const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DATA_API = "https://www.googleapis.com/youtube/v3";
const UPLOAD_URL = "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status";
const ANALYTICS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";
const UPLOAD_ATTEMPTS = 3;
/** Renew an access token this long before it lapses. */
const REFRESH_MARGIN_MS = 60_000;

interface GoogleError {
  error?: string | { message?: string; code?: number; errors?: { reason?: string }[] };
  error_description?: string;
}

const fail = (message: string, status?: number, retryable = false) => new PublishProviderError(message, "youtube", status, retryable);

function googleFailure(what: string, status: number, body: GoogleError, retryable = true): PublishProviderError {
  const e = body.error;
  const message = (typeof e === "string" ? (body.error_description ?? e) : e?.message) ?? `Google returned ${status}`;
  if (e === "invalid_grant" || status === 401) return fail(`${what}: YouTube rejected the connection (access was revoked or expired). Connect YouTube again in Settings.`, status);
  const reason = typeof e === "object" ? e?.errors?.[0]?.reason : undefined;
  if (reason === "quotaExceeded" || reason === "uploadLimitExceeded") return fail(`${what}: ${message}`, status);
  return fail(`${what}: ${message}`, status, retryable && (status >= 500 || status === 429));
}

/* ---------------------------------- OAuth ---------------------------------- */

export function buildYouTubeAuthorizeUrl(app: GoogleAppConfig, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_id: app.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: YOUTUBE_SCOPES.join(" "),
    // Offline access plus a forced consent screen is what makes Google return a refresh token.
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `${AUTHORIZE_URL}?${q}`;
}

interface TokenAnswer extends GoogleError {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

/** Code -> tokens, plus the channel's id and title. */
export async function exchangeYouTubeCode(app: GoogleAppConfig, redirectUri: string, code: string): Promise<YouTubeCredentials> {
  const res = await http<TokenAnswer>("youtube", "YouTube sign-in", TOKEN_URL, { method: "POST", headers: FORM_HEADERS, body: formBody({ code, client_id: app.clientId, client_secret: app.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }) });
  if (!res.ok || !res.body.access_token) throw googleFailure("YouTube sign-in", res.status, res.body, false);
  if (!res.body.refresh_token) throw fail("Google did not return a refresh token. Remove NexoraLabsAI under your Google account's third-party access, then connect again.");
  const accessToken = res.body.access_token;

  const channel = await http<{ items?: { id?: string; snippet?: { title?: string } }[] } & GoogleError>("youtube", "YouTube channel", `${DATA_API}/channels?${new URLSearchParams({ part: "snippet", mine: "true" })}`, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!channel.ok) throw googleFailure("YouTube channel", channel.status, channel.body, false);
  const first = channel.body.items?.[0];
  if (!first?.id) throw fail("That Google account has no YouTube channel. Create one, then connect again.");
  return { refreshToken: res.body.refresh_token, accessToken, expiresAt: new Date(Date.now() + (res.body.expires_in ?? 3600) * 1000).toISOString(), channelId: first.id, channelTitle: first.snippet?.title };
}

export async function refreshYouTubeToken(app: GoogleAppConfig, refreshToken: string): Promise<{ accessToken: string; expiresAt: string }> {
  const res = await http<TokenAnswer>("youtube", "YouTube token refresh", TOKEN_URL, { method: "POST", headers: FORM_HEADERS, body: formBody({ refresh_token: refreshToken, client_id: app.clientId, client_secret: app.clientSecret, grant_type: "refresh_token" }) });
  if (!res.ok || !res.body.access_token) throw googleFailure("YouTube token refresh", res.status, res.body);
  return { accessToken: res.body.access_token, expiresAt: new Date(Date.now() + (res.body.expires_in ?? 3600) * 1000).toISOString() };
}

/* ---------------------------------- helpers ---------------------------------- */

function appOf(cfg: ResolvedPublishConfig): GoogleAppConfig {
  if (!cfg.google) throw fail("YouTube publishing is not configured (YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET).");
  return cfg.google;
}

/** A usable access token, renewed from the refresh token (and handed back for storing) when missing or about to lapse. */
async function accessTokenFor(app: GoogleAppConfig, account: PublishAccount): Promise<string> {
  const all = parseCredentials(account.profileKey, "youtube");
  const creds = all.youtube;
  if (!creds) throw fail("YouTube is not connected for this business. Connect it in Settings first.");
  if (creds.accessToken && !expiresWithin(creds.expiresAt, REFRESH_MARGIN_MS)) return creds.accessToken;
  const renewed: YouTubeCredentials = { ...creds, ...(await refreshYouTubeToken(app, creds.refreshToken)) };
  await account.onCredentialsChanged?.(serializeCredentials(withPlatform(all, "youtube", renewed)));
  return renewed.accessToken!;
}

/** The title YouTube accepts: at most 100 characters and no angle brackets. */
export function cleanTitle(title: string | undefined, caption: string): string {
  const source = (title ?? "").trim() || caption.split("\n")[0].trim();
  return source.replace(/[<>]/g, "").slice(0, 100).trim() || "New video";
}

/** Metadata for videos.insert. A scheduled video is private until `publishAt`. */
export function buildUploadMetadata(req: PublishRequest): Record<string, unknown> {
  const description = (/#shorts\b/i.test(req.caption) ? req.caption : `${req.caption}\n\n#Shorts`).replace(/[<>]/g, "").slice(0, 5000);
  return {
    snippet: { title: cleanTitle(req.title, req.caption), description, categoryId: "22" },
    status: {
      privacyStatus: req.scheduledFor ? "private" : "public",
      selfDeclaredMadeForKids: false,
      ...(req.scheduledFor ? { publishAt: new Date(req.scheduledFor).toISOString() } : {}),
    },
  };
}

/** Where the session stands: done (the video), or how many bytes YouTube already has. */
async function sessionStatus(sessionUrl: string, total: number, token: string): Promise<{ done: { id?: string } | null; offset: number }> {
  const res = await http<{ id?: string } & GoogleError>("youtube", "YouTube upload status", sessionUrl, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-length": "0", "content-range": `bytes */${total}` } });
  if (res.status === 200 || res.status === 201) return { done: res.body, offset: total };
  if (res.status === 308) {
    const m = /bytes=0-(\d+)/.exec(res.headers.get("range") ?? "");
    return { done: null, offset: m ? Number(m[1]) + 1 : 0 };
  }
  throw googleFailure("YouTube upload status", res.status, res.body, false);
}

/** Sends the bytes, continuing from where YouTube says it got to after a failed attempt. */
async function uploadBytes(sessionUrl: string, bytes: Uint8Array, mime: string, token: string): Promise<{ id?: string }> {
  const total = bytes.byteLength;
  let offset = 0;
  let lastFailure: PublishProviderError | undefined;
  for (let attempt = 0; attempt < UPLOAD_ATTEMPTS; attempt++) {
    const chunk = bytes.subarray(offset);
    const headers: Record<string, string> = { authorization: `Bearer ${token}`, "content-type": mime, "content-length": String(chunk.byteLength) };
    if (offset > 0) headers["content-range"] = `bytes ${offset}-${total - 1}/${total}`;
    try {
      const res = await http<{ id?: string } & GoogleError>("youtube", "YouTube upload", sessionUrl, { method: "PUT", headers, body: chunk as unknown as BodyInit, signal: AbortSignal.timeout(TIMEOUT_MS * 4) });
      if (res.status === 200 || res.status === 201) return res.body;
      if (res.status < 500 && res.status !== 308) throw googleFailure("YouTube upload", res.status, res.body, false);
      lastFailure = googleFailure("YouTube upload", res.status, res.body);
    } catch (err) {
      if (!(err instanceof PublishProviderError) || !err.retryable) throw err;
      lastFailure = err;
    }
    const state = await sessionStatus(sessionUrl, total, token);
    if (state.done) return state.done;
    offset = state.offset;
  }
  throw lastFailure ?? fail("YouTube upload did not finish.", undefined, true);
}

/* ---------------------------------- adapter ---------------------------------- */

export const youtubePublishProvider: PublishProvider = {
  name: "youtube",

  async publish(req: PublishRequest, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PublishResult> {
    if (req.platform !== "youtube") throw fail(`Direct YouTube publishing cannot post to ${req.platform}.`);
    if (!req.isVideo) throw fail("YouTube only takes video. Make a video for YouTube, or publish this image elsewhere.");
    const token = await accessTokenFor(appOf(cfg), account);

    // The file comes from storage (a signed link); Shorts are short, so it is held in memory.
    let file: Response;
    try {
      file = await fetch(req.mediaUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      throw fail(`The video could not be downloaded: ${err instanceof Error ? err.message : String(err)}`, undefined, true);
    }
    if (!file.ok) throw fail(`The video could not be downloaded (${file.status}).`, file.status, file.status >= 500);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!bytes.byteLength) throw fail("The video file is empty.");
    const mime = (file.headers.get("content-type") ?? "").startsWith("video/") ? file.headers.get("content-type")! : "video/mp4";

    const init = await http<GoogleError>("youtube", "YouTube upload", UPLOAD_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8", "x-upload-content-length": String(bytes.byteLength), "x-upload-content-type": mime },
      body: JSON.stringify(buildUploadMetadata(req)),
    });
    const session = init.headers.get("location");
    if (!init.ok || !session) throw googleFailure("YouTube upload", init.status, init.body);

    const video = await uploadBytes(session, bytes, mime, token);
    if (!video.id) throw fail("YouTube did not return the video's id.", undefined, true);
    return { externalId: video.id, permalink: `https://www.youtube.com/shorts/${video.id}`, status: req.scheduledFor ? "scheduled" : "published" };
  },

  async fetchInsights(externalId: string, platform: Platform, cfg: ResolvedPublishConfig, account: PublishAccount): Promise<PostInsights | null> {
    if (platform !== "youtube") return null;
    const token = await accessTokenFor(appOf(cfg), account);
    const auth = { authorization: `Bearer ${token}` };

    const list = await http<{ items?: { snippet?: { publishedAt?: string }; status?: { publishAt?: string }; statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } }[] } & GoogleError>(
      "youtube",
      "YouTube video",
      `${DATA_API}/videos?${new URLSearchParams({ part: "snippet,status,statistics", id: externalId })}`,
      { headers: auth },
    );
    if (list.status >= 500 || list.status === 429 || list.status === 401) throw googleFailure("YouTube video", list.status, list.body);
    if (!list.ok) return null;
    const video = list.body.items?.[0];
    if (!video?.statistics) return null;
    // Uploaded for later: no numbers until it goes live.
    if (video.status?.publishAt && new Date(video.status.publishAt).getTime() > Date.now()) return null;

    const count = (v: string | undefined) => (v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null);
    const published = video.snippet?.publishedAt ? new Date(video.snippet.publishedAt) : new Date();
    const today = new Date().toISOString().slice(0, 10);
    const start = published.toISOString().slice(0, 10);
    // Optional: Analytics trails by about two days and needs its scope, so the counts above stand alone.
    let shares = 0;
    let avgWatchSec: number | null = null;
    const report = await http<{ columnHeaders?: { name?: string }[]; rows?: number[][] } & GoogleError>(
      "youtube",
      "YouTube analytics",
      `${ANALYTICS_URL}?${new URLSearchParams({ ids: "channel==MINE", startDate: start > today ? today : start, endDate: today, metrics: "shares,averageViewDuration", filters: `video==${externalId}` })}`,
      { headers: auth },
    ).catch(() => null);
    const row = report?.ok ? report.body.rows?.[0] : undefined;
    if (row && report?.body.columnHeaders) {
      const at = (name: string) => report.body.columnHeaders!.findIndex((c) => c.name === name);
      const s = row[at("shares")];
      const d = row[at("averageViewDuration")];
      if (typeof s === "number") shares = s;
      if (typeof d === "number") avgWatchSec = d;
    }

    return {
      views: count(video.statistics.viewCount),
      reach: null, // YouTube has no reach figure; Sitare falls back to views
      likes: count(video.statistics.likeCount) ?? 0,
      comments: count(video.statistics.commentCount) ?? 0,
      shares,
      saves: 0, // not reported by YouTube
      avgWatchSec,
      updatedAt: new Date().toISOString(),
    };
  },
};
