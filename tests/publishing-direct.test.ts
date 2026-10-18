/**
 * Direct publishing: the Instagram Graph API and YouTube Data API adapters, their OAuth pieces, the
 * encrypted credential document and the registry. Everything runs against a stubbed `fetch` that
 * follows the platforms' documented contracts; none of it has been run against a live account.
 * Tokens here are obvious placeholders.
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { decryptSecret, encryptSecret, signPayload, verifyPayload } from "../src/lib/crypto/secret-box";
import { getRepository } from "../src/lib/data";
import { describePublishConfig, fetchPostInsights, publishPost, resolvePublishConfig, PublishProviderError, type PublishAccount, type PublishRequest } from "../src/lib/publish";
import { loadPublishAccount } from "../src/lib/publish/account";
import { connectionLabel, expiresWithin, parseCredentials, serializeCredentials, withPlatform, type DirectCredentials } from "../src/lib/publish/credentials";
import { availableOAuthPlatforms, buildAuthorizeUrl, checkState, completeConnection, connectedPlatforms, createState, disconnectPlatform, redirectUriFor } from "../src/lib/publish/oauth";
import { buildContainerBody, containerPolling, exchangeInstagramCode, refreshInstagramToken } from "../src/lib/publish/providers/meta";
import { buildUploadMetadata, cleanTitle, exchangeYouTubeCode } from "../src/lib/publish/providers/youtube";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ENV = ["PUBLISH_PROVIDER", "AYRSHARE_API_KEY", "SOCIAL_TOKEN_KEY", "META_APP_ID", "META_APP_SECRET", "META_GRAPH_VERSION", "YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "APP_BASE_URL"];
const savedPolling = { ...containerPolling };

process.env.SITARE_FORCE_STATIC = "true";

beforeEach(() => {
  for (const k of ENV) delete process.env[k];
  process.env.SOCIAL_TOKEN_KEY = KEY;
  process.env.META_APP_ID = "meta-app-id";
  process.env.META_APP_SECRET = "meta-app-secret";
  process.env.YOUTUBE_CLIENT_ID = "yt-client-id";
  process.env.YOUTUBE_CLIENT_SECRET = "yt-client-secret";
  // A generous wall-clock budget: the full suite runs files in parallel and timers can lag under load.
  Object.assign(containerPolling, { intervalMs: 1, maxWaitMs: 1_000 });
  console.warn = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  Object.assign(containerPolling, savedPolling);
});

interface Call {
  method: string;
  url: string;
  headers: Headers;
  /** The text of a text body (form or JSON); `bytes` for a binary upload. */
  text: string;
  bytes: number;
  form: URLSearchParams;
}
type Handler = (call: Call, n: number) => Response | Promise<Response>;

/** Routes every request to `handler` (the call number among matching requests is passed too) and records them all. */
function stubFetch(handler: Handler): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    const body = init.body;
    const isText = typeof body === "string";
    const call: Call = {
      method: init.method ?? "GET",
      url: String(url),
      headers: new Headers(init.headers),
      text: isText ? body : "",
      bytes: body && !isText ? (body as Uint8Array).byteLength : 0,
      form: new URLSearchParams(isText ? body : ""),
    };
    calls.push(call);
    return handler(call, calls.length - 1);
  }) as typeof fetch;
  return calls;
}

const future = (ms: number) => new Date(Date.now() + ms).toISOString();
const DAY = 24 * 3600_000;

const igCreds = { accessToken: "IG-TOKEN-PLACEHOLDER", expiresAt: future(40 * DAY), igUserId: "17841400000000000", username: "smilecare" };
const ytCreds = { refreshToken: "YT-REFRESH-PLACEHOLDER", accessToken: "YT-ACCESS-PLACEHOLDER", expiresAt: future(30 * 60_000), channelId: "UC123", channelTitle: "SmileCare" };
const secretOf = (c: DirectCredentials) => serializeCredentials(c);

const igReq: PublishRequest = { platform: "instagram", caption: "Why gums bleed\n\n#dental", mediaUrl: "https://files.test/post.jpg", isVideo: false, idempotencyKey: "k1" };
const ytReq: PublishRequest = { platform: "youtube", caption: "Why gums bleed. Brush gently.\n\n#dental", mediaUrl: "https://files.test/reel.mp4", isVideo: true, title: "Why gums bleed", idempotencyKey: "k2" };

/* ---------------------------------- configuration and registry ---------------------------------- */

