import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import { isTrendAdmin } from "../src/lib/auth/trend-admin";
import type { ClusterRow, FeedbackRow, ObservationRow, ReliabilityRow } from "../src/lib/trend-intel/learning-store";
import { clusterKeyOf } from "../src/lib/trend-intel/observe";
import { priorWeights } from "../src/lib/trend-intel/registry";
import { buildSourceReport, consistencyOf, dailyLists, loadSourceReport, medianOf, psi, type ReportInput } from "../src/lib/trend-intel/report";
import { resetTrendStore, type HealthRow } from "../src/lib/trend-intel/store";

// Never touch a real database from tests, even when .env sets DATABASE_URL.
process.env.SITARE_FORCE_STATIC = "true";

const DAY = 86_400_000;
const NOW = Date.parse("2026-10-18T12:00:00Z");
const day = (offset: number) => new Date(NOW - offset * DAY).toISOString().slice(0, 10);
const priors = priorWeights() as Record<string, number>;

const health = (source: string, d: number, over: Partial<HealthRow> = {}): HealthRow => ({ source, geoKey: "IN-MH:pune", day: day(d), attempts: 10, ok: 10, empty: 0, error: 0, http429: 0, latencySamples: [100, 200, 300], p50Ms: 200, p95Ms: 300, itemCount: 20, newestItemAgeH: 2, ...over });
const empty = (): ReportInput => ({ now: NOW, health: [], observations: [], clusters: [], feedback: [], reliability: [], priors });

describe("statistics", () => {
  it("median", () => {
    assert.equal(medianOf([]), undefined);
    assert.equal(medianOf([3, 1, 2]), 2);
    assert.equal(medianOf([4, 1, 3, 2]), 2.5);
  });
  const sample = (n: number, mean: number, spread: number, seed = 1) => {
    let a = seed;
    const rnd = () => ((a = (a * 1664525 + 1013904223) % 4294967296) / 4294967296);
    return Array.from({ length: n }, () => mean + (rnd() - 0.5) * spread);
  };
  it("PSI is near zero for the same distribution and large for a shifted one", () => {
    const e = sample(500, 4, 2, 1);
    assert.ok(psi(e, sample(500, 4, 2, 2))! < 0.1);
    assert.ok(psi(e, sample(500, 5.5, 2, 3))! > 0.25);
  });
  it("PSI grows with the size of the shift", () => {
    const e = sample(600, 4, 2, 4);
    const small = psi(e, sample(600, 4.3, 2, 5))!;
    const large = psi(e, sample(600, 5.5, 2, 6))!;
    assert.ok(small < large);
  });
  it("PSI needs enough data on both sides", () => {
    assert.equal(psi([1, 2, 3], sample(100, 4, 2)), undefined);
    assert.equal(psi(sample(100, 4, 2), [1, 2]), undefined);
  });
});

