/**
 * Publishing: secret encryption, the Ayrshare adapter (stubbed `fetch`, written to its documented
 * contract), the offline mock, and the service end to end on real offline generations: validation,
 * no double posting, scheduling, failures kept with their reason, the workspace's own profile key,
 * and the Post that links a published item back to what made it.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, beforeEach, describe, it } from "node:test";
import { decryptSecret, encryptSecret } from "../src/lib/crypto/secret-box";
import { getRepository } from "../src/lib/data";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { describePublishConfig, fetchPostInsights, publishPost, resolvePublishConfig, PublishProviderError, type PublishRequest } from "../src/lib/publish";
import { buildPostBody, formatScheduleDate } from "../src/lib/publish/providers/ayrshare";
import { fullCaption, hourIn, PublishRequestError, runPublication, startPublication } from "../src/lib/publish/service";
import { getStorage } from "../src/lib/storage";
import type { Workspace } from "../src/lib/types";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-publishing-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.MUSIC_PROVIDER = "none";
process.env.TTS_PROVIDER = "none";
delete process.env.AI_PROVIDER;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"]) delete process.env[k];

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const ENV = ["PUBLISH_PROVIDER", "AYRSHARE_API_KEY", "AYRSHARE_BASE_URL", "SOCIAL_TOKEN_KEY"];

beforeEach(() => {
  for (const k of ENV) delete process.env[k];
  process.env.SOCIAL_TOKEN_KEY = KEY;
  console.warn = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});
after(async () => rm(tmp, { recursive: true, force: true }));

/** Fonts fail (a fallback font is used); everything else goes to `handler`. */
function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    if (String(url).includes("fonts.g")) return new Response("offline", { status: 503 });
    calls.push({ url: String(url), headers: new Headers(init.headers), body: init.body ? JSON.parse(String(init.body)) : {} });
    return handler(String(url), init);
  }) as typeof fetch;
  return calls;
}

/* ---------------------------------- secrets ---------------------------------- */

