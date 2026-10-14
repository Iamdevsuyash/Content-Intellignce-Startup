/**
 * Performance feedback: the insights sync (publications → Posts with real numbers, scheduled posts
 * going live, waiting for numbers, failures isolated), the score a real post gets, and how real
 * posts change what is recommended: small samples count for little, ideas say what was learned, and
 * the AI context names the weakest posts.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, beforeEach, describe, it } from "node:test";
import { accountSignals, shrinkLift } from "../src/lib/analytics/aggregate";
import { engagementRateOf, performanceScoreOf } from "../src/lib/analytics/post-score";
import { summarizeContext, type WorkspaceContext } from "../src/lib/ai/context";
import { encryptSecret } from "../src/lib/crypto/secret-box";
import { getRepository } from "../src/lib/data";
import { getDemoDataset } from "../src/lib/demo/seed";
import { calibrationFor } from "../src/lib/analytics/calibrate";
import { buildDailyMetrics } from "../src/lib/analytics/daily-metrics";
import { postFromInsights, syncPublicationInsights } from "../src/lib/publish/insights";
import { MOCK_ACCOUNT_HISTORY_DAYS, mockPublishProvider } from "../src/lib/publish/providers/mock";
import { syncAccountSnapshots } from "../src/lib/publish/snapshots";
import type { AccountDay } from "../src/lib/publish/types";
import { learnedFromPosts } from "../src/lib/analytics/learned";
import type { DailyMetric, Post, Publication } from "../src/lib/types";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-insights-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
const realFetch = globalThis.fetch;
const realWarn = console.warn;

beforeEach(() => {
  for (const k of ["PUBLISH_PROVIDER", "AYRSHARE_API_KEY", "AYRSHARE_BASE_URL"]) delete process.env[k];
  process.env.SOCIAL_TOKEN_KEY = "test-key";
  console.warn = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
});
after(async () => rm(tmp, { recursive: true, force: true }));

async function workspaceWithPublication(over: Partial<Publication> = {}, provider = "mock") {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "SmileCare", industry: "dental", location: "Varanasi", description: "", handle: "@s", followers: 1, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
  let pub = await repo.createPublication(ws.id, { generationId: "gen_1", assetId: "asset_1", platform: "instagram", provider, caption: "Why do gums bleed? Brush gently.", hashtags: ["gums"], predictedScore: 60 });
  pub = (await repo.updatePublication(ws.id, pub.id, { status: "published", externalId: `ext_${Math.random()}`, publishedAt: new Date().toISOString(), ...over }))!;
  return { repo, ws, pub };
}

describe("What a real post scores", () => {
  it("rates engagement against reach and scores like the rest of the product", () => {
    assert.equal(engagementRateOf({ reach: 1000, likes: 50, comments: 5, shares: 10, saves: 35 }), 10);
    assert.equal(engagementRateOf({ reach: 0, likes: 3, comments: 0, shares: 0, saves: 0 }), 100, "capped, and no division by zero");
    const weak = performanceScoreOf({ reach: 200, likes: 4, comments: 0, shares: 0, saves: 0 });
    const strong = performanceScoreOf({ reach: 20000, likes: 1200, comments: 90, shares: 200, saves: 700 });
    assert.ok(strong > weak + 30, `${weak} vs ${strong}`);
    assert.ok(weak >= 5 && strong <= 99);
  });
});

describe("Insights sync", () => {
  it("turns a published post's numbers into a Post tied to what made it, and refreshes it on the next run", async () => {
    process.env.PUBLISH_PROVIDER = "mock";
    const { repo, ws, pub } = await workspaceWithPublication();
    const first = await syncPublicationInsights();
    assert.equal(first.updated, 1);
    assert.equal(first.failed, 0);
    const [post] = (await repo.listPosts(ws.id)).filter((p) => p.externalId === pub.externalId);
    assert.equal(post.generationId, "gen_1");
    assert.equal(post.platform, "instagram");
    assert.ok(post.reach > 0 && post.engagementRate > 0 && post.performanceScore >= 5);
    assert.equal(post.title, "Why do gums bleed");
    assert.equal(first.predictionError.posts, 1, "the prediction is compared with the outcome");
    assert.ok((first.predictionError.meanAbsolute ?? -1) >= 0);

    await syncPublicationInsights();
    assert.equal((await repo.listPosts(ws.id)).filter((p) => p.externalId === pub.externalId).length, 1, "the same post is updated, not duplicated");
  });

  it("makes a scheduled post live once it has numbers, and leaves one that is not due yet alone", async () => {
    process.env.PUBLISH_PROVIDER = "mock";
    const past = new Date(Date.now() - 3600_000).toISOString();
    const due = await workspaceWithPublication({ status: "scheduled", scheduledFor: past, publishedAt: null });
    const later = await workspaceWithPublication({ status: "scheduled", scheduledFor: new Date(Date.now() + 86_400_000).toISOString(), publishedAt: null });
    const report = await syncPublicationInsights();
    assert.equal(report.wentLive, 1);
    const live = await due.repo.getPublication(due.ws.id, due.pub.id);
    assert.equal(live?.status, "published");
    assert.equal(live?.publishedAt, past);
    assert.equal((await later.repo.getPublication(later.ws.id, later.pub.id))?.status, "scheduled");
    assert.equal((await later.repo.listPosts(later.ws.id)).some((p) => p.externalId === later.pub.externalId), false);
  });

  it("waits while the platform has no numbers, and ignores another provider's posts", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    globalThis.fetch = (async () => Response.json({ status: "error", code: 169 }, { status: 400 })) as typeof fetch;
    const ay = await workspaceWithPublication({}, "ayrshare");
    await workspaceWithPublication({}, "mock");
    const report = await syncPublicationInsights();
    assert.deepEqual([report.checked, report.waiting, report.updated], [1, 1, 0]);
    assert.equal((await ay.repo.listPosts(ay.ws.id)).some((p) => p.externalId === ay.pub.externalId), false);
  });

  it("uses the workspace's profile key, and one failing post does not stop the others", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    const bad = await workspaceWithPublication({}, "ayrshare");
    const good = await workspaceWithPublication({}, "ayrshare");
    await good.repo.saveSocialConnection(good.ws.id, { provider: "ayrshare", label: "", secretEnc: encryptSecret("PK-GOOD") });
    const keys: (string | null)[] = [];
    globalThis.fetch = (async (_url: string | URL, init: RequestInit = {}) => {
      const body = JSON.parse(String(init.body)) as { id: string };
      keys.push(new Headers(init.headers).get("profile-key"));
      if (body.id === bad.pub.externalId) return new Response("boom", { status: 400 }); // not available: waiting
      if (body.id === good.pub.externalId) return Response.json({ status: "success", instagram: { analytics: { viewsCount: 900, reachCount: 700, likeCount: 70, commentsCount: 5, sharesCount: 9, savedCount: 20 }, lastUpdated: new Date().toISOString() } });
      return new Response("?", { status: 500 });
    }) as typeof fetch;
    const report = await syncPublicationInsights();
    assert.equal(report.updated, 1);
    assert.ok(keys.includes("PK-GOOD"), "the connected workspace's own key is used");
    const [post] = (await good.repo.listPosts(good.ws.id)).filter((p) => p.externalId === good.pub.externalId);
    assert.deepEqual([post.reach, post.views, post.likes, post.saves], [700, 900, 70, 20]);
  });

  it("does nothing when publishing is not configured", async () => {
    const report = await syncPublicationInsights();
    assert.deepEqual([report.checked, report.updated], [0, 0]);
  });
});

/* ---------------------------------- recommendations ---------------------------------- */