describe("Direct provider selection", () => {
  it("is only chosen when asked for, and needs the platform app credentials", () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    assert.equal(resolvePublishConfig()?.provider, "ayrshare", "Ayrshare stays the default even with Meta and YouTube configured");

    process.env.PUBLISH_PROVIDER = "meta";
    const meta = resolvePublishConfig()!;
    assert.deepEqual([meta.provider, meta.meta?.appId, meta.meta?.graphVersion, meta.google], ["meta", "meta-app-id", "v23.0", undefined]);
    process.env.META_GRAPH_VERSION = "v24.0";
    assert.equal(resolvePublishConfig()?.meta?.graphVersion, "v24.0");

    process.env.PUBLISH_PROVIDER = "youtube";
    const yt = resolvePublishConfig()!;
    assert.deepEqual([yt.provider, yt.google?.clientId, yt.meta], ["youtube", "yt-client-id", undefined]);

    process.env.PUBLISH_PROVIDER = "direct";
    const both = resolvePublishConfig()!;
    assert.ok(both.meta && both.google);
    assert.deepEqual(availableOAuthPlatforms(both), ["instagram", "youtube"]);
    delete process.env.YOUTUBE_CLIENT_SECRET;
    assert.deepEqual(availableOAuthPlatforms(resolvePublishConfig()), ["instagram"], "direct works with either app");
    assert.deepEqual(describePublishConfig(), { enabled: true, provider: "direct" });

    delete process.env.META_APP_SECRET;
    assert.equal(resolvePublishConfig(), null, "no app credentials, no publishing");
    process.env.PUBLISH_PROVIDER = "meta";
    process.env.META_APP_SECRET = "s";
    assert.equal(resolvePublishConfig()?.provider, "meta");
    delete process.env.META_APP_ID;
    assert.equal(resolvePublishConfig(), null);
  });
});

/* ---------------------------------- credentials, signing ---------------------------------- */

describe("Connection credentials", () => {
  it("round-trips, merges platforms, labels without tokens, and rejects junk", () => {
    const both = withPlatform(withPlatform({}, "instagram", igCreds), "youtube", ytCreds);
    assert.deepEqual(parseCredentials(serializeCredentials(both), "direct"), both);
    assert.equal(connectionLabel(both), "Instagram @smilecare · YouTube SmileCare");
    assert.ok(!connectionLabel(both).includes("PLACEHOLDER"));
    assert.deepEqual(withPlatform(both, "instagram", null), { youtube: ytCreds });
    assert.deepEqual(parseCredentials(undefined, "direct"), {});
    assert.throws(() => parseCredentials("PROFILE-KEY-123", "direct"), /not an OAuth connection/);
    assert.throws(() => parseCredentials(JSON.stringify({ instagram: { accessToken: "x" } }), "direct"), /damaged/);
    assert.equal(expiresWithin(future(DAY), 2 * DAY), true);
    assert.equal(expiresWithin(future(3 * DAY), 2 * DAY), false);
    assert.equal(expiresWithin(undefined, 1), true);
  });

  it("signs state tamper-evidently and binds it to workspace, user, platform and time", () => {
    const signed = signPayload({ a: 1 });
    assert.deepEqual(verifyPayload(signed), { a: 1 });
    const [body, mac] = signed.split(".");
    assert.equal(verifyPayload(`${Buffer.from('{"a":2}').toString("base64url")}.${mac}`), null);
    assert.equal(verifyPayload(`${body}.AAAA`), null);
    assert.equal(verifyPayload("nonsense"), null);
    process.env.SOCIAL_TOKEN_KEY = "another key";
    assert.equal(verifyPayload(signed), null, "another key does not verify it");
    process.env.SOCIAL_TOKEN_KEY = KEY;

    const state = createState("ws1", "user1", "instagram", 1_000_000);
    assert.equal(checkState(state, "ws1", "user1", "instagram", 1_000_001), true);
    assert.equal(checkState(state, "ws2", "user1", "instagram", 1_000_001), false, "another workspace");
    assert.equal(checkState(state, "ws1", "user2", "instagram", 1_000_001), false, "another user");
    assert.equal(checkState(state, "ws1", "user1", "youtube", 1_000_001), false, "another platform");
    assert.equal(checkState(state, "ws1", "user1", "instagram", 1_000_000 + 11 * 60_000), false, "expired");
    assert.equal(checkState(null, "ws1", "user1", "instagram"), false);
    assert.equal(checkState("a.b", "ws1", "user1", "instagram"), false);
  });
});

/* ---------------------------------- Instagram ---------------------------------- */

