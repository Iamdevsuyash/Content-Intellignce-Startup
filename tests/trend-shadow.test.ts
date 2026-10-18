import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { DEMO_WORKSPACE_ID } from "../src/lib/data";
import { loadBaselines, scopeKeys } from "../src/lib/trend-intel/baselines";
import { clearTrendCache } from "../src/lib/trend-intel/http";
import { getLearningStore } from "../src/lib/trend-intel/learning-store";
import { withTargets, parseLocation } from "../src/lib/trend-intel/location";
import { runTrendScan, scanSeed, scanTrends, startTrendScan } from "../src/lib/trend-intel/service";
import { resetTrendStore } from "../src/lib/trend-intel/store";
import type { TrendSignal } from "../src/lib/trend-intel/types";
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Workspace } from "../src/lib/types";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const NOW = Date.parse("2026-10-18T10:00:00Z");

const workspace: Workspace = {
  id: "ws_shadow",
  name: "Kothrud Dental",
  industry: "healthcare-dental",
  location: "Pune, Maharashtra",
  description: "Family dental clinic",
  handle: "@x",
  followers: 0,
  platforms: ["instagram"],
  timezone: "Asia/Kolkata",
  plan: "growth",
  brand: { ...DEFAULT_BRAND, services: ["braces", "teeth whitening"] },
  details: structuredClone(DEFAULT_DETAILS),
};

const rss = (titles: string[]) => `<rss>${titles.map((t, i) => `<item><title>${t}</title><ht:approx_traffic>${(i + 1) * 1000}+</ht:approx_traffic></item>`).join("")}</rss>`;

