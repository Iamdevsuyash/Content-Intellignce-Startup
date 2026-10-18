import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { GET as cronGet } from "../src/app/api/cron/trend-weights/route";
import { DEMO_WORKSPACE_ID, getRepository } from "../src/lib/data";
import { getLearningStore } from "../src/lib/trend-intel/learning-store";
import { clusterKeyOf } from "../src/lib/trend-intel/observe";
import { priorWeights } from "../src/lib/trend-intel/registry";
import { getTrendStore, resetTrendStore } from "../src/lib/trend-intel/store";
import { runWeightsJob } from "../src/lib/trend-intel/weights-job";
import { loadRankWeights, staticWeights, STATIC_WEIGHTS_VERSION } from "../src/lib/trend-intel/weights";
import { buildWorkspaceLocation } from "../src/lib/trend-intel/workspace-location";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const DAY = 86_400_000;
const NOW = Date.parse("2026-10-18T12:00:00Z");
const priors = priorWeights();

const feedbackRows = (n: number, event: "approved" | "dismissed", shares: Record<string, number>, createdAt = NOW - DAY) =>
  Array.from({ length: n }, (_, i) => ({ workspaceId: DEMO_WORKSPACE_ID, scanId: "s", clusterKey: `k${i}`, trendId: `t${i}`, event, contributingSources: shares, createdAt: new Date(createdAt).toISOString() }));

describe("the nightly weights job", () => {
  beforeEach(() => resetTrendStore());

  it("with no data, stores weights equal to the static priors and scans use exactly those", async () => {
    const res = await runWeightsJob(NOW);
    assert.equal(res.version, "w-2026-10-18");
    assert.equal(res.feedbackEvents, 0);
    const loaded = await loadRankWeights();
    assert.equal(loaded.kind, "adaptive");
    assert.deepEqual(loaded.weights, priors);
    assert.deepEqual(staticWeights().weights, priors);
    assert.equal(staticWeights().version, STATIC_WEIGHTS_VERSION);
  });

  it("without any stored version the loader returns the static priors", async () => {
    const w = await loadRankWeights({ industry: "restaurant", stateCode: "IN-MH" });
    assert.equal(w.kind, "static");
    assert.deepEqual(w.weights, priors);
  });

  it("a source that keeps failing loses weight", async () => {
    const store = await getTrendStore();
    for (let d = 5; d >= 1; d--) {
      const day = new Date(NOW - d * DAY).toISOString().slice(0, 10);
      await store.putHealth({ source: "x", geoKey: "IN", day, attempts: 10, ok: 4, empty: 0, error: 6, http429: 3, latencySamples: [100], p50Ms: 100, p95Ms: 100, itemCount: 5, newestItemAgeH: 2 });
      await store.putHealth({ source: "google-news", geoKey: "IN", day, attempts: 10, ok: 10, empty: 0, error: 0, http429: 0, latencySamples: [100], p50Ms: 100, p95Ms: 100, itemCount: 20, newestItemAgeH: 1 });
    }
    await runWeightsJob(NOW);
    const w = (await loadRankWeights()).weights;
    assert.ok(Math.abs(w.x - priors.x * 0.8) < 1e-9, "a failing source drops by the daily limit on the first night");
    assert.ok(w.x < priors.x);
    assert.equal(w["google-news"], priors["google-news"]);
  });

  it("feedback moves the weight of the sources behind approved trends, by scope", async () => {
    const trendStore = await getTrendStore();
    const learning = await getLearningStore();
    await trendStore.upsertPrimaryLocation(DEMO_WORKSPACE_ID, buildWorkspaceLocation({ city: "Lucknow", stateCode: "IN-UP", confirm: true })!);
    const ws = await (await getRepository()).getWorkspace(DEMO_WORKSPACE_ID);
    assert.ok(ws);
    await learning.addFeedback([...feedbackRows(80, "approved", { "google-news": 1 }), ...feedbackRows(80, "dismissed", { "google-suggest": 1 })]);
    const res = await runWeightsJob(NOW);
    assert.ok(res.scopes.includes("global") && res.scopes.includes(`industry:${ws.industry}`) && res.scopes.includes("state:IN-UP") && res.scopes.includes(`industry-state:${ws.industry}:IN-UP`));
    const global = await loadRankWeights();
    assert.ok(global.weights["google-news"] > priors["google-news"]);
    assert.ok(global.weights["google-news"] <= priors["google-news"] * 1.2 + 1e-9, "the first night moves at most 20 % from the prior");
    assert.ok(global.weights["google-suggest"] < priors["google-suggest"]);
    // The business sits in a scope with plenty of events, so that scope is used.
    const local = await loadRankWeights({ industry: ws.industry, stateCode: "IN-UP" });
    assert.equal(local.scope, `industry-state:${ws.industry}:IN-UP`);
    assert.ok(local.version.startsWith("w-2026-10-18@industry-state"));
    // Another industry has no data of its own and falls back to a scope that does.
    const other = await loadRankWeights({ industry: "fitness", stateCode: "IN-KL" });
    assert.equal(other.scope, "global");
  });

  it("changes at most 20 % a day", async () => {
    const learning = await getLearningStore();
    await learning.addFeedback(feedbackRows(300, "approved", { "google-news": 1 }));
    await runWeightsJob(NOW);
    const day1 = (await loadRankWeights()).weights["google-news"];
    await learning.addFeedback(feedbackRows(3000, "approved", { "google-news": 1 }, NOW));
    await runWeightsJob(NOW + DAY);
    const day2 = (await loadRankWeights()).weights["google-news"];
    assert.ok(day2 <= day1 * 1.2 + 1e-9, `${day2} vs ${day1}`);
    assert.ok(day2 >= day1 * 0.8 - 1e-9);
  });

  it("re-running on the same day replaces the rows instead of duplicating them", async () => {
    const a = await runWeightsJob(NOW);
    const b = await runWeightsJob(NOW + 3_600_000);
    assert.equal(a.version, b.version);
    assert.equal((await (await getLearningStore()).listReliability(a.version)).length, a.rows);
  });

  it("records lead-lag and self-consistency from observations", async () => {
    const learning = await getLearningStore();
    const H = 3_600_000;
    const obs = (source: string, title: string, at: number, rank: number, geoKey = "IN") => ({ source, geoKey, signalId: `${source}:${title}`, kind: "topic", title, sourceRank: rank, observedAt: new Date(at).toISOString() });
    const t0 = NOW - 2 * DAY;
    await learning.addObservations([
      obs("x", "alpha topic", t0, 1),
      obs("google-trends", "alpha topic", t0 + 6 * H, 1),
      obs("x", "beta topic", t0 + H, 2),
      obs("google-trends", "beta topic", t0 + 7 * H, 2),
      // two days of lists for x: same order yesterday and today
      obs("x", "alpha topic", NOW - 3 * H, 1),
      obs("x", "beta topic", NOW - 3 * H, 2),
    ]);
    await runWeightsJob(NOW);
    const row = (await learning.listReliability()).find((r) => r.source === "x" && r.scope === "global")!;
    assert.equal(row.leadLagHours, 6);
    assert.ok(row.agreementRbo !== undefined && row.agreementRbo > 0.99, "identical consecutive lists");
    assert.ok(clusterKeyOf("alpha topic").length > 0);
  });

  it("credits a published post that beat its workspace median", async () => {
    const learning = await getLearningStore();
    const rows = (event: "published" | "approved") =>
      Array.from({ length: 60 }, (_, i) => ({ workspaceId: DEMO_WORKSPACE_ID, scanId: "s", clusterKey: `k${i}`, trendId: `t${i}`, event, contributingSources: { "google-news": 1 }, generationId: `g${event}${i}`, createdAt: new Date(NOW - DAY).toISOString() }));
    await learning.addFeedback(rows("published"));
    for (let i = 0; i < 60; i++) await learning.putPostLink({ workspaceId: DEMO_WORKSPACE_ID, generationId: `gpublished${i}`, scanId: "s", clusterKey: `k${i}`, trendId: `t${i}`, contributingSources: { "google-news": 1 }, engagementRatio: 1.6, createdAt: new Date(NOW - DAY).toISOString() });
    await runWeightsJob(NOW);
    const withBonus = (await loadRankWeights()).weights["google-news"];
    resetTrendStore();
    await (await getLearningStore()).addFeedback(rows("published"));
    await runWeightsJob(NOW);
    const without = (await loadRankWeights()).weights["google-news"];
    assert.ok(withBonus >= without);
  });
});