describe("Instagram OAuth", () => {
  it("builds the authorize URL with the documented parameters and scopes", () => {
    process.env.PUBLISH_PROVIDER = "direct";
    const direct = resolvePublishConfig()!;
    const url = new URL(buildAuthorizeUrl("instagram", direct, "https://app.test/", "STATE1"));
    assert.equal(`${url.origin}${url.pathname}`, "https://www.instagram.com/oauth/authorize");
    assert.equal(url.searchParams.get("client_id"), "meta-app-id");
    assert.equal(url.searchParams.get("redirect_uri"), "https://app.test/api/social/oauth/instagram/callback");
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("state"), "STATE1");
    assert.equal(url.searchParams.get("scope"), "instagram_business_basic,instagram_business_content_publish,instagram_business_manage_insights");
    assert.equal(redirectUriFor("youtube", "https://app.test"), "https://app.test/api/social/oauth/youtube/callback");
  });

  it("exchanges the code for a short token, then a long-lived one, and reads the account", async () => {
    const calls = stubFetch((c) => {
      if (c.url === "https://api.instagram.com/oauth/access_token") return Response.json({ data: [{ access_token: "SHORT", user_id: "111", permissions: "x" }] });
      if (c.url.startsWith("https://graph.instagram.com/access_token?")) return Response.json({ access_token: "LONG", token_type: "bearer", expires_in: 5_184_000 });
      return Response.json({ user_id: "17841400000000000", username: "smilecare" });
    });
    const app = { appId: "meta-app-id", appSecret: "meta-app-secret", graphVersion: "v23.0" };
    const creds = await exchangeInstagramCode(app, "https://app.test/cb", "CODE123#_");
    assert.equal(calls[0].method, "POST");
    assert.deepEqual(Object.fromEntries(calls[0].form), { client_id: "meta-app-id", client_secret: "meta-app-secret", grant_type: "authorization_code", redirect_uri: "https://app.test/cb", code: "CODE123" });
    const exchange = new URL(calls[1].url);
    assert.deepEqual([exchange.searchParams.get("grant_type"), exchange.searchParams.get("access_token"), exchange.searchParams.get("client_secret")], ["ig_exchange_token", "SHORT", "meta-app-secret"]);
    assert.ok(calls[2].url.startsWith("https://graph.instagram.com/v23.0/me?"));
    assert.equal(creds.accessToken, "LONG");
    assert.equal(creds.igUserId, "17841400000000000");
    assert.equal(creds.username, "smilecare");
    const days = (new Date(creds.expiresAt).getTime() - Date.now()) / DAY;
    assert.ok(days > 59 && days < 61);
  });

  it("explains a rejected code, and refreshes a long-lived token", async () => {
    stubFetch(() => Response.json({ error_type: "OAuthException", code: 400, error: { message: "This authorization code has expired", code: 100 } }, { status: 400 }));
    await assert.rejects(() => exchangeInstagramCode({ appId: "a", appSecret: "b", graphVersion: "v23.0" }, "https://app.test/cb", "OLD"), /authorization code has expired/);

    const calls = stubFetch(() => Response.json({ access_token: "NEWLONG", token_type: "bearer", expires_in: 5_184_000 }));
    const renewed = await refreshInstagramToken("OLDLONG");
    const u = new URL(calls[0].url);
    assert.equal(`${u.origin}${u.pathname}`, "https://graph.instagram.com/refresh_access_token");
    assert.deepEqual([u.searchParams.get("grant_type"), u.searchParams.get("access_token")], ["ig_refresh_token", "OLDLONG"]);
    assert.equal(renewed.accessToken, "NEWLONG");
  });
});