const post = (over: Partial<Post>): Post => ({ ...getDemoDataset().posts[0], ...over });

describe("Learning from real posts", () => {
  it("pulls a lift based on a few posts toward average", () => {
    assert.equal(shrinkLift(1.5, 3), 1.25);
    assert.equal(shrinkLift(1.5, 30), 1.45);
    assert.equal(shrinkLift(1.5, 0), 1);
    assert.ok(shrinkLift(0.6, 2) > 0.6 && shrinkLift(0.6, 2) < 1);
  });

  it("does not let one lucky post rewrite the recommendations", () => {
    const base = Array.from({ length: 12 }, (_, i) => post({ id: `b${i}`, category: "promotional", engagementRate: 4 }));
    const one = accountSignals([...base, post({ id: "lucky", category: "educational", engagementRate: 12 })]);
    // On its own the lucky post is 2.6× the account average (12 against ~4.6); one post's worth of evidence counts for a quarter of that.
    assert.ok(one.categoryLift.educational! < 1.5, `lift ${one.categoryLift.educational}`);
    assert.equal(one.categoryPosts.educational, 1);
    const many = accountSignals([...base, ...Array.from({ length: 12 }, (_, i) => post({ id: `e${i}`, category: "educational", engagementRate: 12 }))]);
    assert.equal(many.categoryPosts.educational, 12);
    assert.ok(many.categoryLift.educational! > 1.3, "twelve posts say it with confidence");
  });

  it("says what was learned only when there is enough to say", () => {
    const signals = accountSignals([
      ...Array.from({ length: 6 }, (_, i) => post({ id: `e${i}`, category: "educational", engagementRate: 9 })),
      ...Array.from({ length: 6 }, (_, i) => post({ id: `p${i}`, category: "promotional", engagementRate: 3 })),
      post({ id: "t1", category: "trend", engagementRate: 5 }),
    ]);
    assert.match(learnedFromPosts("educational", signals) ?? "", /^Your educational posts earn 1\.\d+× your average engagement \(6 posts\)\.$/);
    assert.match(learnedFromPosts("promotional", signals) ?? "", /earn 0\.\d+×/);
    assert.equal(learnedFromPosts("trend", signals), undefined, "a single post says nothing");
    assert.equal(learnedFromPosts("faq", signals), undefined, "no posts, nothing learned");
  });

  it("names the weakest posts to the AI once there is history", () => {
    const ds = getDemoDataset();
    const ctx = { ...ds, signals: accountSignals(ds.posts) } as unknown as WorkspaceContext;
    const text = summarizeContext(ctx);
    assert.match(text, /WEAKEST POSTS \(avoid repeating\)/);
    const few = summarizeContext({ ...ctx, posts: ds.posts.slice(0, 4) });
    assert.doesNotMatch(few, /WEAKEST POSTS/);
  });
});