describe("buildSourceReport", () => {
  it("an empty store gives a well-formed report with every source listed", () => {
    const r = buildSourceReport(empty());
    assert.deepEqual(r.geoRows, []);
    assert.deepEqual(r.alerts, []);
    assert.equal(r.sources.length, Object.keys(priors).length);
    assert.ok(r.sources.every((s) => s.weight === undefined && s.prior === priors[s.source] && s.weightHistory.length === 0));
    assert.equal(r.agreement.matrix.length, r.agreement.sources.length);
  });

  it("aggregates health: rates, latency percentiles, item count against the 7-day median, freshness", () => {
    const input = empty();
    input.health = [
      ...[7, 6, 5, 4, 3, 2, 1].map((d) => health("google-news", d, { itemCount: 20 })),
      health("google-news", 0, { attempts: 10, ok: 5, empty: 2, error: 3, http429: 1, itemCount: 30, latencySamples: [100, 900], newestItemAgeH: 6 }),
    ];
    const row = buildSourceReport(input).geoRows[0];
    assert.equal(row.source, "google-news");
    assert.equal(row.days, 8);
    assert.equal(row.attempts, 80);
    assert.equal(row.okRate, 0.94);
    assert.equal(row.errorRate, 0.04);
    assert.equal(row.rate429, 0.01);
    assert.equal(row.itemCount, 30);
    assert.equal(row.itemCountMedian7d, 20);
    assert.equal(row.itemCountRatio, 1.5);
    assert.equal(row.newestAgeH, 6);
    assert.equal(row.p50Ms, 200);
    assert.equal(row.p95Ms, 300, "one slow sample in 23 does not move the pooled p95");
  });

  it("alerts when today's item count falls below half of the 7-day median", () => {
    const input = empty();
    input.health = [...[7, 6, 5, 4, 3, 2, 1].map((d) => health("google-news", d, { itemCount: 20 })), health("google-news", 0, { itemCount: 8 })];
    const alerts = buildSourceReport(input).alerts;
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].kind, "item-drop");
    assert.match(alerts[0].message, /8 items today against a 7-day median of 20/);
    input.health[input.health.length - 1].itemCount = 11;
    assert.equal(buildSourceReport(input).alerts.length, 0, "a 45 % drop is not enough");
    input.health[input.health.length - 1].itemCount = 5;
    input.health[input.health.length - 1].day = day(2);
    assert.equal(buildSourceReport(input).alerts.filter((a) => a.kind === "item-drop").length, 0, "only today's count is judged");
  });

  it("alerts after three days under 0.3 health and only suggests disabling", () => {
    const input = empty();
    input.health = [3, 2, 1].map((d) => health("x", d, { ok: 1, error: 9 }));
    const alerts = buildSourceReport(input).alerts;
    assert.equal(alerts[0].kind, "low-health");
    assert.match(alerts[0].suggestion!, /Consider disabling.*TREND_SOURCES_ENABLED=-x.*nothing is disabled automatically/);
    input.health[0].ok = 9;
    assert.equal(buildSourceReport(input).alerts.length, 0, "two bad days are not enough");
    input.health = [3, 2, 1].map((d) => health("x", d, { ok: 10, newestItemAgeH: 14 * 24 }));
    assert.equal(buildSourceReport(input).alerts.length, 0, "stale but answering (health 0.3) is not below the line");
  });

  it("self-consistency is the RBO of consecutive days", () => {
    const obs = (title: string, d: number, rank: number): ObservationRow => ({ source: "google-trends", geoKey: "IN", signalId: title, kind: "search", title, sourceRank: rank, observedAt: new Date(NOW - d * DAY).toISOString() });
    const same = [obs("a topic", 1, 1), obs("b topic", 1, 2), obs("c topic", 1, 3), obs("a topic", 0, 1), obs("b topic", 0, 2), obs("c topic", 0, 3)];
    assert.equal(consistencyOf("google-trends|IN", dailyLists(same)), 1);
    const shuffled = [...same.slice(0, 3), obs("c topic", 0, 1), obs("b topic", 0, 2), obs("a topic", 0, 3)];
    assert.ok(consistencyOf("google-trends|IN", dailyLists(shuffled))! < 1);
    assert.equal(consistencyOf("google-trends|IN", dailyLists(same.slice(3))), undefined, "one day is not enough");
    assert.equal(consistencyOf("nope|IN", dailyLists(same)), undefined);
    const input = empty();
    input.health = [health("google-trends", 0, { geoKey: "IN" })];
    input.observations = shuffled;
    assert.ok(buildSourceReport(input).geoRows[0].selfConsistency! < 1);
  });

  it("builds a symmetric agreement matrix and corroboration from the clusters", () => {
    const cluster = (title: string, sources: string[]): ClusterRow => ({ workspaceId: "w", scanId: "s", clusterKey: clusterKeyOf(title), trendId: title, title, kind: "topic", score: 1, momentum: 1, sources, safe: true, createdAt: new Date(NOW - DAY).toISOString() });
    const input = empty();
    input.clusters = [cluster("one", ["google-news", "x"]), cluster("two", ["google-news"]), cluster("three", ["x"]), cluster("four", ["x", "google-news"])];
    const r = buildSourceReport(input);
    const i = r.agreement.sources.indexOf("google-news");
    const j = r.agreement.sources.indexOf("x");
    assert.equal(r.agreement.matrix[i][i], 1);
    assert.equal(r.agreement.matrix[i][j], r.agreement.matrix[j][i]);
    assert.equal(r.agreement.matrix[i][j], 0.5);
    assert.equal(r.sources.find((s) => s.source === "google-news")!.corroborationRate, 0.67);
  });

  it("reports lead-lag against Google Trends", () => {
    const H = 3_600_000;
    const t0 = NOW - 3 * DAY;
    const obs = (source: string, title: string, at: number): ObservationRow => ({ source, geoKey: "IN", signalId: title, kind: "topic", title, observedAt: new Date(at).toISOString() });
    const input = empty();
    input.observations = [obs("x", "alpha", t0), obs("google-trends", "alpha", t0 + 5 * H), obs("x", "beta", t0 + H), obs("google-trends", "beta", t0 + 7 * H)];
    const x = buildSourceReport(input).sources.find((s) => s.source === "x")!;
    assert.equal(x.leadLagHours, 5.5);
    assert.equal(x.leadLagN, 2);
  });

  it("builds the feedback funnel and unique contribution from shares", () => {
    const fb = (event: FeedbackRow["event"], shares: Record<string, number>): FeedbackRow => ({ workspaceId: "w", scanId: "s", clusterKey: "k", trendId: "t", event, contributingSources: shares, createdAt: new Date(NOW - DAY).toISOString() });
    const input = empty();
    input.feedback = [fb("shown", { "google-news": 0.5, x: 0.5 }), fb("shown", { "google-news": 1 }), fb("accepted", { "google-news": 1 }), fb("generated", { "google-news": 0.5, x: 0.5 }), fb("published", { "google-news": 1 })];
    const s = buildSourceReport(input).sources.find((s) => s.source === "google-news")!;
    assert.deepEqual(s.funnel, { shown: 1.5, accepted: 1, generated: 0.5, published: 1 });
    assert.ok(s.uniqueContribution > 0.5);
    assert.equal(buildSourceReport(input).sources.find((s) => s.source === "reddit")!.funnel.shown, 0);
  });

  it("shows the current weight beside the prior with its history in order", () => {
    const rel = (version: string, weight: number, computedAt: string): ReliabilityRow => ({ weightsVersion: version, source: "x", scope: "global", geoKey: "", alpha: 1, beta: 1, n: 0, priorWeight: 0.9, weight, computedAt });
    const input = empty();
    input.reliability = [rel("w-2026-10-17", 0.8, "2026-10-17T21:30:00Z"), rel("w-2026-10-16", 0.9, "2026-10-16T21:30:00Z"), { ...rel("w-2026-10-17", 0.1, "2026-10-17T21:30:00Z"), scope: "state:IN-MH" }];
    const x = buildSourceReport(input).sources.find((s) => s.source === "x")!;
    assert.equal(x.weight, 0.8);
    assert.equal(x.prior, priors.x);
    assert.deepEqual(x.weightHistory.map((h) => h.version), ["w-2026-10-16", "w-2026-10-17"]);
  });

  it("flags weekly drift above PSI 0.25", () => {
    let a = 7;
    const rnd = () => ((a = (a * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const obs = (from: number, mean: number, n: number): ObservationRow[] =>
      Array.from({ length: n }, (_, i) => ({ source: "youtube-shorts", geoKey: "IN", signalId: `s${from}${i}`, kind: "video", title: `v${from}${i}`, rawVolume: 10 ** (mean + (rnd() - 0.5) * 2), observedAt: new Date(NOW - from * DAY).toISOString() }));
    const stable = empty();
    stable.observations = [...obs(10, 4, 300), ...obs(3, 4, 300)];
    assert.equal(buildSourceReport(stable).sources.find((s) => s.source === "youtube-shorts")!.drifting, false);
    const shifted = empty();
    shifted.observations = [...obs(10, 4, 300), ...obs(3, 6, 300)];
    const r = buildSourceReport(shifted);
    assert.equal(r.sources.find((s) => s.source === "youtube-shorts")!.drifting, true);
    assert.ok(r.alerts.some((al) => al.kind === "drift" && al.source === "youtube-shorts"));
  });
});

describe("loading", () => {
  beforeEach(() => resetTrendStore());
  it("loads from empty stores without throwing", async () => {
    const r = await loadSourceReport(NOW);
    assert.equal(r.generatedAt, "2026-10-18T12:00:00.000Z");
    assert.equal(r.geoRows.length, 0);
  });
});

describe("who may open the report", () => {
  it("honours an allowlist, case-insensitively", () => {
    const env = { TREND_ADMIN_EMAILS: "Owner@Example.com, ops@example.com", NODE_ENV: "production" };
    assert.equal(isTrendAdmin({ email: "owner@example.com" }, env), true);
    assert.equal(isTrendAdmin({ email: "ops@example.com" }, env), true);
    assert.equal(isTrendAdmin({ email: "someone@example.com" }, env), false);
  });
  it("without an allowlist: any signed-in user in development, nobody in production", () => {
    assert.equal(isTrendAdmin({ email: "a@b.com" }, { NODE_ENV: "development" }), true);
    assert.equal(isTrendAdmin({ email: "a@b.com" }, { NODE_ENV: "production" }), false);
  });
  it("never for a visitor", () => {
    assert.equal(isTrendAdmin(null, { NODE_ENV: "development" }), false);
    assert.equal(isTrendAdmin({ email: "" }, { TREND_ADMIN_EMAILS: "a@b.com" }), false);
    assert.equal(isTrendAdmin({ email: "a@b.com" }, { TREND_ADMIN_EMAILS: "a@b.com", NODE_ENV: "production" }), true);
  });
});