describe("Secret encryption", () => {
  it("round-trips, uses a fresh nonce each time, and never contains the plaintext", () => {
    const a = encryptSecret("profile-key-123");
    const b = encryptSecret("profile-key-123");
    assert.notEqual(a, b);
    assert.ok(!a.includes("profile-key-123"));
    assert.match(a, /^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    assert.equal(decryptSecret(a), "profile-key-123");
  });

  it("refuses a tampered value and the wrong key", () => {
    const sealed = encryptSecret("secret");
    const [v, nonce, tag, body] = sealed.split(".");
    assert.throws(() => decryptSecret([v, nonce, tag, Buffer.from("xx").toString("base64url") + body.slice(2)].join(".")), /could not be decrypted/);
    process.env.SOCIAL_TOKEN_KEY = "a-different-key";
    assert.throws(() => decryptSecret(sealed), /could not be decrypted/);
    assert.throws(() => decryptSecret("nonsense"), /Unrecognised/);
  });

  it("needs a key, and accepts a passphrase, hex or base64", () => {
    delete process.env.SOCIAL_TOKEN_KEY;
    assert.throws(() => encryptSecret("x"), /SOCIAL_TOKEN_KEY is not set/);
    for (const key of ["a long passphrase", KEY, Buffer.alloc(32, 7).toString("base64")]) {
      process.env.SOCIAL_TOKEN_KEY = key;
      assert.equal(decryptSecret(encryptSecret("ok")), "ok");
    }
  });
});

/* ---------------------------------- configuration ---------------------------------- */

describe("Publishing configuration", () => {
  it("is off without a key, picks Ayrshare with one, and mock only when asked", () => {
    assert.equal(resolvePublishConfig(), null);
    assert.deepEqual(describePublishConfig(), { enabled: false, provider: null });
    process.env.AYRSHARE_API_KEY = "ay-key";
    assert.deepEqual(resolvePublishConfig(), { provider: "ayrshare", apiKey: "ay-key", baseUrl: undefined });
    process.env.PUBLISH_PROVIDER = "none";
    assert.equal(resolvePublishConfig(), null);
    process.env.PUBLISH_PROVIDER = "mock";
    assert.equal(resolvePublishConfig()?.provider, "mock");
  });
});

/* ---------------------------------- Ayrshare ---------------------------------- */

const req: PublishRequest = { platform: "instagram", caption: "Hello\n\n#smile", mediaUrl: "https://files.test/a.mp4", isVideo: true, idempotencyKey: "key-1" };

describe("Ayrshare adapter", () => {
  it("builds the documented request body", () => {
    assert.deepEqual(buildPostBody(req), { post: "Hello\n\n#smile", platforms: ["instagram"], mediaUrls: ["https://files.test/a.mp4"], isVideo: true, idempotencyKey: "key-1" });
    const yt = buildPostBody({ ...req, platform: "youtube", title: "Why gums bleed", scheduledFor: "2026-11-01T09:30:15.123+05:30" });
    assert.deepEqual(yt.youTubeOptions, { title: "Why gums bleed" });
    assert.equal(yt.scheduleDate, "2026-11-01T04:00:15Z", "UTC, no milliseconds");
    assert.equal(formatScheduleDate("2026-07-08T12:30:00.000Z"), "2026-07-08T12:30:00Z");
  });

  it("posts with the bearer key, and the workspace's profile key when it has one", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    const calls = stubFetch(() => Response.json({ status: "success", id: "AY1", postIds: [{ status: "success", id: "17900", platform: "instagram", postUrl: "https://instagram.com/reel/abc" }] }));
    const result = await publishPost(req, {});
    assert.equal(calls[0].url, "https://api.ayrshare.com/api/post");
    assert.equal(calls[0].headers.get("authorization"), "Bearer ay-key");
    assert.equal(calls[0].headers.get("profile-key"), null);
    assert.deepEqual(result, { externalId: "AY1", permalink: "https://instagram.com/reel/abc", status: "published" });

    await publishPost(req, { profileKey: "PROFILE-9" });
    assert.equal(calls[1].headers.get("profile-key"), "PROFILE-9");
  });

  it("reads the posts[] wrapper used with a profile key, and a scheduled answer", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    stubFetch(() => Response.json({ status: "success", posts: [{ status: "scheduled", id: "AY2", scheduleDate: "2026-11-01T04:00:00Z", refId: "r" }] }));
    const result = await publishPost({ ...req, scheduledFor: "2026-11-01T04:00:00Z" }, { profileKey: "P" });
    assert.deepEqual(result, { externalId: "AY2", permalink: null, status: "scheduled" });
  });

  it("turns Ayrshare's errors into messages, and retries only a server fault", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    let n = 0;
    stubFetch(() => (n++, Response.json({ status: "error", errors: [{ action: "post", status: "error", code: 156, message: "Instagram is not linked. Link it in your Ayrshare dashboard.", platform: "instagram" }], postIds: [] }, { status: 400 })));
    await assert.rejects(() => publishPost(req), /instagram: Instagram is not linked.*\(code 156\)/);
    assert.equal(n, 1, "a rejected post is not retried");

    n = 0;
    stubFetch(() => (n++ === 0 ? new Response("busy", { status: 503 }) : Response.json({ status: "success", id: "AY3", postIds: [] })));
    assert.equal((await publishPost(req)).externalId, "AY3");
    assert.equal(n, 2);

    stubFetch(() => new Response(JSON.stringify({ message: "bad key" }), { status: 401 }));
    await assert.rejects(() => publishPost(req), (e: unknown) => e instanceof PublishProviderError && /rejected the API key/.test(e.message) && !e.retryable);
  });

  it("maps Instagram Reel and YouTube analytics, and says nothing is there yet as null", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    const calls = stubFetch(() => Response.json({ status: "success", instagram: { id: "1", analytics: { playsCount: 900, viewsCount: 1200, reachCount: 800, likeCount: 90, commentsCount: 7, sharesCount: 11, savedCount: 30, igReelsAvgWatchTimeCount: 4200 }, lastUpdated: "2026-10-12T10:00:00Z" } }));
    const ig = await fetchPostInsights("AY1", "instagram");
    assert.deepEqual(calls[0].body, { id: "AY1", platforms: ["instagram"] });
    assert.deepEqual(ig, { views: 1200, reach: 800, likes: 90, comments: 7, shares: 11, saves: 30, avgWatchSec: null, updatedAt: "2026-10-12T10:00:00Z" }, "the undocumented watch-time unit is not used");

    stubFetch(() => Response.json({ status: "success", youtube: { analytics: { views: 500, likes: 40, comments: 3, averageViewDuration: 22, estimatedMinutesWatched: 180 }, lastUpdated: "2026-10-12T10:00:00Z" } }));
    const yt = await fetchPostInsights("AY1", "youtube");
    assert.deepEqual([yt?.views, yt?.likes, yt?.comments, yt?.avgWatchSec, yt?.reach], [500, 40, 3, 22, null]);

    stubFetch(() => Response.json({ status: "error", code: 169 }, { status: 400 }));
    assert.equal(await fetchPostInsights("AY1", "instagram"), null);
    stubFetch(() => Response.json({ status: "success", instagram: {} }));
    assert.equal(await fetchPostInsights("AY1", "instagram"), null);
  });
});