describe("Thompson sampling at ranking time", () => {
  beforeEach(() => resetTrendStore());
  afterEach(() => {
    delete process.env.TREND_THOMPSON;
  });
  it("is off by default, and seeded per scan when on", async () => {
    const learning = await getLearningStore();
    const fb = [...feedbackRows(6, "approved", { "google-news": 1 }), ...feedbackRows(54, "dismissed", { "google-news": 1 })];
    await learning.addFeedback(fb);
    await runWeightsJob(NOW);
    assert.equal((await loadRankWeights({ seed: 1 })).kind, "adaptive");
    process.env.TREND_THOMPSON = "true";
    const a = await loadRankWeights({ seed: 1 });
    const a2 = await loadRankWeights({ seed: 1 });
    const b = await loadRankWeights({ seed: 99 });
    assert.equal(a.kind, "thompson");
    assert.deepEqual(a.weights, a2.weights, "same seed, same weights");
    assert.notDeepEqual(a.weights, b.weights, "different scan, different draw");
    assert.ok(a.version.endsWith("+ts"));
    assert.equal((await loadRankWeights()).kind, "adaptive", "no seed, no sampling");
  });
});

describe("cron endpoint", () => {
  const prev = process.env.CRON_SECRET;
  afterEach(() => {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  });
  it("refuses requests without the secret, including when none is configured", async () => {
    delete process.env.CRON_SECRET;
    assert.equal((await cronGet(new Request("http://x/api/cron/trend-weights"))).status, 401);
    process.env.CRON_SECRET = "s3cret";
    assert.equal((await cronGet(new Request("http://x/api/cron/trend-weights"))).status, 401);
    assert.equal((await cronGet(new Request("http://x/api/cron/trend-weights", { headers: { authorization: "Bearer wrong!" } }))).status, 401);
  });
  it("accepts the secret and skips cleanly without a database", async () => {
    process.env.CRON_SECRET = "s3cret";
    const res = await cronGet(new Request("http://x/api/cron/trend-weights", { headers: { authorization: "Bearer s3cret" } }));
    assert.equal(res.status, 200);
    assert.match(JSON.stringify(await res.json()), /No database configured/);
  });
});
