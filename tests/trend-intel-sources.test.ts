import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { collectSignals } from "../src/lib/trend-intel/collect";
import { cacheGeoKey, geoKeyChain, geoKeyForLocality, slug, toGeoLevel } from "../src/lib/trend-intel/geo";
import { foldRun, newestAgeHours, percentile, utcDay } from "../src/lib/trend-intel/health";
import { clearTrendCache } from "../src/lib/trend-intel/http";
import { parseLocation } from "../src/lib/trend-intel/location";
import { SOURCE_WEIGHT } from "../src/lib/trend-intel/rank";
import { priorWeights, resolveEnabledSources, SOURCE_REGISTRY, sourceSkipReason } from "../src/lib/trend-intel/registry";
import { cachedSourceFetch, queryHash } from "../src/lib/trend-intel/source-cache";
import { getTrendStore, resetTrendStore } from "../src/lib/trend-intel/store";
import type { TrendQuery } from "../src/lib/trend-intel/types";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const pune = parseLocation("Pune, Maharashtra");

const query = (): TrendQuery => ({ location: pune, industry: "healthcare-dental", keywords: ["dentist"], seedHashtags: ["dentist"], subreddits: [], limit: 10 });

describe("source registry", () => {
  it("turns the legally risky sources off by default and keeps the official ones", () => {
    const { enabled } = resolveEnabledSources(undefined);
    for (const id of ["google-trends", "google-news", "google-suggest", "local-conditions", "youtube-shorts", "calendar"] as const) assert.ok(enabled.has(id), id);
    for (const id of ["linkedin", "memes", "x", "instagram", "reddit"] as const) assert.ok(!enabled.has(id), id);
  });

  it("opts in with ids, removes with '-', accepts 'all' and reports unknown ids", () => {
    assert.ok(resolveEnabledSources("reddit").enabled.has("reddit"));
    assert.ok(!resolveEnabledSources("-google-news").enabled.has("google-news"));
    assert.equal(resolveEnabledSources("all").enabled.size, Object.keys(SOURCE_REGISTRY).length);
    assert.deepEqual(resolveEnabledSources("nope, x").unknown, ["nope"]);
  });

  it("prior weights equal the v1 static weights exactly", () => {
    const prior = priorWeights();
    for (const [id, w] of Object.entries(SOURCE_WEIGHT)) assert.equal(prior[id as keyof typeof prior], w, id);
  });

  it("asks for a YouTube key and nothing else", () => {
    assert.equal(sourceSkipReason("youtube-shorts", {}), "needs YOUTUBE_API_KEY");
    assert.equal(sourceSkipReason("youtube-shorts", { YOUTUBE_API_KEY: "k" }), null);
    assert.equal(sourceSkipReason("google-news", {}), null);
  });

  it("YouTube is marked downgraded with a 6 hour TTL", () => {
    assert.equal(SOURCE_REGISTRY["youtube-shorts"].legalStatus, "downgraded");
    assert.equal(SOURCE_REGISTRY["youtube-shorts"].ttlMinutes, 360);
  });

  it("per-source TTLs follow the brief", () => {
    const ttl = (id: keyof typeof SOURCE_REGISTRY) => SOURCE_REGISTRY[id].ttlMinutes;
    assert.deepEqual([ttl("google-trends"), ttl("google-news"), ttl("local-conditions"), ttl("google-suggest"), ttl("calendar")], [15, 30, 60, 1440, 1440]);
  });
});

describe("geo keys", () => {
  it("builds a hierarchy from country to city", () => {
    assert.deepEqual(geoKeyChain(pune), ["IN", "IN-MH", "IN-MH:pune"]);
  });
  it("slugs accents and spaces", () => {
    assert.equal(slug("  Kolkāta / West Bengal "), "kolkata-west-bengal");
  });
  it("keys a source by the most local level it can use", () => {
    assert.equal(cacheGeoKey("google-trends", pune), "IN-MH");
    assert.equal(cacheGeoKey("google-news", pune), "IN-MH:pune");
    assert.equal(cacheGeoKey("memes", pune), "IN");
  });
  it("maps locality levels", () => {
    assert.equal(toGeoLevel("region"), "state");
    assert.equal(geoKeyForLocality("region", pune), "IN-MH");
    assert.equal(geoKeyForLocality("global", pune), "IN");
  });
});

