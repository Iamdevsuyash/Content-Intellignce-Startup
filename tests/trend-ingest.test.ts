/** Trend ingestion: key normalisation, de-duplication, scoring and a full fetch cycle (in-memory repository). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getRepository } from "../src/lib/data";
import { runTrendFetch, dedupeSignals } from "../src/lib/trends/ingest";
import { keySimilarity, normaliseKey } from "../src/lib/trends/normalise";
import { buildWorkspaceLocation } from "../src/lib/trends/location/workspace-location";
import { regionsForWorkspace } from "../src/lib/trends/regions";
import { isObviouslyUnsafe } from "../src/lib/trends/safety";
import { daysUntil, scoreSignal, seasonalRamp, trafficIndex, velocity } from "../src/lib/trends/score";
import { SourceRateLimitedError, type TrendSource } from "../src/lib/trends/sources";
import type { TrendSignal, TrendSignalInput } from "../src/lib/types";

process.env.SITARE_FORCE_STATIC = "true";

const input = (title: string, extra: Partial<TrendSignalInput> = {}): TrendSignalInput => ({
  source: "google_trends",
  key: normaliseKey(title),
  title,
  kind: "topic",
  region: "IN",
  language: "en",
  traffic: 1000,
  newsItems: [],
  ...extra,
});

const signal = (extra: Partial<TrendSignal>): TrendSignal => ({
  ...input("test"),
  id: "sig",
  firstSeenAt: "2026-10-06T00:00:00Z",
  lastSeenAt: "2026-10-06T12:00:00Z",
  seenCount: 1,
  observations: [],
  ...extra,
});

describe("normalisation and de-duplication", () => {
  it("makes order- and punctuation-insensitive keys", () => {
    assert.equal(normaliseKey("France vs. Belgium!"), normaliseKey("belgium v france"));
    assert.equal(normaliseKey("दिवाली ऑफर"), "ऑफर दिवाली", "non-Latin scripts survive");
    assert.equal(keySimilarity("a b c d e", "a b c d"), 0.8);
  });

  it("merges near-duplicates in a batch and reuses stored keys", () => {
    const out = dedupeSignals(
      [input("India vs Australia 3rd T20", { traffic: 2000 }), input("India Australia 3rd T20 live", { traffic: 5000 }), input("Navratri garba")],
      [{ key: normaliseKey("garba navratri") }],
    );
    assert.equal(out.length, 2);
    assert.equal(out[0].traffic, 5000, "keeps the higher traffic");
    assert.equal(out[1].key, "garba navratri");
  });

  it("finds the Indian state and city of a location", () => {
    assert.deepEqual(regionsForWorkspace({ location: "Varanasi, Uttar Pradesh" }), ["IN", "IN-UP", "IN-UP:varanasi"]);
    assert.deepEqual(regionsForWorkspace({ location: "Koramangala, Bengaluru" }), ["IN", "IN-KA", "IN-KA:bengaluru"], "locality first, well-known city after");
    assert.deepEqual(regionsForWorkspace({ location: "Lucknow Uttar Pradesh" }), ["IN", "IN-UP", "IN-UP:lucknow"], "a state named without a comma still counts");
    assert.deepEqual(regionsForWorkspace({ location: "Somewhere" }), ["IN"]);
  });

  it("prefers the stored service area over the free text", () => {
    const area = { ...buildWorkspaceLocation({ pincode: "411038", confirm: true })!, id: "l", workspaceId: "w" };
    assert.deepEqual(regionsForWorkspace({ location: "Varanasi, Uttar Pradesh" }, area), ["IN", "IN-MH", "IN-MH:pune"]);
  });

  it("flags obviously unsafe topics", () => {
    assert.ok(isObviouslyUnsafe("Bus accident near Pune"));
    assert.ok(isObviouslyUnsafe("Bihar election results"));
    assert.ok(!isObviouslyUnsafe("Navratri garba night", "Firefly lights"), "word boundaries: firefly is not fire");
  });
});

describe("scoring", () => {
  const now = new Date("2026-10-06T12:00:00Z");

  it("indexes traffic on a log scale", () => {
    assert.equal(trafficIndex(1000), 50);
    assert.equal(trafficIndex(0), 0);
    assert.ok(trafficIndex(100000) > trafficIndex(10000));
  });

  it("measures velocity against the previous day", () => {
    const s = signal({
      observations: [
        { observedAt: "2026-10-05T20:00:00Z", traffic: 1000 },
        { observedAt: "2026-10-06T11:00:00Z", traffic: 5000 },
      ],
    });
    assert.equal(velocity(s, now, 16), 300, "5000 vs 1000 is +400%, capped at +300%");
    assert.equal(velocity(signal({ observations: [{ observedAt: "2026-10-06T11:00:00Z", traffic: 500 }] }), now, 1), 100, "new signals count as +100%");
  });

  it("decays topics after they leave the feed", () => {
    const live = scoreSignal(signal({ lastSeenAt: now.toISOString() }), now);
    const stale = scoreSignal(signal({ lastSeenAt: "2026-10-05T12:00:00Z" }), now);
    assert.ok(Math.abs(stale.freshness - 0.5) < 1e-9, "24 h half-life");
    assert.ok(stale.trendScore < live.trendScore);
    assert.equal(live.history.length, 12);
  });

  it("ramps seasonal signals up to the event and drops them after", () => {
    assert.equal(daysUntil("2026-10-20", now), 14);
    assert.equal(seasonalRamp(1), 1);
    assert.ok(seasonalRamp(14) < seasonalRamp(5));
    assert.equal(seasonalRamp(-1), 0);
    const s = scoreSignal(signal({ kind: "seasonal", eventDate: "2026-10-08" }), now);
    assert.equal(s.trendScore, 90);
    assert.equal(scoreSignal(signal({ kind: "seasonal", eventDate: "2026-10-01" }), now).trendScore, 0);
  });
});

describe("runTrendFetch", () => {
  const source = (id: TrendSource["id"], fetchFn: TrendSource["fetch"], minIntervalHours = 0): TrendSource => ({
    id,
    minIntervalHours,
    enabled: () => true,
    supports: () => true,
    fetch: fetchFn,
  });

  it("stores signals, updates them on the next run, and isolates failing sources", async () => {
    const t0 = new Date("2026-10-06T10:00:00Z");
    const t1 = new Date("2026-10-06T11:00:00Z");
    const trends = source("google_trends", async ({ region }) => [input("Navratri garba", { region, traffic: region === "IN" ? 2000 : 0 })]);
    const broken = source("gdelt", async () => {
      throw new SourceRateLimitedError("gdelt");
    });
    let calendarCalls = 0;
    const calendar = source("calendar", async ({ region }) => {
      calendarCalls++;
      return [input("Diwali", { source: "calendar", kind: "seasonal", region, key: "diwali 2026-11-08", eventDate: "2026-11-08", traffic: 0 })];
    }, 24);

    const first = await runTrendFetch({ now: t0, sources: [trends, broken, calendar] });
    assert.deepEqual(first.regions, ["IN", "IN-UP", "IN-UP:varanasi"], "country plus the demo workspace's state and city");
    const gdelt = first.sources.filter((s) => s.source === "gdelt");
    assert.equal(gdelt.length, 1, "a rate-limited source skips its remaining regions");
    assert.equal(gdelt[0].status, "rate_limited");
    assert.ok(first.sources.some((s) => s.source === "google_trends" && s.status === "ok" && s.created === 1));

    const second = await runTrendFetch({ now: t1, sources: [trends, calendar] });
    assert.ok(second.sources.some((s) => s.source === "google_trends" && s.updated === 1 && s.created === 0));
    assert.ok(second.sources.filter((s) => s.source === "calendar").every((s) => s.status === "skipped"), "calendar respects its interval");
    assert.equal(calendarCalls, 3, "one call per region, first run only");

    const repo = await getRepository();
    const [garba] = await repo.listTrendSignals({ regions: ["IN"], source: "google_trends" });
    assert.equal(garba.seenCount, 2);
    assert.equal(garba.observations.length, 2);
  });

  it("skips sources once the time budget is used up", async () => {
    let calls = 0;
    const counted = source("google_trends", async () => {
      calls++;
      return [];
    });
    const report = await runTrendFetch({ sources: [counted], budgetMs: 0 });
    assert.equal(calls, 0);
    assert.ok(report.sources.length > 0 && report.sources.every((s) => s.status === "skipped"));
  });
});
