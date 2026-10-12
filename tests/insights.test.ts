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
import { syncPublicationInsights } from "../src/lib/publish/insights";
import { learnedFromPosts } from "../src/lib/analytics/learned";
import type { Post, Publication } from "../src/lib/types";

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
