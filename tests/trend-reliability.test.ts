import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  agreementMatrix,
  betaPosterior,
  blendWeight,
  computeWeights,
  corroborationRate,
  EVENT_REWARD,
  ewma,
  freshnessFactor,
  healthScore,
  hierarchicalPosteriors,
  jaccard,
  leadLag,
  limitChange,
  MAX_WEIGHT,
  MIN_WEIGHT,
  okRateEwma,
  pickScope,
  priorFromMean,
  rbo,
  relativeReward,
  rewardFor,
  rewardsFor,
  sampleBeta,
  sampleGamma,
  scopeKeys,
  thompsonWeights,
  uniqueContribution,
  type FeedbackInput,
} from "../src/lib/trend-intel/reliability";
import { seededRandom } from "../src/lib/trend-intel/rank";
import { priorWeights } from "../src/lib/trend-intel/registry";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

describe("reliability.ts is pure", () => {
  const src = readFileSync(new URL("../src/lib/trend-intel/reliability.ts", import.meta.url), "utf-8");
  it("reads no clock, no randomness, no I/O", () => {
    assert.ok(!/Date\.now|new Date\(|Math\.random|fetch\(|from "node:|server-only/.test(src));
    assert.deepEqual([...src.matchAll(/^import .* from "(.+)";$/gm)].map((m) => m[1]), []);
  });
});

describe("smoothing and health", () => {
  it("ewma takes the first value as is, then blends with lambda 0.2", () => {
    assert.equal(ewma(undefined, 0.8), 0.8);
    near(ewma(0.8, 0.0), 0.64);
    near(ewma(0.5, 1, 0.5), 0.75);
    let v: number | undefined;
    for (const x of [1, 1, 1, 0]) v = ewma(v, x);
    near(v!, 0.2 * 0 + 0.8 * 1);
  });
  it("freshness: 1 up to 48 h, then falls to 0.3 at 14 days and stays there", () => {
    assert.equal(freshnessFactor(undefined), 1);
    assert.equal(freshnessFactor(48), 1);
    near(freshnessFactor(14 * 24), 0.3);
    assert.equal(freshnessFactor(100 * 24), 0.3);
    let prev = 1;
    for (let h = 48; h <= 400; h += 10) {
      const f = freshnessFactor(h);
      assert.ok(f <= prev);
      prev = f;
    }
  });
  it("health = ok-rate EWMA x freshness; unknown without an ok-rate", () => {
    assert.equal(healthScore(undefined, 5), undefined);
    near(healthScore(0.9, 10)!, 0.9);
    near(healthScore(0.9, 14 * 24)!, 0.27);
    assert.equal(healthScore(1.7), 1);
  });
  it("okRateEwma walks the days in order and skips days with no attempts", () => {
    near(okRateEwma([{ ok: 10, attempts: 10 }, { ok: 0, attempts: 0 }, { ok: 5, attempts: 10 }])!, 0.2 * 0.5 + 0.8 * 1);
    assert.equal(okRateEwma([]), undefined);
  });
});

describe("agreement between sources", () => {
  it("rbo: identical lists score 1, disjoint 0, empty 0", () => {
    near(rbo(["a", "b", "c"], ["a", "b", "c"]), 1);
    near(rbo(["a", "b", "c"], ["x", "y", "z"]), 0);
    assert.equal(rbo([], ["a"]), 0);
  });
  it("rbo is top-weighted: a swap at the top hurts more than a swap at the bottom", () => {
    const base = ["a", "b", "c", "d", "e", "f"];
    const topSwap = ["b", "a", "c", "d", "e", "f"];
    const bottomSwap = ["a", "b", "c", "d", "f", "e"];
    assert.ok(rbo(base, topSwap) < rbo(base, bottomSwap));
    assert.ok(rbo(base, topSwap) < 1);
  });
  it("rbo is symmetric and stays in [0, 1]; larger p weighs depth more", () => {
    const a = ["a", "b", "c", "d"];
    const b = ["a", "c", "x", "b"];
    near(rbo(a, b), rbo(b, a));
    assert.ok(rbo(a, b) >= 0 && rbo(a, b) <= 1);
    assert.notEqual(rbo(a, b, 0.5), rbo(a, b, 0.95));
  });
  it("rbo of an item present in both lists but shifted counts the overlap once", () => {
    // a=[x,y], b=[y,x]: depth 1 overlap 0, depth 2 overlap 2/2.
    const p = 0.9;
    near(rbo(["x", "y"], ["y", "x"], p), ((1 - p) / (1 - p ** 2)) * (p ** 0 * 0 + p ** 1 * 1));
  });
  it("jaccard and the agreement matrix", () => {
    near(jaccard(new Set(["a", "b"]), new Set(["b", "c"])), 1 / 3);
    assert.equal(jaccard(new Set(), new Set()), 0);
    const m = agreementMatrix({ A: new Set(["1", "2"]), B: new Set(["2", "3"]), C: new Set() });
    near(m.A.B, 1 / 3);
    near(m.B.A, m.A.B);
    assert.equal(m.A.A, 1);
    assert.equal(m.C.C, 0);
  });
  it("corroboration rate: share of a source's trends another source also saw", () => {
    const sets = { A: new Set(["1", "2", "3", "4"]), B: new Set(["2"]), C: new Set(["3", "9"]) };
    near(corroborationRate("A", sets)!, 0.5);
    near(corroborationRate("B", sets)!, 1);
    assert.equal(corroborationRate("Z", sets), undefined);
    assert.equal(corroborationRate("A", { A: new Set() }), undefined);
  });
  it("lead-lag: positive when the source sees trends before Google Trends, inside the window only", () => {
    const H = 3_600_000;
    const t0 = Date.parse("2026-10-10T00:00:00Z");
    const firstSeen = {
      x: { a: t0, b: t0 + 2 * H, c: t0 + 4 * H, far: t0 },
      "google-trends": { a: t0 + 6 * H, b: t0 + 8 * H, c: t0 + 10 * H, far: t0 + 200 * H, onlyG: t0 },
    };
    const r = leadLag(firstSeen, "x");
    assert.equal(r.n, 3, "the trend 200 h apart is outside the 72 h window");
    assert.equal(r.medianHours, 6);
    assert.equal(leadLag(firstSeen, "x", "google-trends", 300).n, 4);
    const lags = leadLag({ ...firstSeen, y: { a: t0 + 12 * H } }, "y");
    assert.equal(lags.medianHours, -6, "a source that is behind has a negative lead");
    assert.deepEqual(leadLag({}, "x"), { medianHours: undefined, n: 0 });
  });
});

describe("rewards", () => {
  it("shown 0, dismissed 0, accepted 0.3, generated 0.6, approved 1, published 1", () => {
    assert.deepEqual(EVENT_REWARD, { shown: 0, dismissed: 0, accepted: 0.3, generated: 0.6, approved: 1, published: 1 });
  });
  it("adds 0.5 only to a published post that beat the median, capped at 1.5", () => {
    assert.equal(rewardFor("published", 1.4), 1.5);
    assert.equal(rewardFor("published", 0.9), 1);
    assert.equal(rewardFor("published"), 1);
    assert.equal(rewardFor("approved", 3), 1);
    assert.equal(rewardFor("generated", 3), 0.6);
  });
  const fb = (event: FeedbackInput["event"], shares: Record<string, number>, engagementRatio?: number): FeedbackInput => ({ event, contributingSources: shares, engagementRatio });
  it("attributes rewards by share", () => {
    const rows = [fb("approved", { A: 0.75, B: 0.25 }), fb("accepted", { B: 1 })];
    assert.deepEqual(rewardsFor("A", rows), [{ r: 1, w: 0.75 }]);
    assert.deepEqual(rewardsFor("B", rows), [{ r: 1, w: 0.25 }, { r: 0.3, w: 1 }]);
    assert.deepEqual(rewardsFor("C", rows), []);
  });
  it("unique contribution: reward only this source produced, over all it touched", () => {
    const rows = [fb("approved", { A: 1 }), fb("approved", { A: 0.5, B: 0.5 }), fb("accepted", { A: 1 })];
    near(uniqueContribution("A", rows), (1 + 0.3) / (1 + 1 + 0.3));
    assert.equal(uniqueContribution("B", rows), 0);
    assert.equal(uniqueContribution("A", []), 0);
    assert.equal(uniqueContribution("A", [fb("shown", { A: 1 })]), 0, "no reward, no credit");
  });
});

describe("beta posteriors", () => {
  it("with no data the posterior is the prior", () => {
    const { alpha0, beta0 } = priorFromMean(0.3, 20);
    const p = betaPosterior(alpha0, beta0, []);
    near(p.mean, 0.3);
    assert.equal(p.n, 0);
  });
  it("good outcomes raise the mean, zero outcomes lower it, more data moves it further", () => {
    const { alpha0, beta0 } = priorFromMean(0.3, 20);
    const up = betaPosterior(alpha0, beta0, [{ r: 1, w: 1 }]);
    const down = betaPosterior(alpha0, beta0, [{ r: 0, w: 1 }]);
    const upMore = betaPosterior(alpha0, beta0, Array.from({ length: 50 }, () => ({ r: 1, w: 1 })));
    assert.ok(down.mean < 0.3 && 0.3 < up.mean && up.mean < upMore.mean);
    near(up.alpha, alpha0 + 1);
    near(up.beta, beta0);
    near(down.beta, beta0 + 1);
  });
  it("a reward above 1 never lowers beta and is capped at 1.5", () => {
    const p = betaPosterior(1, 1, [{ r: 5, w: 1 }]);
    near(p.alpha, 2.5);
    near(p.beta, 1);
  });
  it("share weights scale the evidence", () => {
    const half = betaPosterior(1, 1, [{ r: 1, w: 0.5 }]);
    const full = betaPosterior(1, 1, [{ r: 1, w: 1 }]);
    assert.ok(half.mean < full.mean);
    near(half.n, 0.5);
  });
  it("hierarchy: a scope with no data inherits its parent; one with lots of data departs from it", () => {
    const k = scopeKeys("restaurant", "IN-MH");
    const good = (n: number) => Array.from({ length: n }, () => ({ r: 1, w: 1 }));
    const post = hierarchicalPosteriors({ global: good(40), [k.industry]: [], [k.state]: good(300), [k.industryState]: [] }, 0.15, 20);
    near(post[k.industry].mean, post.global.mean, 1e-12);
    assert.ok(post[k.state].mean > post.global.mean);
    near(post[k.industryState].mean, (post[k.industry].mean + post[k.state].mean) / 2, 1e-12);
  });
  it("relative reward is 0.5 at the reference and clamps to [0, 1]", () => {
    assert.equal(relativeReward(0.2, 0.2), 0.5);
    assert.equal(relativeReward(0.9, 0.2), 1);
    assert.equal(relativeReward(0, 0.2), 0);
    assert.equal(relativeReward(0.3, 0), 0.5);
  });
});

describe("blending, clamping, daily limit", () => {
  it("with no evidence the weight is exactly the prior", () => {
    for (const prior of [0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 1]) {
      assert.equal(blendWeight(prior, undefined, 0.5, 0, 0), prior);
      assert.equal(blendWeight(prior, 1, 0.9, 1, 0), prior, "reward index is ignored until there is feedback");
    }
  });
  it("lambda = n0 / (n0 + n): data and prior count equally at n = n0", () => {
    const learned = (0.4 + 1.2 * 1) * (0.95 + 0.1 * 0);
    near(blendWeight(1, undefined, 1, 0, 50, 50), 0.5 + 0.5 * learned);
    assert.ok(blendWeight(1, undefined, 1, 0, 500) > blendWeight(1, undefined, 1, 0, 50));
  });
  it("average reward leaves the weight near the prior; poor reward lowers it; good reward raises it", () => {
    near(blendWeight(0.8, undefined, 0.5, 0.5, 1000), 0.8, 0.05);
    assert.ok(blendWeight(0.8, undefined, 0.1, 0, 1000) < 0.8);
    assert.ok(blendWeight(0.8, undefined, 0.95, 0.5, 1000) > 0.8);
  });
  it("poor health scales the weight down, never below the floor", () => {
    near(blendWeight(0.8, 0.5, 0.5, 0, 0), 0.4);
    assert.equal(blendWeight(0.8, 0.0, 0.5, 0, 0), MIN_WEIGHT);
  });
  it("clamps to [0.2, 1.5]", () => {
    assert.equal(blendWeight(5, undefined, 1, 1, 1e6), MAX_WEIGHT);
    assert.equal(blendWeight(0.01, undefined, 0, 0, 1e6), MIN_WEIGHT);
  });
  it("limits a day's change to +-20 %", () => {
    near(limitChange(1, 5), 1.2);
    near(limitChange(1, 0.1), 0.8);
    near(limitChange(1, 1.1), 1.1);
    assert.equal(limitChange(undefined, 3), 3);
    assert.equal(limitChange(0, 3), 3);
    near(limitChange(0.5, 1.5, 0.5), 0.75);
  });
});

describe("computeWeights", () => {
  const priors = priorWeights();
  const sources = Object.keys(priors);

  it("with no data at all the weights are exactly the static priors", () => {
    const out = computeWeights({ sources, priors, evidence: {}, feedbackByScope: {} });
    assert.deepEqual(Object.keys(out), ["global"]);
    for (const row of out.global) assert.equal(row.weight, priors[row.source as keyof typeof priors], row.source);
  });
  it("health evidence alone does not move a healthy source but does lower a failing one", () => {
    const out = computeWeights({ sources, priors, evidence: { "google-news": { okRateEwma: 1 }, x: { okRateEwma: 0.4, newestAgeH: 5 } }, feedbackByScope: {} });
    const w = Object.fromEntries(out.global.map((r) => [r.source, r.weight]));
    assert.equal(w["google-news"], priors["google-news"]);
    near(w.x, priors.x * 0.8, 1e-9); // 0.4x wanted, limited to -20 % on the first night
    const second = computeWeights({ sources, priors, evidence: { x: { okRateEwma: 0.4, newestAgeH: 5 } }, feedbackByScope: {}, previous: { global: { x: w.x } } });
    near(second.global.find((r) => r.source === "x")!.weight, priors.x * 0.8 * 0.8, 1e-9);
  });
  it("a source whose trends keep getting approved gains weight; one that is always dismissed loses it", () => {
    const rows: FeedbackInput[] = [];
    for (let i = 0; i < 120; i++) {
      rows.push({ event: "shown", contributingSources: { "google-news": 1 } }, { event: "approved", contributingSources: { "google-news": 1 } });
      rows.push({ event: "shown", contributingSources: { "google-suggest": 1 } }, { event: "dismissed", contributingSources: { "google-suggest": 1 } });
    }
    const out = computeWeights({ sources, priors, evidence: {}, feedbackByScope: { global: rows } });
    const w = Object.fromEntries(out.global.map((r) => [r.source, r.weight]));
    assert.ok(w["google-news"] > priors["google-news"]);
    assert.ok(w["google-suggest"] < priors["google-suggest"]);
    assert.equal(w.reddit, priors.reddit, "a source with no feedback keeps its prior");
  });
  it("the daily limit holds against the previous version", () => {
    const rows: FeedbackInput[] = Array.from({ length: 400 }, () => ({ event: "approved", contributingSources: { "google-news": 1 } }));
    const prev = { global: Object.fromEntries(sources.map((s) => [s, priors[s as keyof typeof priors]])) };
    const out = computeWeights({ sources, priors, evidence: {}, feedbackByScope: { global: rows }, previous: prev });
    const row = out.global.find((r) => r.source === "google-news")!;
    assert.ok(row.weight <= priors["google-news"] * 1.2 + 1e-12);
    assert.ok(row.weight > priors["google-news"]);
    for (const r of out.global) assert.ok(Math.abs(r.weight - priors[r.source as keyof typeof priors]) <= priors[r.source as keyof typeof priors] * 0.2 + 1e-12);
  });
  it("computes every scope it is given and picks the most specific one with enough data", () => {
    const k = scopeKeys("restaurant", "IN-MH");
    const some: FeedbackInput[] = Array.from({ length: 30 }, () => ({ event: "accepted", contributingSources: { calendar: 1 } }));
    const out = computeWeights({ sources, priors, evidence: {}, feedbackByScope: { global: some, [k.industry]: some, [k.industryState]: some.slice(0, 5) } });
    assert.deepEqual(Object.keys(out).sort(), ["global", k.industry, k.industryState].sort());
    const n = Object.fromEntries(Object.entries(out).map(([s, rows]) => [s, rows.find((r) => r.source === "calendar")!.n]));
    assert.equal(pickScope(k, n), k.industry);
    assert.equal(pickScope(k, { ...n, [k.industryState]: 25 }), k.industryState);
    assert.equal(pickScope(k, {}), "global");
  });
  it("every weight stays inside [0.2, 1.5]", () => {
    const rows: FeedbackInput[] = [];
    const rng = seededRandom(11);
    const events = ["shown", "dismissed", "accepted", "generated", "approved", "published"] as const;
    for (let i = 0; i < 2000; i++) {
      const a = sources[Math.floor(rng() * sources.length)];
      const b = sources[Math.floor(rng() * sources.length)];
      rows.push({ event: events[Math.floor(rng() * events.length)], contributingSources: a === b ? { [a]: 1 } : { [a]: 0.6, [b]: 0.4 }, engagementRatio: rng() * 2 });
    }
    const out = computeWeights({ sources, priors, evidence: Object.fromEntries(sources.map((s) => [s, { okRateEwma: rng(), newestAgeH: rng() * 500 }])), feedbackByScope: { global: rows } });
    for (const r of out.global) assert.ok(r.weight >= MIN_WEIGHT && r.weight <= MAX_WEIGHT, `${r.source}: ${r.weight}`);
  });
});

describe("Thompson sampling", () => {
  it("gamma and beta samples have the right mean and are reproducible", () => {
    const rng = seededRandom(3);
    let g = 0;
    let b = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      g += sampleGamma(2.5, rng);
      b += sampleBeta(2, 6, rng);
    }
    near(g / N, 2.5, 0.15);
    near(b / N, 0.25, 0.02);
    assert.equal(sampleBeta(2, 3, seededRandom(9)), sampleBeta(2, 3, seededRandom(9)));
    const small = sampleGamma(0.4, seededRandom(1));
    assert.ok(small > 0 && Number.isFinite(small));
  });
  it("with no feedback the sampled weights are exactly the priors (nothing to explore)", () => {
    const priors = priorWeights();
    const sources = Object.keys(priors);
    const rows = computeWeights({ sources, priors, evidence: {}, feedbackByScope: {} }).global;
    const w = thompsonWeights(rows, {}, seededRandom(5));
    for (const s of sources) assert.equal(w[s], priors[s as keyof typeof priors]);
  });
  it("with evidence the weights vary by seed, are reproducible per seed and stay in range", () => {
    const priors = priorWeights();
    const sources = Object.keys(priors);
    const fb: FeedbackInput[] = Array.from({ length: 60 }, (_, i) => ({ event: i % 10 === 0 ? "approved" : "dismissed", contributingSources: { "google-news": 1 } }));
    const rows = computeWeights({ sources, priors, evidence: {}, feedbackByScope: { global: fb } }).global;
    const a = thompsonWeights(rows, {}, seededRandom(1));
    const a2 = thompsonWeights(rows, {}, seededRandom(1));
    const b = thompsonWeights(rows, {}, seededRandom(2));
    assert.deepEqual(a, a2);
    assert.notEqual(a["google-news"], b["google-news"]);
    for (const v of Object.values(a)) assert.ok(v >= MIN_WEIGHT && v <= MAX_WEIGHT);
  });
});
