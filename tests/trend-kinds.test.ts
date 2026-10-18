/** How the new signal kinds and sources behave in scoring, candidate selection and the source registry. */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { DEMO_WORKSPACE_ID, getRepository } from "../src/lib/data";
import { candidateDetail, MAX_PER_KIND, selectCandidates } from "../src/lib/trends/match";
import { normaliseKey } from "../src/lib/trends/normalise";
import { scoreSignal } from "../src/lib/trends/score";
import { TREND_SOURCES } from "../src/lib/trends/sources";
import type { TrendSignal, TrendSignalInput } from "../src/lib/types";

process.env.SITARE_FORCE_STATIC = "true";

const now = new Date("2026-10-06T12:00:00Z");
const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();

let n = 0;
const signal = (title: string, extra: Partial<TrendSignalInput> & Partial<TrendSignal> = {}): TrendSignal => ({
  id: `sig_${++n}`,
  source: "google_trends",
  key: normaliseKey(title),
  title,
  kind: "topic",
  region: "IN",
  language: "en",
  traffic: 5000,
  newsItems: [],
  firstSeenAt: at(1),
  lastSeenAt: at(1),
  seenCount: 1,
  observations: [{ observedAt: at(1), traffic: extra.traffic ?? 5000 }],
  ...extra,
});

describe("demand signals (autocomplete)", () => {
  it("score evergreen: slow decay, repeat sightings raise them", () => {
    const fresh = scoreSignal(signal("dentist in lucknow", { source: "autocomplete", kind: "demand", traffic: 0 }), now);
    const repeated = scoreSignal(signal("dentist in lucknow", { source: "autocomplete", kind: "demand", traffic: 0, seenCount: 5 }), now);
    const dayOld = scoreSignal(signal("dentist in lucknow", { source: "autocomplete", kind: "demand", traffic: 0, lastSeenAt: at(24) }), now);
    assert.ok(repeated.trendScore > fresh.trendScore);
    assert.ok(dayOld.freshness > 0.75, "a day without a sighting costs under a quarter of the score (72 h half-life)");
    assert.ok(fresh.trendScore >= 20, "above the candidate threshold");
  });

  it("reach only workspaces in the industry that asked", async () => {
    const workspace = (await (await getRepository()).getWorkspace(DEMO_WORKSPACE_ID))!;
    const pool = [
      signal("dental implants cost", { source: "autocomplete", kind: "demand", topic: workspace.industry, traffic: 0 }),
      signal("gym membership cost", { source: "autocomplete", kind: "demand", topic: "fitness", traffic: 0 }),
    ];
    const titles = selectCandidates({ ...workspace, industry: "healthcare-dental" }, pool, now).map((c) => c.signal.title);
    assert.deepEqual(titles, ["dental implants cost"]);
  });

  it("are described to the model as local search demand", () => {
    assert.match(candidateDetail(signal("x", { source: "autocomplete", kind: "demand", traffic: 0, seenCount: 3 })), /search this locally.*3×/);
  });
});

describe("candidate selection with many sources", () => {
  it("caps each kind so national topics cannot crowd out industry signals", async () => {
    const workspace = (await (await getRepository()).getWorkspace(DEMO_WORKSPACE_ID))!;
    const topics = Array.from({ length: 30 }, (_, i) => signal(`national topic ${i} alpha${i} beta${i}`, { traffic: 100_000 }));
    const news = Array.from({ length: 5 }, (_, i) => signal(`dental headline ${i} gamma${i} delta${i}`, { source: "google_news", kind: "news", topic: workspace.industry, traffic: 0 }));
    const picked = selectCandidates(workspace, [...topics, ...news], now);
    assert.equal(picked.filter((c) => c.signal.kind === "topic").length, MAX_PER_KIND.topic);
    assert.equal(picked.filter((c) => c.signal.kind === "news").length, 5, "industry news still gets in despite louder topics");
  });
});

describe("YouTube view counts", () => {
  it("do not outrank Google Trends search buckets", () => {
    const video = scoreSignal(signal("Big trailer", { source: "youtube", traffic: 40_000_000 }), now);
    const search = scoreSignal(signal("Big search", { source: "google_trends", traffic: 500_000 }), now);
    assert.ok(video.trendScore < search.trendScore);
    assert.match(candidateDetail(signal("x", { source: "youtube", traffic: 40_000_000 })), /views \(youtube\)/);
  });
});

describe("source registry", () => {
  const saved = { ...process.env };
  afterEach(() => {
    for (const k of ["YOUTUBE_API_KEY", "TRENDS_GDELT_ENABLED", "CALENDARIFIC_API_KEY"]) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it("has unique ids, with GDELT last", () => {
    const ids = TREND_SOURCES.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.at(-1), "gdelt");
    for (const id of ["google_trends", "google_news", "autocomplete", "reddit", "youtube"]) assert.ok(ids.includes(id as never), id);
  });

  it("enables keyless sources by default; YouTube needs a key, GDELT and Reddit must be opted into", () => {
    delete process.env.YOUTUBE_API_KEY;
    delete process.env.TRENDS_GDELT_ENABLED;
    delete process.env.TRENDS_REDDIT_ENABLED;
    const enabled = (id: string) => TREND_SOURCES.find((s) => s.id === id)!.enabled();
    assert.ok(enabled("google_trends") && enabled("google_news") && enabled("autocomplete") && enabled("festivals") && enabled("weather"));
    assert.ok(!enabled("youtube") && !enabled("gdelt") && !enabled("reddit"));
    process.env.YOUTUBE_API_KEY = "k";
    process.env.TRENDS_GDELT_ENABLED = "true";
    process.env.TRENDS_REDDIT_ENABLED = "true";
    assert.ok(enabled("youtube") && enabled("gdelt") && enabled("reddit"));
    delete process.env.TRENDS_REDDIT_ENABLED;
  });
});
