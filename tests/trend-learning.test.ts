import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { DEMO_WORKSPACE_ID, getRepository } from "../src/lib/data";
import { logTrendFeedback, recordGenerationEvent, recordTrendGeneration } from "../src/lib/trend-intel/feedback";
import { clearTrendCache } from "../src/lib/trend-intel/http";
import { getLearningStore } from "../src/lib/trend-intel/learning-store";
import { clusterKeyOf, contributionShares, recordObservations, scrubHandles, toClusterRow, toObservation } from "../src/lib/trend-intel/observe";
import { priorWeights } from "../src/lib/trend-intel/registry";
import { signalId } from "../src/lib/trend-intel/text";
import { runTrendScan, startTrendScan, STATIC_WEIGHTS_VERSION } from "../src/lib/trend-intel/service";
import { resetTrendStore } from "../src/lib/trend-intel/store";
import type { RankedTrend, SourceReport, TrendScanContent, TrendSignal } from "../src/lib/trend-intel/types";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const NOW = Date.parse("2026-10-18T10:00:00Z");

function signal(over: Partial<TrendSignal> & Pick<TrendSignal, "source" | "title">): TrendSignal {
  return { id: signalId(over.source, over.title), kind: "topic", hashtags: [], locality: { level: "city", name: "Pune" }, metrics: {}, fetchedAt: new Date(NOW).toISOString(), geoKey: "IN-MH:pune", ...over };
}

function trend(title: string, signals: TrendSignal[]): RankedTrend {
  return { id: `t:${title}`, title, kind: "topic", score: 70, momentum: 60, locality: { level: "city", name: "Pune" }, sources: [...new Set(signals.map((s) => s.source))], hashtags: [], safety: { safe: true }, relevance: 50, signals };
}

describe("privacy scrubbing", () => {
  it("removes @mentions and reddit user names but keeps hashtags", () => {
    assert.equal(scrubHandles("Thanks @dr_sharma for the tip #dentist"), "Thanks for the tip #dentist");
    assert.equal(scrubHandles("posted by u/some-user in r/pune"), "posted by in r/pune");
    assert.ok(!scrubHandles("(@someone) says hi").includes("@"));
    assert.equal(scrubHandles("email a@b.com stays"), "email a@b.com stays");
  });
  it("observations never carry a handle", () => {
    const o = toObservation(signal({ source: "x", title: "Match talk with @cricketguy #IndVsAus", metrics: { views: 5000, rank: 2 } }), "IN", NOW);
    assert.ok(!/@\w/.test(JSON.stringify(o)));
    assert.equal(o.rawVolume, 5000);
    assert.equal(o.sourceRank, 2);
    assert.equal(o.observedAt, "2026-10-18T10:00:00.000Z");
  });
  it("takes the volume from views, then searches, then posts", () => {
    assert.equal(toObservation(signal({ source: "google-trends", title: "a", metrics: { searches: 200 } }), "IN", NOW).rawVolume, 200);
    assert.equal(toObservation(signal({ source: "instagram", title: "b", metrics: { posts: 9 } }), "IN", NOW).rawVolume, 9);
    assert.equal(toObservation(signal({ source: "calendar", title: "c", kind: "event", metrics: { intensity: 80 } }), "IN", NOW).intensity, 80);
  });
});