describe("source health counters", () => {
  const day = "2026-10-18";
  it("computes percentiles", () => {
    assert.equal(percentile([], 0.5), 0);
    assert.equal(percentile([10, 20, 30, 40], 0.5), 20);
    assert.equal(percentile([10, 20, 30, 40], 0.95), 40);
  });
  it("folds runs into a day row", () => {
    let row = foldRun(null, { source: "google-news", geoKey: "IN-MH:pune", outcome: "ok", latencyMs: 100, itemCount: 12, newestItemAgeH: 3 }, day);
    row = foldRun(row, { source: "google-news", geoKey: "IN-MH:pune", outcome: "error", latencyMs: 900, itemCount: 0, http429: true }, day);
    row = foldRun(row, { source: "google-news", geoKey: "IN-MH:pune", outcome: "empty", latencyMs: 200, itemCount: 0 }, day);
    assert.deepEqual([row.attempts, row.ok, row.error, row.empty, row.http429], [3, 1, 1, 1, 1]);
    assert.equal(row.p50Ms, 200);
    assert.equal(row.p95Ms, 900);
    assert.equal(row.itemCount, 0, "an empty answer replaces the size");
    assert.equal(row.newestItemAgeH, 3, "freshness survives runs without dated items");
  });
  it("an error does not overwrite the last good item count", () => {
    let row = foldRun(null, { source: "x", geoKey: "IN", outcome: "ok", latencyMs: 5, itemCount: 7 }, day);
    row = foldRun(row, { source: "x", geoKey: "IN", outcome: "error", latencyMs: 5, itemCount: 0 }, day);
    assert.equal(row.itemCount, 7);
  });
  it("measures the age of the newest dated item", () => {
    const now = Date.parse("2026-10-18T12:00:00Z");
    assert.equal(newestAgeHours([{ publishedAt: "2026-10-18T09:00:00Z" }, { publishedAt: "2026-10-17T09:00:00Z" }, {}], now), 3);
    assert.equal(newestAgeHours([{}], now), undefined);
    assert.equal(utcDay(now), "2026-10-18");
  });
});

describe("shared source cache", () => {
  beforeEach(() => resetTrendStore());
  const key = { source: "google-news", geoKey: "IN-MH:pune", lang: "en", queryHash: "h1" };

  it("serves the second call from the cache", async () => {
    let calls = 0;
    const fetcher = async () => (++calls, { signals: ["a"] });
    const first = await cachedSourceFetch(key, 60_000, fetcher);
    const second = await cachedSourceFetch(key, 60_000, fetcher);
    assert.equal(calls, 1);
    assert.equal(first.cached, false);
    assert.equal(second.cached, true);
    assert.deepEqual(second.value, { signals: ["a"] });
  });

  it("shares one fetch between concurrent callers (single-flight)", async () => {
    let calls = 0;
    const fetcher = async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 30));
      return { signals: [1] };
    };
    const [a, b, c] = await Promise.all([cachedSourceFetch(key, 60_000, fetcher), cachedSourceFetch(key, 60_000, fetcher), cachedSourceFetch(key, 60_000, fetcher)]);
    assert.equal(calls, 1);
    assert.deepEqual([a.value, b.value, c.value], [{ signals: [1] }, { signals: [1] }, { signals: [1] }]);
  });

  it("does not store what shouldStore rejects and does not cache failures", async () => {
    let calls = 0;
    const empty = async () => (++calls, { signals: [] as number[] });
    await cachedSourceFetch(key, 60_000, empty, { shouldStore: (v) => v.signals.length > 0 });
    await cachedSourceFetch(key, 60_000, empty, { shouldStore: (v) => v.signals.length > 0 });
    assert.equal(calls, 2, "empty answers are refetched");
    await assert.rejects(cachedSourceFetch({ ...key, queryHash: "h2" }, 60_000, async () => Promise.reject(new Error("boom"))));
    const again = await cachedSourceFetch({ ...key, queryHash: "h2" }, 60_000, async () => ({ signals: [2] }));
    assert.equal(again.cached, false, "a failure left no cache entry and no stuck lease");
  });

  it("expires entries after the ttl", async () => {
    let calls = 0;
    const fetcher = async () => (++calls, { signals: [calls] });
    await cachedSourceFetch(key, 5, fetcher);
    await new Promise((r) => setTimeout(r, 15));
    const again = await cachedSourceFetch(key, 5, fetcher);
    assert.equal(calls, 2);
    assert.equal(again.cached, false);
  });

  it("waits for another instance's lease instead of fetching twice", async () => {
    const store = await getTrendStore();
    assert.equal(await store.claimSourceFetch(key, 10_000), true);
    assert.equal(await store.claimSourceFetch(key, 10_000), false, "a live lease blocks a second claim");
    let calls = 0;
    setTimeout(() => void store.putSourceCache(key, { signals: ["from-other-instance"] }, 60_000), 100);
    const res = await cachedSourceFetch(key, 60_000, async () => (++calls, { signals: ["mine"] }));
    assert.equal(calls, 0);
    assert.deepEqual(res.value, { signals: ["from-other-instance"] });
  });

  it("hashes query parts stably", () => {
    assert.equal(queryHash(["a", 1]), queryHash(["a", 1]));
    assert.notEqual(queryHash(["a", 1]), queryHash(["a", 2]));
  });
});