/* ---------------------------------- daily account snapshots ---------------------------------- */

const day = (date: string, over: Partial<AccountDay> = {}): AccountDay => ({ date, reach: 100, impressions: 150, engagement: 10, followers: 1000, profileVisits: 5, ...over });
const metric = (date: string, over: Partial<DailyMetric> = {}): DailyMetric => ({ date, reach: 1, impressions: 1, engagement: 1, followers: 500, followerDelta: 0, posts: 0, profileVisits: 0, ...over });
const todayOf = (now: Date) => now.toISOString().slice(0, 10);
const shiftDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

async function connectedWorkspace(platforms: string[] = ["instagram"], provider = "mock") {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "SmileCare", industry: "dental", location: "Varanasi", description: "", handle: "@s", followers: 1, platforms, timezone: "Asia/Kolkata" } as never);
  await repo.saveSocialConnection(ws.id, { provider, label: "", secretEnc: encryptSecret(`PK-${ws.id}`) });
  return { repo, ws };
}

describe("Daily account snapshots", () => {
  it("builds one row per day across platforms, capped to the window, with follower change against the day before", () => {
    const today = "2026-10-14";
    const rows = buildDailyMetrics({
      perPlatform: [
        [day("2026-10-13", { followers: 1000 }), day("2026-10-14", { followers: 1010 }), day("2026-10-15", { followers: 9999 }), day("2026-06-01")],
        [day("2026-10-14", { reach: 50, impressions: null, engagement: null, followers: 200, profileVisits: null })],
      ],
      existing: [metric("2026-10-12", { followers: 990 })],
      postCounts: new Map([["2026-10-14", 2]]),
      today,
    });
    assert.deepEqual(rows.map((r) => r.date), ["2026-10-13", "2026-10-14"], "the future and anything before the 90-day window is dropped");
    const [first, second] = rows;
    assert.equal(first.followerDelta, 10, "against the stored day before it");
    assert.deepEqual([second.reach, second.impressions, second.engagement, second.followers, second.profileVisits, second.posts], [150, 150, 10, 1210, 5, 2], "platforms are added up; a missing figure counts as nothing");
    assert.equal(second.followerDelta, 210, "1210 followers today (1010 + 200) against 1000 yesterday");
    assert.deepEqual(buildDailyMetrics({ perPlatform: [[day("2026-10-14", { reach: null, impressions: null, engagement: null, followers: null, profileVisits: null })]], existing: [], today }), [], "a day with no numbers is not recorded");
  });

  it("recomputes the next stored day's follower change and carries followers over when a platform has none", () => {
    const rows = buildDailyMetrics({ perPlatform: [[day("2026-10-13", { followers: 1100 }), day("2026-10-14", { followers: null })]], existing: [metric("2026-10-14", { followers: 1000, followerDelta: 5 })], today: "2026-10-14" });
    assert.equal(rows.find((r) => r.date === "2026-10-14")?.followers, 1000, "followers carried from the stored day");
    assert.equal(rows.find((r) => r.date === "2026-10-14")?.followerDelta, -100);
    const neighbour = buildDailyMetrics({ perPlatform: [[day("2026-10-13", { followers: 1100 })]], existing: [metric("2026-10-14", { followers: 1000, followerDelta: 5 })], today: "2026-10-14" });
    assert.deepEqual(neighbour.map((r) => [r.date, r.followerDelta]), [["2026-10-13", 0], ["2026-10-14", -100]], "the day after a written day has its change recomputed");
  });

  it("writes yesterday and today for every platform once, and a re-run changes nothing", async () => {
    process.env.PUBLISH_PROVIDER = "mock";
    const { repo, ws } = await connectedWorkspace(["instagram", "facebook"]);
    const now = new Date();
    const today = todayOf(now);
    const first = await syncAccountSnapshots({ now, workspaceId: ws.id });
    assert.deepEqual([first.workspaces, first.written, first.failed, first.skipped], [1, 2, 0, 0]);
    assert.deepEqual(first.range, { from: shiftDays(today, -1), to: today });
    const stored = await repo.listMetrics(ws.id);
    assert.deepEqual(stored.map((m) => m.date), [shiftDays(today, -1), today]);
    const account = { profileKey: `PK-${ws.id}` };
    const fetched = await Promise.all(["instagram", "facebook"].map((p) => mockPublishProvider.fetchAccountInsights!(p as never, {} as never, account, { days: 2, today })));
    const expected = fetched.flatMap((days) => days ?? []).filter((d) => d.date === today);
    const sum = (f: (d: AccountDay) => number | null) => expected.reduce((s, d) => s + (f(d) ?? 0), 0);
    const last = stored[1];
    assert.deepEqual([last.reach, last.impressions, last.engagement, last.followers, last.profileVisits], [sum((d) => d.reach), sum((d) => d.impressions), sum((d) => d.engagement), sum((d) => d.followers), sum((d) => d.profileVisits)]);
    assert.equal(last.followerDelta, 4, "two platforms each gaining 2 followers a day");

    // (The in-memory demo repository shows its demo series until a workspace has its own rows, which skews the very first delta only.)
    await syncAccountSnapshots({ now, workspaceId: ws.id });
    const settled = await repo.listMetrics(ws.id);
    const again = await syncAccountSnapshots({ now, workspaceId: ws.id });
    assert.equal(again.failed, 0);
    assert.equal(settled.length, 2);
    assert.deepEqual(await repo.listMetrics(ws.id), settled, "the same rows, not duplicates");
  });

  it("backfills as far as the provider goes and no further than 90 days", async () => {
    process.env.PUBLISH_PROVIDER = "mock";
    const { repo, ws } = await connectedWorkspace();
    const now = new Date();
    const report = await syncAccountSnapshots({ now, backfill: true, days: 500, workspaceId: ws.id });
    assert.equal(report.requestedDays, 90, "capped at the 90 days platforms keep");
    assert.equal(report.written, MOCK_ACCOUNT_HISTORY_DAYS, "the mock only has 60 days, so 60 rows");
    const stored = await repo.listMetrics(ws.id);
    assert.equal(stored.length, MOCK_ACCOUNT_HISTORY_DAYS);
    assert.equal(stored[0].date, shiftDays(todayOf(now), -(MOCK_ACCOUNT_HISTORY_DAYS - 1)));
    assert.ok(stored.slice(1).every((m) => m.followerDelta === 2), "follower change is worked out day to day");
    const shortened = await syncAccountSnapshots({ now, backfill: true, days: 7, workspaceId: ws.id });
    assert.equal(shortened.written, 7);
    assert.equal((await repo.listMetrics(ws.id)).length, MOCK_ACCOUNT_HISTORY_DAYS, "a shorter backfill refreshes days, it does not remove any");
  });

  it("reads an Ayrshare account as a single snapshot of today", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    const { repo, ws } = await connectedWorkspace(["instagram"], "ayrshare");
    const urls: string[] = [];
    globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
      urls.push(String(url));
      assert.equal(new Headers(init.headers).get("profile-key"), `PK-${ws.id}`);
      return Response.json({ status: "success", instagram: { analytics: { followersCount: 4200, reachCount: 800, impressionsCount: 1300, likeCount: 40, commentsCount: 5, sharesCount: 3, savedCount: 12, profileViewsCount: 66 } } });
    }) as typeof fetch;
    const now = new Date();
    const report = await syncAccountSnapshots({ now, backfill: true, workspaceId: ws.id });
    assert.deepEqual([report.written, report.failed], [1, 0]);
    assert.ok(urls[0].endsWith("/analytics/social"));
    const [row] = await repo.listMetrics(ws.id);
    assert.deepEqual([row.date, row.followers, row.reach, row.impressions, row.engagement, row.profileVisits], [todayOf(now), 4200, 800, 1300, 60, 66]);
  });

  it("writes nothing for a workspace when one of its platforms cannot be read, and leaves others alone", async () => {
    process.env.AYRSHARE_API_KEY = "ay-key";
    const broken = await connectedWorkspace(["instagram", "facebook"], "ayrshare");
    const fine = await connectedWorkspace(["instagram"], "ayrshare");
    const unconnected = await (await getRepository()).createWorkspace(`usr_${Math.random()}`, { name: "No link", industry: "dental", location: "x", description: "", handle: "@n", followers: 1, platforms: ["instagram"], timezone: "UTC" } as never);
    globalThis.fetch = (async (_url: string | URL, init: RequestInit = {}) => {
      const key = new Headers(init.headers).get("profile-key");
      if (key === `PK-${broken.ws.id}`) return new Response("down", { status: 500 });
      return Response.json({ instagram: { analytics: { followersCount: 10, reachCount: 5 } } });
    }) as typeof fetch;
    const realSetTimeout = globalThis.setTimeout;
    globalThis.setTimeout = ((fn: () => void) => realSetTimeout(fn, 0)) as typeof setTimeout; // do not wait out the retry delay
    try {
      const forBroken = await syncAccountSnapshots({ now: new Date(), workspaceId: broken.ws.id });
      assert.equal(forBroken.failed, 1);
      assert.equal(forBroken.written, 0);
      const forFine = await syncAccountSnapshots({ now: new Date(), workspaceId: fine.ws.id });
      assert.equal(forFine.written, 1, "a healthy workspace is still written");
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
    assert.equal((await broken.repo.listMetrics(broken.ws.id)).some((m) => m.date === todayOf(new Date())), false, "no partial total was recorded");
    assert.equal((await syncAccountSnapshots({ now: new Date(), workspaceId: unconnected.id })).workspaces, 0, "a workspace with no account is not looked at");
  });

  it("does nothing when publishing is not configured", async () => {
    const report = await syncAccountSnapshots({ now: new Date() });
    assert.deepEqual([report.workspaces, report.written], [0, 0]);
  });
});