describe("Instagram adapter", () => {
  const account: PublishAccount = { profileKey: secretOf({ instagram: igCreds }) };

  it("builds image and Reel containers as documented", () => {
    assert.deepEqual(buildContainerBody(igReq, "T"), { image_url: "https://files.test/post.jpg", caption: "Why gums bleed\n\n#dental", access_token: "T" });
    const reel = buildContainerBody({ ...igReq, isVideo: true, mediaUrl: "https://files.test/r.mp4" }, "T");
    assert.deepEqual([reel.media_type, reel.video_url, reel.share_to_feed, reel.image_url], ["REELS", "https://files.test/r.mp4", "true", undefined]);
  });

  it("publishes an image: container, status check, media_publish, permalink", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    const calls = stubFetch((c) => {
      if (c.url.endsWith("/17841400000000000/media")) return Response.json({ id: "CONTAINER1" });
      if (c.url.includes("/CONTAINER1?")) return Response.json({ status_code: "FINISHED", id: "CONTAINER1" });
      if (c.url.endsWith("/17841400000000000/media_publish")) return Response.json({ id: "MEDIA1" });
      return Response.json({ permalink: "https://www.instagram.com/p/abc/", id: "MEDIA1" });
    });
    const result = await publishPost(igReq, account);
    assert.deepEqual(result, { externalId: "MEDIA1", permalink: "https://www.instagram.com/p/abc/", status: "published" });
    assert.equal(calls[0].url, "https://graph.instagram.com/v23.0/17841400000000000/media");
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].form.get("image_url"), "https://files.test/post.jpg");
    assert.equal(calls[0].form.get("access_token"), "IG-TOKEN-PLACEHOLDER");
    assert.equal(calls[2].form.get("creation_id"), "CONTAINER1");
    assert.ok(calls[3].url.includes("fields=permalink"));
  });

  it("waits for a Reel to finish processing before publishing it", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    let polls = 0;
    const calls = stubFetch((c) => {
      if (c.url.endsWith("/media")) return Response.json({ id: "C2" });
      if (c.url.includes("/C2?")) return Response.json({ status_code: ++polls < 3 ? "IN_PROGRESS" : "FINISHED" });
      if (c.url.endsWith("/media_publish")) return Response.json({ id: "M2" });
      return new Response("{}", { status: 500 }); // permalink is best effort
    });
    const result = await publishPost({ ...igReq, isVideo: true, mediaUrl: "https://files.test/r.mp4" }, account);
    assert.equal(result.externalId, "M2");
    assert.equal(result.permalink, null);
    assert.equal(polls, 3);
    assert.equal(calls[0].form.get("media_type"), "REELS");
    assert.ok(calls.findIndex((c) => c.url.endsWith("/media_publish")) > calls.findLastIndex((c) => c.url.includes("/C2?")), "publish comes after the last status check");
  });

  it("reports a failed or stuck upload without publishing", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    let calls = stubFetch((c) => (c.url.endsWith("/media") ? Response.json({ id: "C3" }) : Response.json({ status_code: "ERROR", status: "Error: Media upload has failed" })));
    await assert.rejects(() => publishPost({ ...igReq, isVideo: true }, account), /could not process the file \(ERROR/);
    assert.ok(!calls.some((c) => c.url.endsWith("/media_publish")));

    calls = stubFetch((c) => (c.url.endsWith("/media") ? Response.json({ id: "C4" }) : Response.json({ status_code: "IN_PROGRESS" })));
    await assert.rejects(() => publishPost({ ...igReq, isVideo: true }, account), (e: unknown) => e instanceof PublishProviderError && /still processing/.test(e.message) && !e.retryable);
    assert.ok(!calls.some((c) => c.url.endsWith("/media_publish")));
  });

  it("refuses scheduling, a missing connection and other platforms, and says when the token is dead", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    const calls = stubFetch(() => Response.json({}));
    await assert.rejects(() => publishPost({ ...igReq, scheduledFor: future(DAY) }, account), /does not allow scheduled posts/);
    await assert.rejects(() => publishPost(igReq, {}), /not connected/);
    await assert.rejects(() => publishPost({ ...igReq, platform: "facebook" }, account), /cannot post to facebook/);
    assert.equal(calls.length, 0, "nothing was sent");

    stubFetch(() => Response.json({ error: { message: "Error validating access token", type: "OAuthException", code: 190 } }, { status: 400 }));
    await assert.rejects(() => publishPost(igReq, account), (e: unknown) => e instanceof PublishProviderError && /Connect Instagram again/.test(e.message) && !e.retryable);
  });

  it("never retries the publish step after a dropped connection (it could post twice)", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    let publishes = 0;
    stubFetch((c) => {
      if (c.url.endsWith("/media")) return Response.json({ id: "C5" });
      if (c.url.includes("/C5?")) return Response.json({ status_code: "FINISHED" });
      publishes++;
      throw new TypeError("fetch failed");
    });
    await assert.rejects(() => publishPost(igReq, account), /could not be reached/);
    assert.equal(publishes, 1);
  });

  it("renews a token that is close to expiring and hands it back to be stored", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    const saved: string[] = [];
    const expiring: PublishAccount = { profileKey: secretOf({ instagram: { ...igCreds, expiresAt: future(2 * DAY) }, youtube: ytCreds }), onCredentialsChanged: async (s) => void saved.push(s) };
    const calls = stubFetch((c) => {
      if (c.url.includes("refresh_access_token")) return Response.json({ access_token: "RENEWED", expires_in: 5_184_000 });
      if (c.url.endsWith("/media")) return Response.json({ id: "C6" });
      if (c.url.includes("/C6?")) return Response.json({ status_code: "FINISHED" });
      return Response.json({ id: "M6", permalink: "https://www.instagram.com/p/x/" });
    });
    await publishPost(igReq, expiring);
    assert.ok(calls[0].url.includes("refresh_access_token"));
    assert.equal(calls[1].form.get("access_token"), "RENEWED", "the renewed token is the one used");
    assert.equal(saved.length, 1);
    const stored = parseCredentials(saved[0], "meta");
    assert.equal(stored.instagram?.accessToken, "RENEWED");
    assert.deepEqual(stored.youtube, ytCreds, "the other platform's tokens are kept");

    // A refresh that fails while the token still works is not fatal; once it has lapsed it is.
    stubFetch((c) => (c.url.includes("refresh_access_token") ? Response.json({ error: { message: "nope", code: 100 } }, { status: 400 }) : c.url.endsWith("/media") ? Response.json({ id: "C7" }) : c.url.includes("/C7?") ? Response.json({ status_code: "FINISHED" }) : Response.json({ id: "M7" })));
    assert.equal((await publishPost(igReq, expiring)).externalId, "M7");
    await assert.rejects(() => publishPost(igReq, { profileKey: secretOf({ instagram: { ...igCreds, expiresAt: future(-DAY) } }) }), /nope|expired/);
  });

  it("maps Reel insights (watch time in milliseconds) and image insights", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    let calls = stubFetch((c) => {
      if (c.url.includes("/insights?")) return Response.json({ data: [{ name: "reach", values: [{ value: 800 }] }, { name: "views", values: [{ value: 1200 }] }, { name: "likes", values: [{ value: 90 }] }, { name: "comments", values: [{ value: 7 }] }, { name: "shares", values: [{ value: 11 }] }, { name: "saved", values: [{ value: 30 }] }, { name: "ig_reels_avg_watch_time", values: [{ value: 4200 }] }] });
      return Response.json({ media_product_type: "REELS", like_count: 90, comments_count: 7 });
    });
    const reel = await fetchPostInsights("M1", "instagram", account);
    assert.deepEqual({ ...reel, updatedAt: "" }, { views: 1200, reach: 800, likes: 90, comments: 7, shares: 11, saves: 30, avgWatchSec: 4.2, updatedAt: "" });
    const metric = new URL(calls[1].url).searchParams.get("metric")!.split(",");
    assert.ok(metric.includes("ig_reels_avg_watch_time") && metric.includes("views") && !metric.includes("plays") && !metric.includes("impressions"));

    calls = stubFetch((c) => (c.url.includes("/insights?") ? Response.json({ data: [{ name: "reach", values: [{ value: 300 }] }, { name: "views", values: [{ value: 350 }] }] }) : Response.json({ media_product_type: "FEED", like_count: 12, comments_count: 2 })));
    const image = await fetchPostInsights("M2", "instagram", account);
    assert.deepEqual([image?.views, image?.reach, image?.likes, image?.comments, image?.avgWatchSec], [350, 300, 12, 2, null], "likes and comments fall back to the media counts");
    assert.ok(!new URL(calls[1].url).searchParams.get("metric")!.includes("ig_reels_avg_watch_time"));
  });

  it("returns null while there are no numbers, and throws on a server fault", async () => {
    process.env.PUBLISH_PROVIDER = "meta";
    stubFetch(() => Response.json({ error: { message: "Unsupported get request", code: 100 } }, { status: 400 }));
    assert.equal(await fetchPostInsights("M3", "instagram", account), null);
    stubFetch((c) => (c.url.includes("/insights?") ? Response.json({ data: [] }) : Response.json({ media_product_type: "FEED" })));
    assert.equal(await fetchPostInsights("M3", "instagram", account), null);
    stubFetch(() => new Response("down", { status: 503 }));
    await assert.rejects(() => fetchPostInsights("M3", "instagram", account), (e: unknown) => e instanceof PublishProviderError && e.retryable);
    assert.equal(await fetchPostInsights("M3", "youtube", account), null, "the Instagram adapter does not read other platforms");
  });
});

