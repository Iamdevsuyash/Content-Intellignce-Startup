/**
 * Local trends for the trend fetcher: the festival calendar and weather sources, state-level Google
 * Trends, the safety prefilter, source health, and how the matcher handles events, solemn occasions
 * and weather. No network (fetch is stubbed), no database.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEMO_WORKSPACE_ID, getRepository } from "../src/lib/data";
import { BUNDLED_EVENTS } from "../src/lib/trends/events";
import { foldRun, summariseHealth } from "../src/lib/trends/health";
import { runTrendFetch } from "../src/lib/trends/ingest";
import { candidateDetail, CORROBORATION_BONUS, selectCandidates } from "../src/lib/trends/match";
import { normaliseKey } from "../src/lib/trends/normalise";
import { isObviouslyUnsafe, unsafeReason } from "../src/lib/trends/safety";
import { scoreSignal } from "../src/lib/trends/score";
import { festivalSignals, festivalsSource } from "../src/lib/trends/sources/festivals";
import { googleTrendsRssSource } from "../src/lib/trends/sources/google-trends-rss";
import type { TrendSource } from "../src/lib/trends/sources/types";
import { describeConditions, weatherSource } from "../src/lib/trends/sources/weather";
import type { TrendSignal, TrendSignalInput } from "../src/lib/types";

process.env.SITARE_FORCE_STATIC = "true";

const at = (iso: string) => new Date(`${iso}T06:00:00+05:30`);

const stored = (input: Partial<TrendSignalInput> & { title: string }, seenAt: Date): TrendSignal => ({
  source: "google_trends",
  key: normaliseKey(input.title),
  kind: "topic",
  region: "IN",
  language: "en",
  traffic: 0,
  newsItems: [],
  ...input,
  id: `sig_${input.title}`,
  firstSeenAt: seenAt.toISOString(),
  lastSeenAt: seenAt.toISOString(),
  seenCount: 1,
  observations: [],
});

describe("festival source", () => {
  it("stores each upcoming event under its own region, with the date in the key", () => {
    const now = at("2026-10-18").getTime();
    const national = festivalSignals(BUNDLED_EVENTS, "IN", now).map((s) => s.title);
    assert.ok(national.includes("Diwali"));
    assert.ok(!national.includes("Durga Puja"), "a regional festival is not national");
    const kolkata = festivalSignals(BUNDLED_EVENTS, "IN-WB:kolkata", now);
    assert.ok(kolkata.some((s) => s.title === "Durga Puja" && s.kind === "seasonal" && s.eventDate === "2026-10-16" && s.key.endsWith("2026-10-16")));
    assert.ok(festivalSignals(BUNDLED_EVENTS, "IN", at("2026-01-02").getTime()).every((s) => s.title !== "Diwali"), "too far ahead");
  });

  it("needs no network and serves every region", async () => {
    assert.ok(festivalsSource.supports("IN") && festivalsSource.supports("IN-MH") && festivalsSource.supports("IN-MH:pune"));
    const fail = (async () => {
      throw new Error("no network");
    }) as typeof fetch;
    const out = await festivalsSource.fetch({ region: "IN-MH:pune", topics: [], now: at("2026-09-01"), fetch: fail, deadline: Date.now() + 1000 });
    assert.ok(out.some((s) => s.title === "Ganesh Chaturthi"));
  });
});

describe("weather source", () => {
  const forecast = { current: { relative_humidity_2m: 40 }, daily: { time: ["a", "b", "c"], temperature_2m_max: [39, 41, 40], temperature_2m_min: [26, 27, 27], precipitation_sum: [0, 0, 0], uv_index_max: [9, 9, 8] } };

  it("turns notable conditions into posts and ordinary days into nothing", () => {
    const hot = describeConditions("Lucknow", forecast, { current: { us_aqi: 180 } });
    assert.deepEqual(
      hot.map((c) => c.condition),
      ["heat", "uv", "air"],
    );
    assert.match(hot[0].title, /Heatwave in Lucknow: up to 41°C/);
    const mild = describeConditions("Pune", { daily: { time: ["a"], temperature_2m_max: [29], temperature_2m_min: [18], precipitation_sum: [0], uv_index_max: [5] } }, { current: { us_aqi: 60 } });
    assert.deepEqual(mild, []);
  });

  it("serves cities only, and keys each condition per city so the next reading updates it", async () => {
    assert.ok(weatherSource.supports("IN-UP:lucknow") && !weatherSource.supports("IN-UP") && !weatherSource.supports("IN"));
    const urls: string[] = [];
    const stub = (async (url: string | URL | Request) => {
      urls.push(String(url));
      return Response.json(String(url).includes("air-quality") ? { current: { us_aqi: 180 } } : forecast);
    }) as typeof fetch;
    const place = { key: "IN-UP:lucknow", city: "Lucknow", stateCode: "IN-UP", lat: 26.85, lng: 80.95, languages: ["hi", "en"] };
    const out = await weatherSource.fetch({ region: "IN-UP:lucknow", place, topics: [], now: new Date(), fetch: stub, deadline: Date.now() + 1000 });
    assert.equal(urls.length, 2, "forecast and air quality; no geocoding with coordinates");
    assert.deepEqual(
      out.map((s) => s.key),
      ["heat IN-UP:lucknow", "uv IN-UP:lucknow", "air IN-UP:lucknow"],
    );
    assert.ok(out.every((s) => s.kind === "local" && s.region === "IN-UP:lucknow" && s.traffic > 0));
  });

  it("scores by strength and fades within half a day", () => {
    const now = new Date("2026-10-18T12:00:00Z");
    const fresh = scoreSignal(stored({ title: "Heatwave", kind: "local", traffic: 74 }, now), now);
    assert.equal(fresh.trendScore, 74);
    const stale = scoreSignal(stored({ title: "Heatwave", kind: "local", traffic: 74 }, new Date(now.getTime() - 12 * 3_600_000)), now);
    assert.equal(stale.trendScore, 37);
  });
});

describe("Google Trends by state", () => {
  it("serves the country and Indian states, not cities", () => {
    assert.ok(googleTrendsRssSource.supports("IN") && googleTrendsRssSource.supports("IN-UP"));
    assert.ok(!googleTrendsRssSource.supports("IN-UP:lucknow"));
  });
});

describe("safety prefilter", () => {
  it("blocks the obvious and keeps everyday words", () => {
    for (const t of ["Bus accident near Pune", "Bihar election results", "Fire at a Mumbai godown", "Online betting app ban", "Miracle cure for diabetes", "दुर्घटना में दो घायल", "Riot after Diwali fair"]) assert.ok(isObviouslyUnsafe(t), t);
    for (const t of ["Heart attack warning signs in winter", "Panic attack or anxiety?", "Aap ke daant kaise hain", "Fir se smile karo", "Navratri garba night", "Diwali puja at the mandir", "Firefly lights"]) assert.equal(unsafeReason(t), null, t);
  });

  it("lets religion words pass only next to a festival", () => {
    assert.equal(unsafeReason("Muslim community Eid celebrations"), null);
    assert.equal(unsafeReason("Muslim community clash"), "religion");
  });
});

describe("source health", () => {
  it("counts runs per day and keeps the last good item count", () => {
    let row = foldRun(null, { source: "weather", region: "IN-UP:lucknow", outcome: "ok", latencyMs: 120, itemCount: 3 }, "2026-10-18");
    row = foldRun(row, { source: "weather", region: "IN-UP:lucknow", outcome: "error", latencyMs: 900, itemCount: 0, http429: true }, "2026-10-18");
    assert.deepEqual([row.attempts, row.ok, row.error, row.http429, row.itemCount], [2, 1, 1, 1, 3]);
    assert.equal(row.p95Ms, 900);
    const [summary] = summariseHealth([row]);
    assert.deepEqual([summary.source, summary.attempts, summary.okRate, summary.errorRate], ["weather", 2, 0.5, 0.5]);
  });

  it("is recorded by the fetcher for every fetch", async () => {
    const now = new Date("2026-10-18T10:00:00Z");
    const flaky: TrendSource = {
      id: "youtube",
      minIntervalHours: 0,
      enabled: () => true,
      supports: (r) => r === "IN",
      fetch: async () => {
        throw new Error("HTTP 500");
      },
    };
    await runTrendFetch({ now, sources: [festivalsSource, flaky] });
    const health = await (await getRepository()).listSourceHealth("2026-10-18");
    assert.ok(health.some((h) => h.source === "youtube" && h.error === 1));
    assert.ok(health.some((h) => h.source === "festivals" && h.region === "IN" && h.ok + h.empty === 1));
  });
});

describe("matching local signals", () => {
  const now = new Date("2026-10-18T06:00:00Z");

  it("offers city weather and festivals, and one copy of a festival from two calendars", async () => {
    const repo = await getRepository();
    const workspace = (await repo.getWorkspace(DEMO_WORKSPACE_ID))!; // Varanasi, Uttar Pradesh
    const pool = [
      stored({ title: "Air quality is unhealthy in Varanasi (AQI 180)", source: "weather", kind: "local", region: "IN-UP:varanasi", key: "air IN-UP:varanasi", traffic: 80 }, now),
      stored({ title: "Heatwave in Pune: up to 41°C", source: "weather", kind: "local", region: "IN-MH:pune", key: "heat IN-MH:pune", traffic: 90 }, now),
      stored({ title: "Diwali", source: "festivals", kind: "seasonal", key: "diwali 2026-11-08", eventDate: "2026-11-08" }, now),
      stored({ title: "Diwali/Deepavali", source: "calendar", kind: "seasonal", key: "deepavali diwali 2026-11-09", eventDate: "2026-11-09" }, now),
    ];
    const titles = selectCandidates(workspace, pool, now).map((c) => c.signal.title);
    assert.ok(titles.includes("Air quality is unhealthy in Varanasi (AQI 180)"), "the business's own city");
    assert.ok(!titles.includes("Heatwave in Pune: up to 41°C"), "another city's weather");
    assert.equal(titles.filter((t) => t.startsWith("Diwali")).length, 1, "the same festival a day apart from two calendars");
  });

  it("ranks a trend found on several sources higher and says where", async () => {
    const workspace = (await (await getRepository()).getWorkspace(DEMO_WORKSPACE_ID))!;
    const pool = [
      stored({ title: "Monsoon dengue cases rise", source: "google_trends", traffic: 2000 }, now),
      stored({ title: "Dengue cases rise monsoon", source: "youtube", traffic: 2000 }, now),
      stored({ title: "Monsoon dengue cases", source: "google_news", kind: "news", topic: workspace.industry }, now),
      stored({ title: "Cricket final tickets", source: "google_trends", traffic: 2000 }, now),
    ];
    const picked = selectCandidates(workspace, pool, now);
    const dengue = picked.find((c) => c.signal.title.toLowerCase().includes("dengue"))!;
    const cricket = picked.find((c) => c.signal.title.startsWith("Cricket"))!;
    assert.equal(picked.filter((c) => c.signal.title.toLowerCase().includes("dengue")).length, 1, "offered once");
    assert.ok(dengue.alsoOn.length >= 1);
    assert.equal(cricket.alsoOn.length, 0);
    const [alone] = selectCandidates(workspace, [dengue.signal], now);
    assert.equal(dengue.score.trendScore, alone.score.trendScore + Math.min(dengue.alsoOn.length, 2) * CORROBORATION_BONUS);
  });

  it("tells the model when an occasion is solemn", () => {
    const pitru = stored({ title: "Pitru Paksha", source: "festivals", kind: "seasonal", eventDate: "2026-09-26" }, now);
    assert.match(candidateDetail(pitru, new Set(["pitru paksha"])), /solemn occasion/);
    assert.equal(candidateDetail(stored({ title: "Diwali", kind: "seasonal", eventDate: "2026-11-08" }, now), new Set(["pitru paksha"])), "on 2026-11-08");
  });
});