/* ---------------------------------- predictor calibration, end to end ---------------------------------- */

describe("Calibration from published posts", () => {
  async function publishedWith(n: number, predicted: number, actual: number) {
    const { repo, ws } = await workspaceWithPublication();
    for (let i = 0; i < n; i++) {
      const externalId = `cal_${ws.id}_${i}`;
      const at = new Date(Date.now() - (10 + i) * 86_400_000).toISOString();
      const pub = await repo.createPublication(ws.id, { generationId: `g${i}`, assetId: "a", platform: "instagram", provider: "mock", caption: `Post ${i}`, hashtags: [], predictedScore: predicted + (i % 5) * 4 });
      await repo.updatePublication(ws.id, pub.id, { status: "published", externalId, publishedAt: at });
      const insights = { views: 100, reach: 100, likes: 1, comments: 0, shares: 0, saves: 0, avgWatchSec: null, updatedAt: at };
      await repo.upsertPublishedPost(ws.id, { ...postFromInsights({ ...pub, externalId }, ws, false, at, insights), externalId, performanceScore: actual + (i % 5) * 4 });
    }
    return { repo, ws };
  }

  it("stays off until there are enough published posts with results, then says what it applied", async () => {
    const few = await publishedWith(3, 80, 50);
    const off = await calibrationFor(few.ws.id);
    assert.equal(off.applied, false);
    assert.equal(off.samples, 3);

    const enough = await publishedWith(12, 80, 50);
    const on = await calibrationFor(enough.ws.id);
    assert.equal(on.applied, true);
    assert.equal(on.samples, 12);
    assert.ok(on.bias < 0, "predictions ran 30 points too high");
    const ctx = { ...getDemoDataset(), signals: accountSignals(getDemoDataset().posts), calibration: on } as unknown as WorkspaceContext;
    assert.match(summarizeContext(ctx), /PREDICTOR CALIBRATION: Predicted scores are calibrated from 12 of this account's published posts/);
    assert.doesNotMatch(summarizeContext({ ...ctx, calibration: off }), /PREDICTOR CALIBRATION/);
  });
});