describe("cluster keys and contribution shares", () => {
  it("keys are stable across case, punctuation and handles", () => {
    assert.equal(clusterKeyOf("Diwali  Sale!"), clusterKeyOf("diwali sale"));
    assert.equal(clusterKeyOf("Diwali sale @shop"), clusterKeyOf("diwali sale"));
    assert.notEqual(clusterKeyOf("Diwali sale"), clusterKeyOf("Holi sale"));
  });
  it("shares sum to 1 and favour the better-ranked source", () => {
    const t = trend("x", [signal({ source: "google-trends", title: "x", sourceRank: 1 }), signal({ source: "reddit", title: "x", sourceRank: 40 })]);
    const s = contributionShares(t);
    assert.ok(Math.abs(Object.values(s).reduce((a, b) => a + b, 0) - 1) < 1e-5);
    assert.ok(s["google-trends"] > s.reddit);
  });
  it("uses a source's best signal and handles a single source", () => {
    const t = trend("x", [signal({ source: "x", title: "x", sourceRank: 5 }), signal({ source: "x", title: "x2", sourceRank: 2 })]);
    assert.deepEqual(contributionShares(t), { x: 1 });
    assert.deepEqual(contributionShares({ signals: [] }), {});
  });
  it("cluster rows carry the scan, workspace and safety flag", () => {
    const row = toClusterRow({ ...trend("Holi sale", []), safety: { safe: false, reason: "politics" } }, "ws", "scan", NOW, "politics");
    assert.deepEqual([row.workspaceId, row.scanId, row.safe, row.safetyLabel], ["ws", "scan", false, "politics"]);
    assert.equal(row.clusterKey, clusterKeyOf("Holi sale"));
  });
});

describe("recording", () => {
  beforeEach(() => resetTrendStore());
  const report = (source: SourceReport["source"], over: Partial<SourceReport> = {}): SourceReport => ({ source, label: source, status: "ok", count: 1, latencyMs: 10, ...over });

  it("logs observations only for sources that were really fetched", async () => {
    const signals = [signal({ source: "google-news", title: "fresh" }), signal({ source: "google-trends", title: "from cache" }), signal({ source: "x", title: "failed" })];
    const n = await recordObservations(signals, [report("google-news"), report("google-trends", { cached: true }), report("x", { status: "error" })], NOW);
    assert.equal(n, 1);
    const rows = await (await getLearningStore()).listObservations({ sinceMs: 0 });
    assert.deepEqual(rows.map((r) => r.title), ["fresh"]);
    assert.equal(rows[0].geoKey, "IN-MH:pune");
  });
});