/* ---------------------------------- YouTube ---------------------------------- */

describe("YouTube OAuth", () => {
  it("builds the consent URL for offline access with the upload and analytics scopes", () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const url = new URL(buildAuthorizeUrl("youtube", resolvePublishConfig()!, "https://app.test", "S2"));
    assert.equal(`${url.origin}${url.pathname}`, "https://accounts.google.com/o/oauth2/v2/auth");
    assert.equal(url.searchParams.get("access_type"), "offline");
    assert.equal(url.searchParams.get("prompt"), "consent");
    assert.equal(url.searchParams.get("response_type"), "code");
    assert.equal(url.searchParams.get("redirect_uri"), "https://app.test/api/social/oauth/youtube/callback");
    const scopes = url.searchParams.get("scope")!.split(" ");
    assert.deepEqual(scopes, ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly", "https://www.googleapis.com/auth/yt-analytics.readonly"]);
    assert.throws(() => buildAuthorizeUrl("instagram", resolvePublishConfig()!, "https://app.test", "S"), /not set up/);
  });

  it("exchanges the code, needs a refresh token, and reads the channel", async () => {
    const app = { clientId: "yt-client-id", clientSecret: "yt-client-secret" };
    const calls = stubFetch((c) => (c.url === "https://oauth2.googleapis.com/token" ? Response.json({ access_token: "A1", refresh_token: "R1", expires_in: 3599, token_type: "Bearer" }) : Response.json({ items: [{ id: "UC999", snippet: { title: "SmileCare" } }] })));
    const creds = await exchangeYouTubeCode(app, "https://app.test/cb", "CODE");
    assert.deepEqual(Object.fromEntries(calls[0].form), { code: "CODE", client_id: "yt-client-id", client_secret: "yt-client-secret", redirect_uri: "https://app.test/cb", grant_type: "authorization_code" });
    assert.equal(calls[1].headers.get("authorization"), "Bearer A1");
    assert.ok(calls[1].url.includes("mine=true"));
    assert.deepEqual([creds.refreshToken, creds.accessToken, creds.channelId, creds.channelTitle], ["R1", "A1", "UC999", "SmileCare"]);

    stubFetch(() => Response.json({ access_token: "A2", expires_in: 3599 }));
    await assert.rejects(() => exchangeYouTubeCode(app, "https://app.test/cb", "C"), /did not return a refresh token/);
    stubFetch(() => Response.json({ error: "invalid_grant", error_description: "Bad Request" }, { status: 400 }));
    await assert.rejects(() => exchangeYouTubeCode(app, "https://app.test/cb", "C"), /Connect YouTube again/);
  });
});

/** A fake of YouTube's resumable-upload endpoints. `bytesAfterDrop` is how much the session reports having once an upload dropped. */
function youtubeUploadStub(opts: { dropFirstPut?: boolean; bytesAfterDrop?: number; videoBytes?: number } = {}) {
  const total = opts.videoBytes ?? 10;
  let puts = 0;
  const calls = stubFetch((c) => {
    if (c.url === "https://files.test/reel.mp4") return new Response(new Uint8Array(total), { headers: { "content-type": "video/mp4" } });
    if (c.url.startsWith("https://www.googleapis.com/upload/youtube/v3/videos?")) return new Response("", { status: 200, headers: { location: "https://upload.test/session/1" } });
    if (c.url === "https://upload.test/session/1") {
      puts++;
      if (c.headers.get("content-range")?.startsWith("bytes */")) return new Response("", { status: 308, headers: opts.bytesAfterDrop ? { range: `bytes=0-${opts.bytesAfterDrop - 1}` } : {} });
      if (opts.dropFirstPut && puts === 1) throw new TypeError("socket hang up");
      return Response.json({ id: "VID123", kind: "youtube#video" });
    }
    return Response.json({});
  });
  return calls;
}