describe("collectSignals gating and annotation", () => {
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  let youtubeKey: string | undefined;
  beforeEach(() => {
    clearTrendCache();
    resetTrendStore();
    youtubeKey = process.env.YOUTUBE_API_KEY;
    delete process.env.YOUTUBE_API_KEY;
    console.warn = () => {};
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
    if (youtubeKey === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = youtubeKey;
  });

  const newsFeed = "<rss><item><title>Pune dental camp - Local Times</title><source>Local Times</source></item></rss>";

  it("skips disabled sources without touching the network and says why", async () => {
    let hits = 0;
    globalThis.fetch = (async (input: string | URL) => {
      hits++;
      const url = new URL(String(input));
      if (url.host === "news.google.com") return new Response(newsFeed);
      return new Response("nope", { status: 404 });
    }) as typeof fetch;
    const { reports, signals } = await collectSignals(query(), { sources: ["reddit", "x", "linkedin", "youtube-shorts", "google-news"] });
    const by = Object.fromEntries(reports.map((r) => [r.source, r]));
    for (const id of ["reddit", "x", "linkedin"]) {
      assert.equal(by[id].status, "skipped", id);
      assert.match(by[id].note ?? "", /off by default/);
    }
    assert.equal(by["youtube-shorts"].status, "skipped");
    assert.equal(by["youtube-shorts"].note, "needs YOUTUBE_API_KEY");
    assert.equal(by["google-news"].status, "ok");
    assert.equal(hits, 1, "only the one enabled source was fetched");
    const s = signals[0];
    assert.equal(s.geoLevel, "city");
    assert.equal(s.geoKey, "IN-MH:pune");
    assert.equal(s.lang, "en");
    assert.equal(s.sourceRank, 1);
  });

  it("serves a repeat scan from the shared cache and records health once", async () => {
    let hits = 0;
    globalThis.fetch = (async () => (hits++, new Response(newsFeed))) as typeof fetch;
    const first = await collectSignals(query(), { sources: ["google-news"] });
    clearTrendCache(); // drop the HTTP-level cache so only the shared source cache can answer
    const second = await collectSignals(query(), { sources: ["google-news"] });
    assert.equal(first.reports[0].cached, false);
    assert.equal(second.reports[0].cached, true);
    assert.equal(hits, 1);
    const rows = await (await getTrendStore()).listHealth("2000-01-01");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].attempts, 1);
    assert.equal(rows[0].ok, 1);
  });

  it("records an error with its 429 flag and keeps the scan alive", async () => {
    globalThis.fetch = (async () => new Response("slow down", { status: 429 })) as typeof fetch;
    const { reports } = await collectSignals(query(), { sources: ["google-news"], timeoutMs: 20_000 });
    assert.equal(reports[0].status, "error");
    const rows = await (await getTrendStore()).listHealth("2000-01-01");
    assert.equal(rows[0].error, 1);
    assert.equal(rows[0].http429, 1);
  });
});