describe("feedback events", () => {
  beforeEach(() => resetTrendStore());
  const a = trend("Diwali sale", [signal({ source: "google-trends", title: "Diwali sale", sourceRank: 1 }), signal({ source: "calendar", title: "Diwali", sourceRank: 1 })]);
  const b = trend("Dental camp", [signal({ source: "google-news", title: "Dental camp", sourceRank: 3 })]);
  const content = { trends: [a, b], matches: [] } as unknown as TrendScanContent;

  it("logs shown with positions, dismissed and accepted, with source shares", async () => {
    const res = await logTrendFeedback({
      workspaceId: "ws1",
      userId: "u1",
      scanId: "s1",
      content,
      now: NOW,
      items: [
        { trendId: a.id, event: "shown", position: 0 },
        { trendId: b.id, event: "shown", position: 1 },
        { trendId: b.id, event: "dismissed", position: 1 },
        { trendId: a.id, event: "accepted", position: 0 },
        { trendId: "missing", event: "shown" },
        { trendId: a.id, event: "exploded" },
      ],
    });
    assert.deepEqual(res, { logged: 4, skipped: 2 });
    const rows = await (await getLearningStore()).listFeedback({ workspaceId: "ws1" });
    assert.deepEqual(rows.map((r) => [r.event, r.position]), [["shown", 0], ["shown", 1], ["dismissed", 1], ["accepted", 0]]);
    assert.deepEqual(Object.keys(rows[0].contributingSources).sort(), ["calendar", "google-trends"]);
    assert.equal(rows[0].clusterKey, clusterKeyOf("Diwali sale"));
    assert.equal(rows[0].userId, "u1");
  });

  it("feedback is scoped to the workspace", async () => {
    await logTrendFeedback({ workspaceId: "ws1", userId: null, scanId: "s1", content, items: [{ trendId: a.id, event: "shown" }], now: NOW });
    assert.equal((await (await getLearningStore()).listFeedback({ workspaceId: "ws2" })).length, 0);
  });

  it("generation links the post to its trend, and approved / published follow the link", async () => {
    await recordTrendGeneration({ workspaceId: "ws1", userId: "u1", scanId: "s1", trend: a, trendId: a.id, title: a.title, generationId: "gen1", now: NOW });
    const store = await getLearningStore();
    const link = await store.getPostLinkByGeneration("ws1", "gen1");
    assert.equal(link?.clusterKey, clusterKeyOf("Diwali sale"));
    assert.ok(link && Math.abs(Object.values(link.contributingSources).reduce((x, y) => x + y, 0) - 1) < 1e-5);

    assert.equal(await recordGenerationEvent("ws1", "u1", "gen1", "approved", NOW + 1000), true);
    assert.equal(await recordGenerationEvent("ws1", "u1", "gen1", "published", NOW + 2000), true);
    assert.equal((await store.getPostLinkByGeneration("ws1", "gen1"))?.publishedAt, new Date(NOW + 2000).toISOString());
    assert.equal(await recordGenerationEvent("ws1", "u1", "unrelated-generation", "approved"), false, "posts that did not come from a trend are ignored");
    assert.equal(await recordGenerationEvent("ws2", "u2", "gen1", "approved"), false, "another workspace cannot log against this link");

    const events = (await store.listFeedback({ workspaceId: "ws1" })).map((r) => r.event);
    assert.deepEqual(events, ["generated", "approved", "published"]);
  });

  it("approved and published are only accepted with a generation id", async () => {
    const res = await logTrendFeedback({ workspaceId: "ws1", userId: null, scanId: "s1", content, items: [{ trendId: a.id, event: "approved" }, { event: "published" }], now: NOW });
    assert.deepEqual(res, { logged: 0, skipped: 2 });
  });

  it("no stored row contains an author or handle", async () => {
    await logTrendFeedback({ workspaceId: "ws1", userId: null, scanId: "s1", content, items: [{ trendId: a.id, event: "shown" }], now: NOW });
    const store = await getLearningStore();
    const all = JSON.stringify([await store.listFeedback({}), await store.listObservations({ sinceMs: 0 }), await store.listClusters("ws1", 0)]);
    assert.ok(!/author|username|handle|@\w/i.test(all));
  });
});

describe("a persisted scan records what it learned", () => {
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  const realInfo = console.info;
  beforeEach(() => {
    clearTrendCache();
    resetTrendStore();
    console.warn = () => {};
    console.info = () => {};
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
    console.info = realInfo;
  });

  it("saves rank version, weights, observations and clusters without changing the scan result", async () => {
    globalThis.fetch = (async (input: string | URL) => {
      const url = new URL(String(input));
      if (url.host === "geocoding-api.open-meteo.com") return Response.json({ results: [] });
      if (url.host === "news.google.com") return new Response("<rss><item><title>Dental camp draws families - Local Times</title><source>Local Times</source></item></rss>");
      return new Response("nope", { status: 404 });
    }) as typeof fetch;
    const prev = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
    try {
      const scan = await startTrendScan(DEMO_WORKSPACE_ID);
      const done = await runTrendScan(DEMO_WORKSPACE_ID, scan.id, { sources: ["google-news", "calendar"], now: NOW });
      assert.equal(done?.status, "ready");
      assert.equal(done?.rankVersion, "v1");
      assert.equal(done?.weightsVersion, STATIC_WEIGHTS_VERSION);
      assert.deepEqual(done?.weightsSnapshot, priorWeights());
      const store = await getLearningStore();
      const obs = await store.listObservations({ sinceMs: 0 });
      assert.ok(obs.some((o) => o.source === "google-news" && o.title === "Dental camp draws families"));
      const clusters = await store.listClusters(DEMO_WORKSPACE_ID, 0);
      assert.ok(clusters.length >= 1 && clusters.every((c) => c.scanId === scan.id));
      const repoScan = await (await getRepository()).getLatestTrendScan(DEMO_WORKSPACE_ID);
      assert.equal(repoScan?.id, scan.id);
    } finally {
      if (prev === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = prev;
    }
  });
});
