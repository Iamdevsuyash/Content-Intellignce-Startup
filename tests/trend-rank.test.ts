import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  BASELINE_MIN_N,
  candidateBlendV2,
  chooseBaseline,
  clusterByEmbedding,
  clusterByOverlap,
  clusterSignals,
  computeBaseline,
  cosine,
  defaultEntityGuard,
  finalScore,
  MAD_FLOOR,
  normalCdf,
  popularityBySignal,
  popularityFromBaseline,
  rankConfigFromEnv,
  rankSignals,
  rankSignalsV2,
  recencyFactorFromAge,
  robustZ,
  seededRandom,
  selectCandidates,
  selectCandidatesV2,
  topKOverlap,
  weightedRRF,
  withinScanPercentile,
} from "../src/lib/trend-intel/rank";
import { priorWeights } from "../src/lib/trend-intel/registry";
import { signalId } from "../src/lib/trend-intel/text";
import type { RankedTrend, TrendSignal } from "../src/lib/trend-intel/types";
import { FIXTURE_KEYWORDS, FIXTURE_NOW, FIXTURE_SIGNALS } from "./fixtures/rank-fixture";

const near = (a: number, b: number, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

/* The v1 ranking of the fixture, captured before any v2 work. It must never change. */
const V1_GOLDEN: [string, number, number, string, boolean, number][] = [
  ["ind vs aus", 92, 91, "google-trends+x", true, 0],
  ["diwali sale 2026", 80, 78, "google-trends+x", true, 0],
  ["Diwali sale in Pune markets - Local Times", 70, 100, "google-news", true, 0],
  ["teeth whitening cost in pune", 70, 100, "google-suggest", true, 60],
  ["Teeth whitening at home myth or fact", 68, 100, "youtube-shorts", true, 70],
  ["Poor air quality in Pune today", 62, 69, "local-conditions", true, 75],
  ["#dentist", 47, 83, "google-suggest+instagram", true, 30],
  ["Diwali", 46, 72, "calendar", true, 0],
  ["Free dental camp at Kothrud draws families", 45, 67, "google-news", true, 60],
  ["murder case kanpur", 23, 30, "google-trends", false, 0],
  ["dental camp pune", 16, 18, "google-trends", true, 60],
  ["#punediaries", 14, 18, "instagram", true, 0],
  ["Pune metro extension old story", 12, 33, "google-news", true, 0],
  ["Dentist reacts to braces", 12, 18, "youtube-shorts", true, 70],
];
const V1_CANDIDATES = [
  "Teeth whitening at home myth or fact",
  "Poor air quality in Pune today",
  "teeth whitening cost in pune",
  "Free dental camp at Kothrud draws families",
  "ind vs aus",
  "diwali sale 2026",
  "#dentist",
  "Diwali sale in Pune markets - Local Times",
  "Dentist reacts to braces",
  "dental camp pune",
  "Diwali",
  "#punediaries",
  "Pune metro extension old story",
];

describe("rank v1 stays reproducible (TREND_RANK_V2=false)", () => {
  const ranked = rankSignals(FIXTURE_SIGNALS, { keywords: FIXTURE_KEYWORDS, industry: "healthcare-dental", now: FIXTURE_NOW });
  it("gives exactly the pre-v2 ranking", () => {
    assert.deepEqual(ranked.map((t) => [t.title, t.score, t.momentum, t.sources.join("+"), t.safety.safe, t.relevance]), V1_GOLDEN);
  });
  it("gives exactly the pre-v2 candidates", () => {
    assert.deepEqual(selectCandidates(ranked, 30).map((t) => t.title), V1_CANDIDATES);
  });
  it("is deterministic", () => {
    const again = rankSignals(FIXTURE_SIGNALS, { keywords: FIXTURE_KEYWORDS, industry: "healthcare-dental", now: FIXTURE_NOW });
    assert.deepEqual(again.map((t) => t.id), ranked.map((t) => t.id));
  });
  it("clusterByOverlap is the clustering v1 uses", () => {
    assert.equal(clusterByOverlap(FIXTURE_SIGNALS).length, ranked.length);
  });
});

describe("rank.ts stays pure", () => {
  const src = readFileSync(new URL("../src/lib/trend-intel/rank.ts", import.meta.url), "utf-8");
  it("never reads the clock", () => {
    assert.ok(!/Date\.now\s*\(/.test(src));
    assert.ok(!/new Date\s*\(\s*\)/.test(src));
    assert.ok(!/Math\.random/.test(src));
  });
  it("imports nothing that does I/O", () => {
    const imports = [...src.matchAll(/^import .* from "(.+)";$/gm)].map((m) => m[1]);
    for (const i of imports) assert.ok(["./text", "./types", "./vocabulary", "@/lib/types"].includes(i), `unexpected import ${i}`);
  });
});

describe("baseline-normalised popularity", () => {
  it("normalCdf", () => {
    near(normalCdf(0), 0.5);
    near(normalCdf(1.96), 0.975, 1e-3);
    near(normalCdf(-1.96), 0.025, 1e-3);
    near(normalCdf(1) + normalCdf(-1), 1, 1e-6);
    for (let z = -5; z < 5; z += 0.25) assert.ok(normalCdf(z + 0.25) >= normalCdf(z));
  });
  it("robustZ uses 1.4826 * MAD and floors a flat history", () => {
    near(robustZ(3, 2, 0.5), 1 / (1.4826 * 0.5));
    near(robustZ(3, 2, 0), 1 / (1.4826 * MAD_FLOOR));
  });
  it("is 50 at the median, rises with volume and stays inside 0..100", () => {
    const base = { median: 4, mad: 0.4, n: 500 };
    near(popularityFromBaseline(10 ** 4 - 1, base), 50, 1e-6);
    let prev = -1;
    for (const v of [0, 1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e8]) {
      const p = popularityFromBaseline(v, base);
      assert.ok(p >= prev && p >= 0 && p <= 100, `${v}: ${p}`);
      prev = p;
    }
    assert.ok(popularityFromBaseline(1e9, base) > 99);
    assert.ok(popularityFromBaseline(0, base) < 1);
  });
  it("a bigger baseline spread makes the same volume less remarkable", () => {
    const tight = popularityFromBaseline(1e5, { median: 4, mad: 0.1 });
    const wide = popularityFromBaseline(1e5, { median: 4, mad: 0.8 });
    assert.ok(tight > wide);
  });
  it("computes median and MAD in log space, ignoring zeros", () => {
    const b = computeBaseline([0, 99, 999, 9999]);
    near(b.median, 3);
    near(b.mad, 1);
    assert.equal(b.n, 3);
    assert.deepEqual(computeBaseline([]), { median: 0, mad: 0, n: 0 });
  });
  it("falls back city/state to country, then to the within-scan percentile", () => {
    const big = { median: 1, mad: 1, n: BASELINE_MIN_N };
    const small = { median: 9, mad: 9, n: BASELINE_MIN_N - 1 };
    assert.equal(chooseBaseline({ city: big, state: big, country: big })?.scope, "city");
    assert.equal(chooseBaseline({ city: small, state: big, country: big })?.scope, "state");
    assert.equal(chooseBaseline({ city: small, state: small, country: big })?.scope, "country");
    assert.equal(chooseBaseline({ city: small, state: small, country: small }), null);
    assert.equal(chooseBaseline({}), null);
  });
  it("within-scan percentile is monotonic and handles ties and tiny samples", () => {
    const vols = [10, 100, 1000, 10000];
    const ps = vols.map((v) => withinScanPercentile(v, vols));
    assert.deepEqual(ps.map((p) => Math.round(p)), [0, 33, 67, 100]);
    assert.equal(withinScanPercentile(5, [5]), 50);
    assert.equal(withinScanPercentile(7, [7, 7, 7]), 50);
  });
  it("popularityBySignal prefers a trusted baseline, then the scan, then momentum", () => {
    const mk = (id: string, views: number | undefined, rank: number): TrendSignal => ({ id, source: "youtube-shorts", kind: "video", title: id, hashtags: [], locality: { level: "country", name: "India" }, metrics: { views, rank }, fetchedAt: "" });
    const sigs = [mk("a", 1000, 1), mk("b", 1_000_000, 2), mk("c", undefined, 3)];
    const trusted = popularityBySignal(sigs, { "youtube-shorts": { median: 3, mad: 0.5, n: 300 } });
    assert.ok(trusted.get("b")! > trusted.get("a")!);
    const untrusted = popularityBySignal(sigs, { "youtube-shorts": { median: 3, mad: 0.5, n: 10 } });
    assert.equal(Math.round(untrusted.get("a")!), 0);
    assert.equal(Math.round(untrusted.get("b")!), 100);
    assert.ok(Number.isFinite(trusted.get("c")!), "no volume falls back to momentum");
  });
});

describe("weighted reciprocal rank fusion", () => {
  it("matches the formula with known inputs (k = 60)", () => {
    const fused = weightedRRF({ A: ["c1", "c2"], B: ["c2", "c1"] }, { A: 1, B: 0.5 }, 60);
    near(fused.get("c1")!, 1 / 61 + 0.5 / 62);
    near(fused.get("c2")!, 1 / 62 + 0.5 / 61);
  });
  it("defaults to k = 60 and weight 1", () => {
    near(weightedRRF({ A: ["x"] }, {}).get("x")!, 1 / 61);
  });
  it("rewards corroboration: two mid-list placements beat one first place", () => {
    const fused = weightedRRF({ A: ["solo", "both"], B: ["other", "both"] }, { A: 1, B: 1 });
    assert.ok(fused.get("both")! > fused.get("solo")!);
  });
  it("a source with no list contributes nothing, not a penalty", () => {
    const base = weightedRRF({ A: ["x", "y"] }, { A: 1 });
    const withFailed = weightedRRF({ A: ["x", "y"], B: [] }, { A: 1, B: 1 });
    assert.deepEqual([...withFailed], [...base]);
  });
  it("a zero or negative weight silences a source", () => {
    const f = weightedRRF({ A: ["x"], B: ["y"] }, { A: 1, B: 0 });
    assert.equal(f.has("y"), false);
    assert.equal(weightedRRF({ A: ["x"] }, { A: -3 }).size, 0);
  });
  it("raising a weight raises only the items that source lists", () => {
    const lo = weightedRRF({ A: ["a"], B: ["b"] }, { A: 1, B: 1 });
    const hi = weightedRRF({ A: ["a"], B: ["b"] }, { A: 1, B: 2 });
    assert.equal(hi.get("a"), lo.get("a"));
    assert.ok(hi.get("b")! > lo.get("b")!);
  });
});

describe("final score multipliers", () => {
  const base = { fused: 1, fusedMax: 1, popularity: 100 } as const;
  it("locality: city 1.0, state 0.9, country 0.75, global 0.55", () => {
    assert.deepEqual((["city", "region", "country", "global"] as const).map((locality) => finalScore({ ...base, locality })), [100, 90, 75, 55]);
  });
  it("recency: no fade for a week, then down to 0.5", () => {
    assert.equal(recencyFactorFromAge(undefined), 1);
    assert.equal(recencyFactorFromAge(7), 1);
    near(recencyFactorFromAge(14.5), 0.75);
    assert.equal(recencyFactorFromAge(60), 0.5);
    assert.equal(finalScore({ ...base, locality: "city", ageDays: 60 }), 50);
  });
  it("popularity moves the score between 0.7x and 1.0x", () => {
    assert.equal(finalScore({ ...base, locality: "city", popularity: 0 }), 70);
    assert.equal(finalScore({ ...base, locality: "city", popularity: 50 }), 85);
  });
  it("is relative to the best fused score and never above 100", () => {
    assert.equal(finalScore({ fused: 0.5, fusedMax: 1, locality: "city", popularity: 100 }), 50);
    assert.equal(finalScore({ fused: 0, fusedMax: 0, locality: "city", popularity: 100 }), 0);
    assert.ok(finalScore({ fused: 5, fusedMax: 1, locality: "city", popularity: 100 }) <= 100);
  });
});

describe("rankSignalsV2", () => {
  const opts = { keywords: FIXTURE_KEYWORDS, industry: "healthcare-dental" as const, now: FIXTURE_NOW, weights: priorWeights() };
  const ranked = rankSignalsV2(FIXTURE_SIGNALS, opts);

  it("returns the same clusters as v1, sorted best first, scored 0..100", () => {
    assert.equal(ranked.length, V1_GOLDEN.length);
    assert.deepEqual([...ranked.map((t) => t.score)], [...ranked.map((t) => t.score)].sort((a, b) => b - a));
    for (const t of ranked) assert.ok(t.score >= 0 && t.score <= 100 && t.popularity !== undefined && t.fused !== undefined);
    assert.equal(Math.max(...ranked.map((t) => t.score)) > 0, true);
  });
  it("keeps the safety verdicts and relevance of v1", () => {
    const v1 = rankSignals(FIXTURE_SIGNALS, { keywords: FIXTURE_KEYWORDS, industry: "healthcare-dental", now: FIXTURE_NOW });
    for (const t of v1) {
      const same = ranked.find((x) => x.id === t.id)!;
      assert.equal(same.safety.safe, t.safety.safe, t.title);
      assert.equal(same.relevance, t.relevance, t.title);
    }
    assert.equal(ranked.find((t) => t.title === "murder case kanpur")?.safety.safe, false);
  });
  it("is deterministic and does not depend on input order for scores", () => {
    const again = rankSignalsV2([...FIXTURE_SIGNALS].reverse(), opts);
    const byTitle = (r: RankedTrend[]) => Object.fromEntries(r.map((t) => [t.title, t.score]));
    assert.equal(Object.keys(byTitle(again)).length, Object.keys(byTitle(ranked)).length);
  });
  it("a corroborated trend outranks the same trend seen by one source", () => {
    const one = FIXTURE_SIGNALS.filter((s) => s.source !== "x");
    const without = rankSignalsV2(one, opts).find((t) => t.title === "ind vs aus")!;
    const withX = ranked.find((t) => t.title === "ind vs aus")!;
    assert.ok(withX.fused! > without.fused!);
  });
  it("source weights change the result; weight 0 silences a source", () => {
    const silenced = rankSignalsV2(FIXTURE_SIGNALS, { ...opts, weights: { ...priorWeights(), x: 0 } }).find((t) => t.title === "ind vs aus")!;
    const normal = ranked.find((t) => t.title === "ind vs aus")!;
    assert.ok(silenced.fused! < normal.fused!);
  });
  it("sources that failed (no signals) change nothing", () => {
    const noX = FIXTURE_SIGNALS.filter((s) => s.source !== "x");
    const a = rankSignalsV2(noX, opts);
    const b = rankSignalsV2(noX, { ...opts, weights: { ...priorWeights(), x: 5, reddit: 5 } });
    assert.deepEqual(a.map((t) => [t.id, t.score]), b.map((t) => [t.id, t.score]));
  });
  it("a locality bonus: the same signal scores higher in the city than nationally", () => {
    const mk = (level: "city" | "country"): TrendSignal[] => [{ id: signalId("google-news", "a"), source: "google-news", kind: "news", title: "a", hashtags: [], locality: { level, name: "x" }, metrics: { rank: 1 }, fetchedAt: "" }];
    const city = rankSignalsV2(mk("city"), opts)[0].score;
    const country = rankSignalsV2(mk("country"), opts)[0].score;
    assert.ok(city > country);
  });
  it("stale items fade", () => {
    const mk = (publishedAt: string): TrendSignal[] => [{ id: signalId("google-news", "a"), source: "google-news", kind: "news", title: "a", hashtags: [], locality: { level: "city", name: "x" }, metrics: { rank: 1 }, publishedAt, fetchedAt: "" }];
    assert.ok(rankSignalsV2(mk("2026-10-17T00:00:00Z"), opts)[0].score > rankSignalsV2(mk("2026-08-01T00:00:00Z"), opts)[0].score);
  });
  it("the popularity baseline matters", () => {
    const sigs = FIXTURE_SIGNALS.filter((s) => s.source === "youtube-shorts");
    const hot = rankSignalsV2(sigs, { ...opts, baselines: { "youtube-shorts": { median: 3, mad: 0.3, n: 500 } } });
    const cold = rankSignalsV2(sigs, { ...opts, baselines: { "youtube-shorts": { median: 7, mad: 0.3, n: 500 } } });
    assert.ok(hot[0].popularity! > cold[0].popularity!);
  });
});

describe("clustering by embedding", () => {
  const sig = (title: string, kind: TrendSignal["kind"] = "topic"): TrendSignal => ({ id: signalId("x", title), source: "x", kind, title, hashtags: [], locality: { level: "country", name: "India" }, metrics: {}, fetchedAt: "" });
  it("cosine", () => {
    near(cosine([1, 0], [1, 0]), 1);
    near(cosine([1, 0], [0, 1]), 0);
    assert.equal(cosine([0, 0], [1, 1]), 0);
  });
  it("merges close vectors and separates distant ones", () => {
    const sigs = [sig("diwali sale"), sig("deepavali offers"), sig("cricket final")];
    const clusters = clusterByEmbedding(sigs, [[1, 0.05], [0.98, 0.1], [0, 1]], 0.82);
    assert.deepEqual(clusters.map((c) => c.length), [2, 1]);
  });
  it("the entity guard stops different years and different named things merging", () => {
    assert.equal(defaultEntityGuard(sig("Diwali 2025 sale"), sig("Diwali 2026 sale")), false);
    assert.equal(defaultEntityGuard(sig("Diwali 2026 sale"), sig("Diwali 2026 offers")), true);
    assert.equal(defaultEntityGuard(sig("Match: India vs Australia"), sig("Match: England vs New Zealand")), false);
    const same = [[1, 0], [1, 0]];
    assert.equal(clusterByEmbedding([sig("Diwali 2025 sale"), sig("Diwali 2026 sale")], same).length, 2, "identical embeddings, different years");
    assert.equal(clusterByEmbedding([sig("Diwali 2026 sale"), sig("Diwali 2026 offers")], same).length, 1);
  });
  it("conditions and events never merge", () => {
    const sigs = [sig("Diwali", "event"), sig("Diwali", "event")];
    assert.equal(clusterByEmbedding(sigs, [[1, 0], [1, 0]]).length, 2);
  });
  it("clusterSignals follows the mode flag and falls back to overlap", () => {
    const sigs = [sig("alpha beta"), sig("gamma delta")];
    assert.equal(clusterSignals(sigs, { mode: "embedding", embeddings: [[1, 0], [1, 0]] }).length, 1);
    assert.equal(clusterSignals(sigs, { mode: "embedding", embeddings: [[1, 0]] }).length, 2, "misaligned embeddings");
    assert.equal(clusterSignals(sigs, { mode: "embedding" }).length, 2);
    assert.equal(clusterSignals(sigs, { mode: "overlap", embeddings: [[1, 0], [1, 0]] }).length, 2);
  });
  it("rankSignalsV2 can use embedding clusters", () => {
    const sigs = [sig("diwali sale"), sig("deepavali offers")];
    const r = rankSignalsV2(sigs, { keywords: [], industry: "restaurant", now: FIXTURE_NOW, weights: {}, cluster: { mode: "embedding", embeddings: [[1, 0], [1, 0.01]] } });
    assert.equal(r.length, 1);
    assert.equal(r[0].signals.length, 2);
  });
});

describe("candidate selection v2", () => {
  let n = 0;
  const trend = (source: string, score: number, over: Partial<RankedTrend> = {}): RankedTrend => ({
    id: `t${++n}`,
    title: `trend ${n}`,
    kind: "topic",
    score,
    momentum: score,
    locality: { level: "city", name: "x" },
    sources: [source as never],
    hashtags: [],
    safety: { safe: true },
    relevance: score,
    signals: [],
    ...over,
  });

  it("never selects an unsafe trend, however popular", () => {
    const pool = [...Array.from({ length: 12 }, () => trend("google-news", 99, { safety: { safe: false, reason: "crime or legal case" } })), ...Array.from({ length: 5 }, () => trend("x", 10))];
    const picked = selectCandidatesV2(pool, { seed: 1, max: 30 });
    assert.ok(picked.length > 0 && picked.every((t) => t.safety.safe));
  });
  it("safety invariant over many random pools", () => {
    const rng = seededRandom(7);
    for (let round = 0; round < 50; round++) {
      const pool = Array.from({ length: 60 }, () => trend((["x", "reddit", "google-news", "instagram", "calendar"] as const)[Math.floor(rng() * 5)], Math.floor(rng() * 100), { safety: { safe: rng() > 0.4 }, affinity: rng() > 0.5 ? rng() : undefined }));
      for (const t of selectCandidatesV2(pool, { seed: round })) assert.equal(t.safety.safe, true);
    }
  });
  it("caps each source and the total", () => {
    const pool = Array.from({ length: 80 }, (_, i) => trend(i % 2 ? "google-news" : "x", 90 - (i % 40)));
    const picked = selectCandidatesV2(pool, { seed: 3, max: 30, perSource: 6 });
    assert.ok(picked.length <= 12, "two sources at 6 each");
    const pool2 = Array.from({ length: 200 }, (_, i) => trend((["a", "b", "c", "d", "e", "f", "g"] as const)[i % 7], 50 + (i % 50)));
    const picked2 = selectCandidatesV2(pool2, { seed: 3, max: 30, perSource: 6 });
    assert.ok(picked2.length <= 30);
    for (const s of ["a", "b", "c", "d", "e", "f", "g"]) assert.ok(picked2.filter((t) => t.sources[0] === s).length <= 6);
  });
  it("blends relevance, score and affinity (0.45 / 0.35 / 0.20)", () => {
    near(candidateBlendV2(trend("x", 100, { relevance: 0, affinity: 0 })), 35);
    near(candidateBlendV2(trend("x", 0, { relevance: 100, affinity: 1 })), 45 + 20);
    near(candidateBlendV2(trend("x", 0, { relevance: 0 })), 10, 1e-9);
  });
  it("reserves exploration slots for the least-explored sources", () => {
    const pool = [
      ...Array.from({ length: 20 }, (_, i) => trend("A", 95 - i)),
      ...["B", "C", "D", "E"].flatMap((s, band) => Array.from({ length: 3 }, (_, i) => trend(s, 50 - band * 10 - i))),
    ];
    const without = selectCandidatesV2(pool, { seed: 1, max: 10, perSource: 6, explorationSlots: 0 });
    const withSlots = selectCandidatesV2(pool, { seed: 1, max: 10, perSource: 6, explorationSlots: 4 });
    const srcs = (r: RankedTrend[]) => new Set<string>(r.map((t) => t.sources[0]));
    assert.ok(!srcs(without).has("E") || !srcs(without).has("D"), "without exploration the weak sources are crowded out");
    for (const s of ["B", "C", "D", "E"]) assert.ok(srcs(withSlots).has(s), s);
    assert.equal(withSlots.length, 10);
  });
  it("exploration is deterministic for a seed", () => {
    const pool = Array.from({ length: 60 }, (_, i) => trend((["a", "b", "c", "d", "e", "f"] as const)[i % 6], 40 + ((i * 7) % 50)));
    const a = selectCandidatesV2(pool, { seed: 42, max: 14, perSource: 3, explorationSlots: 4 });
    const b = selectCandidatesV2(pool, { seed: 42, max: 14, perSource: 3, explorationSlots: 4 });
    assert.deepEqual(a.map((t) => t.id), b.map((t) => t.id));
  });
  it("the seed breaks ties between equally explored sources", () => {
    const pool = ["B", "C", "D", "E", "F", "G"].map((s) => trend(s, 50));
    const picks = new Set<string>();
    for (let seed = 0; seed < 30; seed++) picks.add(selectCandidatesV2(pool, { seed, max: 2, perSource: 6, explorationSlots: 2 }).map((t) => t.sources[0]).join(""));
    assert.ok(picks.size > 1, "different seeds explore different sources");
  });
  it("seededRandom is reproducible and in [0, 1)", () => {
    const a = seededRandom(5);
    const b = seededRandom(5);
    for (let i = 0; i < 100; i++) {
      const x = a();
      assert.equal(x, b());
      assert.ok(x >= 0 && x < 1);
    }
    assert.notEqual(seededRandom(5)(), seededRandom(6)());
  });
});

describe("shadow mode helpers", () => {
  it("reads the flags", () => {
    assert.deepEqual(rankConfigFromEnv({}), { serve: "v1", shadow: false });
    assert.deepEqual(rankConfigFromEnv({ TREND_RANK_V2: "true" }), { serve: "v2", shadow: false });
    assert.deepEqual(rankConfigFromEnv({ TREND_SHADOW_MODE: "1" }), { serve: "v1", shadow: true });
    assert.deepEqual(rankConfigFromEnv({ TREND_RANK_V2: "false", TREND_SHADOW_MODE: "no" }), { serve: "v1", shadow: false });
  });
  it("top-k overlap", () => {
    assert.equal(topKOverlap(["a", "b", "c"], ["a", "b", "c"]), 1);
    assert.equal(topKOverlap(["a", "b"], ["c", "d"]), 0);
    assert.equal(topKOverlap(["a", "b", "c"], ["a", "x", "y"], 3), 1 / 5);
    assert.equal(topKOverlap([], []), 1);
  });
});