describe("rank versions through the scan service", () => {
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  const realInfo = console.info;
  let prevProvider: string | undefined;
  beforeEach(() => {
    clearTrendCache();
    resetTrendStore();
    prevProvider = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
    console.warn = () => {};
    console.info = () => {};
    globalThis.fetch = (async (input: string | URL) => {
      const url = new URL(String(input));
      switch (url.host) {
        case "geocoding-api.open-meteo.com":
          return Response.json({ results: [{ name: "Pune", latitude: 18.5, longitude: 73.8, country_code: "IN", country: "India", admin1: "Maharashtra" }] });
        case "trends.google.com":
          return new Response(rss(["dental camp pune", "diwali sale", "ind vs aus", "weather today"]));
        case "news.google.com":
          return new Response("<rss><item><title>Free dental camp at Kothrud draws families - Local Times</title><source>Local Times</source></item><item><title>Diwali sale in Pune markets - Local Times</title><source>Local Times</source></item></rss>");
        case "suggestqueries.google.com":
          return Response.json(["q", ["braces cost in pune", "braces for kids pune"]]);
        default:
          return new Response("nope", { status: 404 });
      }
    }) as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
    console.info = realInfo;
    if (prevProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prevProvider;
    delete process.env.TREND_RANK_V2;
    delete process.env.TREND_SHADOW_MODE;
  });

  const opts = { sources: ["google-trends", "google-news", "google-suggest", "calendar"] as never, now: NOW };

  it("defaults to v1 with no shadow and no extra work", async () => {
    const c = await scanTrends(workspace, { ...opts, noCache: true });
    assert.equal(c.rankVersion, "v1");
    assert.equal(c.shadow, undefined);
    assert.ok(c.trends.every((t) => t.fused === undefined), "v1 results have no v2 fields");
  });

  it("shadow mode serves v1 and stores v2 beside it", async () => {
    const plain = await scanTrends(workspace, { ...opts, noCache: true });
    const shadowed = await scanTrends(workspace, { ...opts, noCache: true, rankConfig: { serve: "v1", shadow: true } });
    assert.deepEqual(shadowed.trends.map((t) => t.id), plain.trends.map((t) => t.id), "the served ranking is untouched by shadow mode");
    assert.deepEqual(shadowed.matches.map((m) => m.trendId), plain.matches.map((m) => m.trendId));
    assert.equal(shadowed.shadow?.rankVersion, "v2");
    assert.ok(shadowed.shadow!.trends.length > 0 && shadowed.shadow!.trends.every((t) => t.signals.length === 0 && t.popularity !== undefined));
    assert.ok(shadowed.shadow!.overlapTop10 >= 0 && shadowed.shadow!.overlapTop10 <= 1);
    assert.equal(shadowed.shadow?.weightsVersion, "static-v1");
  });

  it("serves v2 when asked, with v1 as the shadow", async () => {
    const v2 = await scanTrends(workspace, { ...opts, noCache: true, rankConfig: { serve: "v2", shadow: true } });
    assert.equal(v2.rankVersion, "v2");
    assert.ok(v2.trends.every((t) => t.fused !== undefined));
    assert.equal(v2.shadow?.rankVersion, "v1");
    assert.ok(v2.trends.every((t) => t.score >= 0 && t.score <= 100));
  });

  it("v2 never offers an unsafe trend", async () => {
    globalThis.fetch = (async (input: string | URL) => {
      const url = new URL(String(input));
      if (url.host === "trends.google.com") return new Response(rss(["murder case in pune", "dental camp pune", "braces tips", "festival offers"]));
      if (url.host === "geocoding-api.open-meteo.com") return Response.json({ results: [] });
      return new Response("nope", { status: 404 });
    }) as typeof fetch;
    const c = await scanTrends(workspace, { ...opts, sources: ["google-trends"] as never, noCache: true, rankConfig: { serve: "v2", shadow: false } });
    assert.ok(c.trends.some((t) => t.title === "murder case in pune" && !t.safety.safe));
    assert.ok(c.matches.every((m) => m.title !== "murder case in pune"));
  });

  it("reads the flags from the environment", async () => {
    process.env.TREND_RANK_V2 = "true";
    process.env.TREND_SHADOW_MODE = "true";
    const c = await scanTrends(workspace, { ...opts, noCache: true });
    assert.equal(c.rankVersion, "v2");
    assert.equal(c.shadow?.rankVersion, "v1");
  });

  it("a persisted scan records the version it served", async () => {
    process.env.TREND_RANK_V2 = "1";
    const scan = await startTrendScan(DEMO_WORKSPACE_ID);
    const done = await runTrendScan(DEMO_WORKSPACE_ID, scan.id, { ...opts, noCache: true });
    assert.equal(done?.status, "ready");
    assert.equal(done?.rankVersion, "v2");
    assert.equal(done?.weightsVersion, "static-v1");
  });

  it("the exploration seed is stable per workspace and day", () => {
    assert.equal(scanSeed("ws1", NOW), scanSeed("ws1", NOW + 3_600_000));
    assert.notEqual(scanSeed("ws1", NOW), scanSeed("ws2", NOW));
    assert.notEqual(scanSeed("ws1", NOW), scanSeed("ws1", NOW + 86_400_000));
  });
});

describe("baselines from observations", () => {
  beforeEach(() => resetTrendStore());
  const loc = withTargets({ ...parseLocation("Pune, Maharashtra"), pincode: "411038" });
  const sig = (source: TrendSignal["source"]): TrendSignal => ({ id: `${source}:a`, source, kind: "search", title: "a", hashtags: [], locality: { level: "city", name: "Pune" }, metrics: { searches: 100 }, fetchedAt: "" });

  it("maps scopes to geo keys", () => {
    assert.deepEqual(scopeKeys(loc), { country: "IN", state: "IN-MH", city: "IN-MH:pune" });
  });

  it("is null until a scope has enough history, then comes from the most local scope that does", async () => {
    assert.deepEqual(await loadBaselines([sig("google-trends")], loc, NOW), { "google-trends": null });
    const store = await getLearningStore();
    const rows = (geoKey: string, n: number, volume: number) => Array.from({ length: n }, (_, i) => ({ source: "google-trends", geoKey, signalId: `s${i}`, kind: "search", title: "t", rawVolume: volume + i, observedAt: new Date(NOW - 86_400_000).toISOString() }));
    await store.addObservations(rows("IN-MH", 250, 1000));
    const state = (await loadBaselines([sig("google-trends")], loc, NOW))["google-trends"];
    assert.ok(state && state.n === 250 && Math.abs(state.median - Math.log10(1125)) < 0.05);
    await store.addObservations(rows("IN-MH:pune", 220, 100000));
    const city = (await loadBaselines([sig("google-trends")], loc, NOW))["google-trends"];
    assert.ok(city && city.n === 220 && city.median > 4.9, "the city baseline wins when it is trusted");
  });

  it("ignores observations older than the window", async () => {
    const store = await getLearningStore();
    await store.addObservations(Array.from({ length: 300 }, (_, i) => ({ source: "google-trends", geoKey: "IN-MH", signalId: `s${i}`, kind: "search", title: "t", rawVolume: 500, observedAt: new Date(NOW - 45 * 86_400_000).toISOString() })));
    assert.deepEqual(await loadBaselines([sig("google-trends")], loc, NOW), { "google-trends": null });
  });
});