describe("YouTube adapter", () => {
  const account: PublishAccount = { profileKey: secretOf({ youtube: ytCreds }) };

  it("builds Shorts metadata: clean title, #Shorts, private until publishAt", () => {
    assert.equal(cleanTitle("<b>Why</b> gums bleed", "x"), "bWhy/b gums bleed");
    assert.equal(cleanTitle(undefined, "First line\nsecond"), "First line");
    assert.equal(cleanTitle("x".repeat(150), "c").length, 100);
    assert.equal(cleanTitle("", ""), "New video");
    const now = buildUploadMetadata(ytReq) as { snippet: { title: string; description: string; categoryId: string }; status: Record<string, unknown> };
    assert.equal(now.snippet.title, "Why gums bleed");
    assert.ok(now.snippet.description.endsWith("#Shorts") && now.snippet.description.startsWith("Why gums bleed. Brush gently."));
    assert.deepEqual(now.status, { privacyStatus: "public", selfDeclaredMadeForKids: false });
    assert.equal((buildUploadMetadata({ ...ytReq, caption: "Hi #shorts" }) as { snippet: { description: string } }).snippet.description, "Hi #shorts", "no double tag");
    const later = buildUploadMetadata({ ...ytReq, scheduledFor: "2026-12-01T09:00:00+05:30" }) as { status: Record<string, unknown> };
    assert.deepEqual(later.status, { privacyStatus: "private", selfDeclaredMadeForKids: false, publishAt: "2026-12-01T03:30:00.000Z" });
  });

  it("uploads with the resumable protocol and returns the Shorts link", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const calls = youtubeUploadStub();
    const result = await publishPost(ytReq, account);
    assert.deepEqual(result, { externalId: "VID123", permalink: "https://www.youtube.com/shorts/VID123", status: "published" });
    const init = calls[1];
    assert.equal(init.method, "POST");
    assert.equal(init.url, "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status");
    assert.equal(init.headers.get("authorization"), "Bearer YT-ACCESS-PLACEHOLDER");
    assert.equal(init.headers.get("x-upload-content-length"), "10");
    assert.equal(init.headers.get("x-upload-content-type"), "video/mp4");
    assert.match(init.headers.get("content-type") ?? "", /^application\/json/);
    assert.equal(JSON.parse(init.text).status.privacyStatus, "public");
    const put = calls[2];
    assert.deepEqual([put.method, put.url, put.bytes, put.headers.get("content-range")], ["PUT", "https://upload.test/session/1", 10, null]);
  });

  it("uploads a scheduled video private with publishAt and reports it scheduled", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const calls = youtubeUploadStub();
    const at = future(2 * DAY);
    const result = await publishPost({ ...ytReq, scheduledFor: at }, account);
    assert.equal(result.status, "scheduled");
    assert.deepEqual(JSON.parse(calls[1].text).status, { privacyStatus: "private", selfDeclaredMadeForKids: false, publishAt: at });
  });

  it("resumes a dropped upload from where YouTube says it got to", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const calls = youtubeUploadStub({ dropFirstPut: true, bytesAfterDrop: 4 });
    const result = await publishPost(ytReq, account);
    assert.equal(result.externalId, "VID123");
    const puts = calls.filter((c) => c.url === "https://upload.test/session/1");
    assert.equal(puts.length, 3, "the upload, the status check, the continuation");
    assert.equal(puts[1].headers.get("content-range"), "bytes */10");
    assert.equal(puts[1].headers.get("content-length"), "0");
    assert.equal(puts[2].headers.get("content-range"), "bytes 4-9/10");
    assert.equal(puts[2].bytes, 6);
  });

  it("restarts from zero when the session has nothing, and gives up after repeated drops", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const calls = youtubeUploadStub({ dropFirstPut: true });
    assert.equal((await publishPost(ytReq, account)).externalId, "VID123");
    assert.equal(calls.filter((c) => c.url === "https://upload.test/session/1").at(-1)?.headers.get("content-range"), null, "a whole re-send needs no range");

    stubFetch((c) => {
      if (c.url === "https://files.test/reel.mp4") return new Response(new Uint8Array(10));
      if (c.url.startsWith("https://www.googleapis.com/upload/")) return new Response("", { headers: { location: "https://upload.test/session/1" } });
      throw new TypeError("socket hang up");
    });
    await assert.rejects(() => publishPost(ytReq, account), /could not be reached|socket hang up/);
  });

  it("refuses images, other platforms, a missing connection, and explains quota and revoked access", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const calls = stubFetch(() => Response.json({}));
    await assert.rejects(() => publishPost({ ...ytReq, isVideo: false }, account), /only takes video/);
    await assert.rejects(() => publishPost({ ...ytReq, platform: "instagram" }, account), /cannot post to instagram/);
    await assert.rejects(() => publishPost(ytReq, {}), /not connected/);
    assert.equal(calls.length, 0);

    stubFetch((c) => (c.url === "https://files.test/reel.mp4" ? new Response(new Uint8Array(5)) : Response.json({ error: { code: 403, message: "The request cannot be completed because you have exceeded your quota.", errors: [{ reason: "quotaExceeded" }] } }, { status: 403 })));
    await assert.rejects(() => publishPost(ytReq, account), (e: unknown) => e instanceof PublishProviderError && /exceeded your quota/.test(e.message) && !e.retryable);

    stubFetch((c) => (c.url === "https://files.test/reel.mp4" ? new Response("gone", { status: 404 }) : Response.json({})));
    await assert.rejects(() => publishPost(ytReq, account), /could not be downloaded \(404\)/);
  });

  it("refreshes an access token that is missing or about to lapse and hands it back to be stored", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const saved: string[] = [];
    const lapsing: PublishAccount = { profileKey: secretOf({ instagram: igCreds, youtube: { ...ytCreds, expiresAt: future(10_000) } }), onCredentialsChanged: async (s) => void saved.push(s) };
    const calls = stubFetch((c) => {
      if (c.url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "A-NEW", expires_in: 3599 });
      if (c.url === "https://files.test/reel.mp4") return new Response(new Uint8Array(3));
      if (c.url.startsWith("https://www.googleapis.com/upload/")) return new Response("", { headers: { location: "https://upload.test/s" } });
      return Response.json({ id: "V9" });
    });
    await publishPost(ytReq, lapsing);
    assert.deepEqual(Object.fromEntries(calls[0].form), { refresh_token: "YT-REFRESH-PLACEHOLDER", client_id: "yt-client-id", client_secret: "yt-client-secret", grant_type: "refresh_token" });
    assert.equal(calls.find((c) => c.url.startsWith("https://www.googleapis.com/upload/"))?.headers.get("authorization"), "Bearer A-NEW");
    const stored = parseCredentials(saved[0], "youtube");
    assert.deepEqual([stored.youtube?.accessToken, stored.youtube?.refreshToken, stored.instagram?.accessToken], ["A-NEW", "YT-REFRESH-PLACEHOLDER", "IG-TOKEN-PLACEHOLDER"]);

    stubFetch(() => Response.json({ error: "invalid_grant" }, { status: 400 }));
    await assert.rejects(() => publishPost(ytReq, { profileKey: secretOf({ youtube: { refreshToken: "R" } }) }), (e: unknown) => e instanceof PublishProviderError && /Connect YouTube again/.test(e.message) && !e.retryable);
  });

  it("maps Data API counts and Analytics shares and watch time", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const calls = stubFetch((c) =>
      c.url.startsWith("https://www.googleapis.com/youtube/v3/videos?")
        ? Response.json({ items: [{ snippet: { publishedAt: "2026-10-10T08:00:00Z" }, status: { privacyStatus: "public" }, statistics: { viewCount: "1500", likeCount: "120", commentCount: "9" } }] })
        : Response.json({ columnHeaders: [{ name: "shares" }, { name: "averageViewDuration" }], rows: [[14, 21]] }),
    );
    const i = await fetchPostInsights("VID123", "youtube", account);
    assert.deepEqual({ ...i, updatedAt: "" }, { views: 1500, reach: null, likes: 120, comments: 9, shares: 14, saves: 0, avgWatchSec: 21, updatedAt: "" });
    assert.equal(calls[0].headers.get("authorization"), "Bearer YT-ACCESS-PLACEHOLDER");
    const report = new URL(calls[1].url);
    assert.equal(`${report.origin}${report.pathname}`, "https://youtubeanalytics.googleapis.com/v2/reports");
    assert.deepEqual([report.searchParams.get("ids"), report.searchParams.get("filters"), report.searchParams.get("startDate"), report.searchParams.get("metrics")], ["channel==MINE", "video==VID123", "2026-10-10", "shares,averageViewDuration"]);
  });

  it("still reports counts when Analytics has nothing yet, and null for a video not yet live", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    stubFetch((c) => (c.url.startsWith("https://www.googleapis.com/youtube/v3/videos?") ? Response.json({ items: [{ snippet: { publishedAt: "2026-10-13T08:00:00Z" }, statistics: { viewCount: "40", likeCount: "3", commentCount: "0" } }] }) : Response.json({ columnHeaders: [{ name: "shares" }], rows: [] })));
    const i = await fetchPostInsights("V", "youtube", account);
    assert.deepEqual([i?.views, i?.likes, i?.shares, i?.avgWatchSec], [40, 3, 0, null]);

    stubFetch((c) => (c.url.startsWith("https://www.googleapis.com/youtube/v3/videos?") ? Response.json({ items: [{ status: { privacyStatus: "private", publishAt: future(DAY) }, statistics: { viewCount: "0" } }] }) : Response.json({}, { status: 403 })));
    assert.equal(await fetchPostInsights("V", "youtube", account), null, "scheduled uploads have no numbers until they go live");

    stubFetch(() => Response.json({ items: [] }));
    assert.equal(await fetchPostInsights("V", "youtube", account), null, "an unknown or removed video");
    stubFetch(() => new Response("down", { status: 503 }));
    await assert.rejects(() => fetchPostInsights("V", "youtube", account), (e: unknown) => e instanceof PublishProviderError && e.retryable);
  });
});