/* ---------------------------------- service ---------------------------------- */

async function finishedPost(platforms: Workspace["platforms"] = ["instagram", "youtube"]) {
  const repo = await getRepository();
  stubFetch(() => new Response("offline", { status: 503 }));
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "SmileCare Dental", industry: "dental", location: "Varanasi, Uttar Pradesh", description: "Family dental clinic", handle: "@smilecare", followers: 100, platforms, timezone: "Asia/Kolkata" } as never);
  const gen = await repo.createGeneration(ws.id, { format: "image_post", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
  const done = await runGeneration(ws.id, gen.id);
  assert.equal(done?.status, "completed", done?.error ?? "");
  return { repo, ws, gen: done! };
}

describe("Publishing a finished post", () => {
  it("publishes through the mock provider, keeps the result, and creates the linked Post", async () => {
    process.env.PUBLISH_PROVIDER = "mock";
    const { repo, ws, gen } = await finishedPost();
    const queued = await startPublication(ws.id, { generationId: gen.id, platform: "instagram" });
    assert.equal(queued.status, "queued");
    assert.equal(queued.assetId, gen.outputAssetId);
    assert.ok(queued.caption.length > 10 && queued.hashtags.length > 0, "the caption and hashtags come from the script");

    const done = (await runPublication(ws.id, queued.id))!;
    assert.equal(done.status, "published");
    assert.match(done.externalId ?? "", /^mock_/);
    assert.match(done.permalink ?? "", /^https:\/\/example\.com\/mock\/instagram\//);
    assert.equal(done.attempts, 1);

    const posts = await repo.listPosts(ws.id);
    const post = posts.find((p) => p.externalId === done.externalId);
    assert.ok(post, "a Post now exists for it");
    assert.equal(post.generationId, gen.id, "tied back to what made it");
    assert.equal(post.platform, "instagram");
    assert.equal(post.format, "image");
    assert.equal(post.reach, 0, "numbers arrive with the insights sync");
  });

  it("does not post the same thing twice to a platform, but allows another platform", async () => {
    process.env.PUBLISH_PROVIDER = "mock";
    const { ws, gen } = await finishedPost();
    await startPublication(ws.id, { generationId: gen.id, platform: "instagram" });
    await assert.rejects(() => startPublication(ws.id, { generationId: gen.id, platform: "instagram" }), (e: unknown) => e instanceof PublishRequestError && e.status === 409 && /already queued on instagram/.test(e.message));
    await assert.doesNotReject(() => startPublication(ws.id, { generationId: gen.id, platform: "youtube" }));
  });

  it("validates what is asked", async () => {
    const { ws, gen } = await finishedPost(["instagram"]);
    await assert.rejects(() => startPublication(ws.id, { generationId: gen.id, platform: "instagram" }), /not set up/);
    process.env.PUBLISH_PROVIDER = "mock";
    await assert.rejects(() => startPublication(ws.id, { generationId: gen.id, platform: "facebook" }), /not one of this business's platforms/);
    await assert.rejects(() => startPublication(ws.id, { generationId: "nope", platform: "instagram" }), (e: unknown) => e instanceof PublishRequestError && e.status === 404);
    await assert.rejects(() => startPublication(ws.id, { generationId: gen.id, platform: "instagram", scheduledFor: new Date(Date.now() + 60_000).toISOString() }), /at least 5 minutes/);
    await assert.rejects(() => startPublication(ws.id, { generationId: gen.id, platform: "instagram", scheduledFor: new Date(Date.now() + 400 * 24 * 3600_000).toISOString() }), /up to a year/);

    const repo = await getRepository();
    const unfinished = await repo.createGeneration(ws.id, { format: "image_post", input: { topic: "Not done", platform: "instagram" } });
    await assert.rejects(() => startPublication(ws.id, { generationId: unfinished.id, platform: "instagram" }), (e: unknown) => e instanceof PublishRequestError && e.status === 409);
  });

  it("schedules for later: scheduled, and no Post until it goes live", async () => {
    process.env.PUBLISH_PROVIDER = "mock";
    const { repo, ws, gen } = await finishedPost();
    const when = new Date(Date.now() + 3 * 3600_000).toISOString();
    const queued = await startPublication(ws.id, { generationId: gen.id, platform: "instagram", scheduledFor: when });
    assert.equal(queued.scheduledFor, when);
    const done = (await runPublication(ws.id, queued.id))!;
    assert.equal(done.status, "scheduled");
    assert.equal(done.publishedAt, null);
    assert.equal((await repo.listPosts(ws.id)).some((p) => p.externalId === done.externalId), false);
  });

  it("keeps a failure with its reason, and a new attempt can follow", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    const { repo, ws, gen } = await finishedPost();
    const first = await startPublication(ws.id, { generationId: gen.id, platform: "instagram" });
    const failed = (await runPublication(ws.id, first.id))!;
    assert.equal(failed.status, "failed");
    assert.match(failed.error ?? "", /Supabase storage/, "local storage cannot give the platform a link to download");

    // With a downloadable link, the next attempt works; the failed one stays as history.
    const storage = await getStorage();
    const original = storage.signedUrl;
    storage.signedUrl = async () => "https://files.test/post.jpg";
    try {
      const calls = stubFetch(() => Response.json({ status: "success", id: "AY9", postIds: [{ platform: "instagram", id: "1", postUrl: "https://instagram.com/p/x" }] }));
      const second = await startPublication(ws.id, { generationId: gen.id, platform: "instagram" });
      const live = (await runPublication(ws.id, second.id))!;
      assert.equal(live.status, "published");
      assert.equal(calls[0].body.isVideo, false);
      assert.deepEqual(calls[0].body.mediaUrls, ["https://files.test/post.jpg"]);
      assert.equal((await repo.listPublications(ws.id, { generationId: gen.id })).length, 2);
    } finally {
      storage.signedUrl = original;
    }
  });

  it("acts as the workspace's own profile when it has connected one, without ever storing the key in the clear", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    const { repo, ws, gen } = await finishedPost();
    await repo.saveSocialConnection(ws.id, { provider: "ayrshare", label: "SmileCare", secretEnc: encryptSecret("PROFILE-KEY-777") });
    const stored = await repo.getSocialConnection(ws.id, "ayrshare");
    assert.ok(!stored!.secretEnc.includes("PROFILE-KEY-777"));
    assert.deepEqual(Object.keys((await repo.listSocialConnections(ws.id))[0]).sort(), ["createdAt", "id", "label", "provider", "status", "workspaceId"], "the browser view has no secret");

    const storage = await getStorage();
    const original = storage.signedUrl;
    storage.signedUrl = async () => "https://files.test/post.jpg";
    try {
      const calls = stubFetch(() => Response.json({ status: "success", posts: [{ status: "success", id: "AYP", postIds: [{ platform: "instagram", id: "1", postUrl: "https://instagram.com/p/y" }] }] }));
      const pub = await startPublication(ws.id, { generationId: gen.id, platform: "instagram" });
      assert.equal((await runPublication(ws.id, pub.id))?.status, "published");
      assert.equal(calls[0].headers.get("profile-key"), "PROFILE-KEY-777");
      await repo.deleteSocialConnection(ws.id, "ayrshare");
      assert.equal(await repo.getSocialConnection(ws.id, "ayrshare"), null);
    } finally {
      storage.signedUrl = original;
    }
  });
});

describe("Small helpers", () => {
  it("joins the caption and hashtags", () => {
    assert.equal(fullCaption(" Hello there ", ["smile", "#care"]), "Hello there\n\n#smile #care");
    assert.equal(fullCaption("Only words", []), "Only words");
  });
  it("finds the local hour in the business's time zone", () => {
    assert.equal(hourIn("Asia/Kolkata", new Date("2026-10-12T13:30:00Z")), 19);
    assert.equal(hourIn("Not/AZone", new Date("2026-10-12T13:30:00Z")), 13);
    assert.equal(hourIn(undefined, new Date("2026-10-12T00:10:00Z")), 0);
  });
});