/* ---------------------------------- direct (both) ---------------------------------- */

describe("The direct provider", () => {
  it("routes by platform and says what it cannot post to", async () => {
    process.env.PUBLISH_PROVIDER = "direct";
    const account: PublishAccount = { profileKey: secretOf({ instagram: igCreds, youtube: ytCreds }) };

    const calls = stubFetch((c) => {
      if (c.url.endsWith("/media")) return Response.json({ id: "CD" });
      if (c.url.includes("/CD?")) return Response.json({ status_code: "FINISHED" });
      return Response.json({ id: "MD", permalink: "https://www.instagram.com/p/d/" });
    });
    assert.equal((await publishPost(igReq, account)).externalId, "MD");
    assert.ok(calls[0].url.startsWith("https://graph.instagram.com/"));

    youtubeUploadStub();
    assert.equal((await publishPost(ytReq, account)).externalId, "VID123");

    await assert.rejects(() => publishPost({ ...igReq, platform: "linkedin" }, account), /supports Instagram and YouTube, not linkedin/);
    stubFetch(() => Response.json({ items: [] }));
    assert.equal(await fetchPostInsights("V", "youtube", account), null);
    await assert.rejects(() => fetchPostInsights("V", "facebook", account), /supports Instagram and YouTube/);
  });
});

/* ---------------------------------- stored connection ---------------------------------- */

describe("Stored OAuth connections", () => {
  async function workspace() {
    return (await getRepository()).createWorkspace(`usr_${Math.random()}`, { name: "SmileCare", industry: "dental", location: "Varanasi", description: "Clinic", handle: "@s", followers: 1, platforms: ["instagram", "youtube"], timezone: "Asia/Kolkata" } as never);
  }

  it("stores tokens encrypted, merges the second platform, and removes one at a time", async () => {
    process.env.PUBLISH_PROVIDER = "direct";
    const ws = await workspace();
    const repo = await getRepository();
    const cfg = resolvePublishConfig()!;

    stubFetch((c) => {
      if (c.url === "https://api.instagram.com/oauth/access_token") return Response.json({ access_token: "SHORT", user_id: "1" });
      if (c.url.startsWith("https://graph.instagram.com/access_token?")) return Response.json({ access_token: "LONG-IG", expires_in: 5_184_000 });
      if (c.url.includes("/me?")) return Response.json({ user_id: "178", username: "smilecare" });
      if (c.url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "A", refresh_token: "R-YT", expires_in: 3599 });
      return Response.json({ items: [{ id: "UC1", snippet: { title: "SmileCare" } }] });
    });
    assert.deepEqual(await completeConnection(ws.id, "instagram", cfg, "https://app.test", "CODE"), { label: "Instagram @smilecare" });
    await completeConnection(ws.id, "youtube", cfg, "https://app.test", "CODE2");

    const record = (await repo.getSocialConnection(ws.id, "direct"))!;
    assert.ok(!record.secretEnc.includes("LONG-IG") && !record.secretEnc.includes("R-YT"), "no plaintext token at rest");
    assert.equal(record.label, "Instagram @smilecare · YouTube SmileCare");
    const stored = parseCredentials(decryptSecret(record.secretEnc), "direct");
    assert.deepEqual([stored.instagram?.accessToken, stored.youtube?.refreshToken], ["LONG-IG", "R-YT"]);
    assert.deepEqual(await connectedPlatforms(ws.id, "direct"), ["instagram", "youtube"]);
    assert.deepEqual(Object.keys((await repo.listSocialConnections(ws.id))[0]).sort(), ["createdAt", "id", "label", "provider", "status", "workspaceId"], "the browser view has no secret");

    await disconnectPlatform(ws.id, "direct", "instagram");
    assert.deepEqual(await connectedPlatforms(ws.id, "direct"), ["youtube"]);
    assert.equal((await repo.getSocialConnection(ws.id, "direct"))!.label, "YouTube SmileCare");
    await disconnectPlatform(ws.id, "direct", "youtube");
    assert.equal(await repo.getSocialConnection(ws.id, "direct"), null, "the last platform removes the connection");
    assert.deepEqual(await connectedPlatforms(ws.id, "direct"), []);
  });

  it("saves a token the adapter renewed, so the next call does not renew again", async () => {
    process.env.PUBLISH_PROVIDER = "youtube";
    const ws = await workspace();
    const repo = await getRepository();
    await repo.saveSocialConnection(ws.id, { provider: "youtube", label: "SmileCare", secretEnc: encryptSecret(secretOf({ youtube: { refreshToken: "R-ONLY" } })) });

    let refreshes = 0;
    stubFetch((c) => {
      if (c.url === "https://oauth2.googleapis.com/token") {
        refreshes++;
        return Response.json({ access_token: "A-FRESH", expires_in: 3599 });
      }
      return Response.json({ items: [{ snippet: { publishedAt: "2026-10-10T00:00:00Z" }, statistics: { viewCount: "5", likeCount: "1", commentCount: "0" } }] });
    });
    await fetchPostInsights("V", "youtube", await loadPublishAccount(ws.id, "youtube"));
    const record = (await repo.getSocialConnection(ws.id, "youtube"))!;
    assert.equal(record.label, "SmileCare", "the label is kept");
    assert.equal(parseCredentials(decryptSecret(record.secretEnc), "youtube").youtube?.accessToken, "A-FRESH");
    await fetchPostInsights("V", "youtube", await loadPublishAccount(ws.id, "youtube"));
    assert.equal(refreshes, 1);

    // Providers that keep a plain key are loaded without the hook.
    await repo.saveSocialConnection(ws.id, { provider: "ayrshare", label: "x", secretEnc: encryptSecret("PROFILE-KEY") });
    const plain = await loadPublishAccount(ws.id, "ayrshare");
    assert.deepEqual(plain, { profileKey: "PROFILE-KEY" });
    assert.deepEqual(await loadPublishAccount(ws.id, "meta"), {});
  });
});
