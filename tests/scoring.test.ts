import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDemoDataset } from "../src/lib/demo/seed";
import { accountSignals } from "../src/lib/analytics/aggregate";
import { computePerformanceScore, inferCategory, matchTrends, scoreHook } from "../src/lib/scoring/performance-score";
import { applyCalibration, calibrationPairs, describeCalibration, fitCalibration, MIN_CALIBRATION_POSTS, NO_CALIBRATION, type CalibrationPair } from "../src/lib/scoring/calibration";
import type { Post, Publication } from "../src/lib/types";

const ds = getDemoDataset();
const signals = accountSignals(ds.posts);

describe("performance score heuristic", () => {
  it("returns a bounded, explainable result", () => {
    const r = computePerformanceScore({
      idea: "5 signs you need a root canal (and 2 you don't)",
      platform: "instagram",
      format: "reel",
      industry: "healthcare-dental",
      postingHour: 19,
      trends: ds.trends,
      accountSignals: signals,
    });
    assert.ok(r.score >= 0 && r.score <= 100);
    assert.equal(r.factors.length, 7);
    const weight = r.factors.reduce((s, f) => s + f.weight, 0);
    assert.ok(Math.abs(weight - 1) < 1e-9, `weights sum to 1 (got ${weight})`);
    for (const f of r.factors) {
      assert.ok(f.score >= 0 && f.score <= 100, f.label);
      assert.ok(f.explanation.length > 10, `${f.label} has an explanation`);
    }
    assert.ok(r.expectedReach.low < r.expectedReach.mid && r.expectedReach.mid < r.expectedReach.high);
    assert.ok(r.viralityProbability >= 1 && r.viralityProbability <= 92);
    assert.ok(["A", "B", "C", "D"].includes(r.grade));
  });

  it("ranks a strong educational reel above a promotional image", () => {
    const strong = computePerformanceScore({
      idea: "Why do your gums bleed while brushing? Dentist explains 3 causes",
      platform: "instagram",
      format: "reel",
      industry: "healthcare-dental",
      postingHour: 19,
      trends: ds.trends,
      accountSignals: signals,
    });
    const weak = computePerformanceScore({
      idea: "Diwali offer 20% off on cleaning, book now",
      platform: "instagram",
      format: "image",
      industry: "healthcare-dental",
      postingHour: 3,
      trends: ds.trends,
      accountSignals: signals,
    });
    assert.ok(strong.score > weak.score, `strong ${strong.score} > weak ${weak.score}`);
    assert.ok(weak.improvements.length >= 2, "weak idea gets concrete improvements");
  });

  it("scores hooks using recognisable patterns", () => {
    const numbered = scoreHook("3 mistakes you make while brushing at night");
    const plain = scoreHook("Our clinic timings have changed");
    assert.ok(numbered.score > plain.score);
    assert.ok(numbered.reasons.length > 0);
  });

  it("matches ideas to live trends and infers categories", () => {
    const m = matchTrends("Dentist reacts to viral DIY whitening hack", ds.trends);
    assert.ok(m.length > 0, "at least one trend matched");
    assert.equal(inferCategory("Before & after: aligners in 8 months"), "before-after");
    assert.equal(inferCategory("Is charcoal toothpaste really safe?"), "myth-busting");
    assert.equal(inferCategory("Free dental camp this Sunday"), "promotional");
  });
});

/* ---------------------------------- calibration ---------------------------------- */

const NOW = new Date("2026-10-14T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
/** n posts, predictions spread over 40–80, published recently, whose outcome is `outcome(predicted)`. */
const pairsOf = (n: number, outcome: (p: number) => number, age = (i: number) => 5 + i): CalibrationPair[] =>
  Array.from({ length: n }, (_, i) => {
    const predicted = 40 + ((i * 17) % 41);
    return { predicted, actual: outcome(predicted), at: daysAgo(age(i)) };
  });

describe("predictor calibration", () => {
  it("does nothing below the minimum sample, however far off the predictions were", () => {
    const c = fitCalibration(pairsOf(MIN_CALIBRATION_POSTS - 1, (p) => p - 30), NOW);
    assert.equal(c.applied, false);
    assert.equal(c.samples, MIN_CALIBRATION_POSTS - 1);
    assert.match(c.reason ?? "", /Needs 1 more published post/);
    assert.deepEqual(applyCalibration(63, c), { score: 63, delta: 0 });
    assert.match(describeCalibration(c) ?? "", /not calibrated yet/);
    assert.equal(describeCalibration(NO_CALIBRATION), undefined, "no history, nothing to say");
  });

  it("corrects a heuristic that is too generous, by less than the full gap", () => {
    const c = fitCalibration(pairsOf(24, (p) => p - 15), NOW);
    assert.equal(c.applied, true);
    assert.ok(c.bias < -5 && c.bias > -15, `bias ${c.bias} is down but shrunk toward the prior`);
    assert.ok(c.errorAfter! < c.errorBefore!, `${c.errorBefore} -> ${c.errorAfter}`);
    const { score, delta } = applyCalibration(70, c);
    assert.ok(score < 70 && delta === score - 70);
    assert.match(describeCalibration(c) ?? "", /calibrated from 24 of this account's published posts/);
  });

  it("lets small samples barely move the score and large ones move it more", () => {
    const few = fitCalibration(pairsOf(MIN_CALIBRATION_POSTS, (p) => p - 15), NOW);
    const many = fitCalibration(pairsOf(60, (p) => p - 15, (i) => 5 + (i % 20)), NOW);
    assert.ok(few.applied && many.applied);
    assert.ok(Math.abs(few.bias) < 0.5 * 15, `few ${few.bias}`);
    assert.ok(Math.abs(many.bias) > Math.abs(few.bias) + 3, `many ${many.bias} vs few ${few.bias}`);
    assert.ok(few.shrinkage < many.shrinkage);
  });

  it("weights recent posts above old ones", () => {
    // Old posts were 20 too generous, recent ones were right: the old ones should mostly be forgotten.
    const old = pairsOf(10, (p) => p - 20, (i) => 300 + i);
    const recent = pairsOf(10, (p) => p, (i) => 4 + i);
    const mixed = fitCalibration([...old, ...recent], NOW);
    const equalAge = fitCalibration([...old, ...recent].map((p, i) => ({ ...p, at: daysAgo(10 + i) })), NOW);
    assert.ok(Math.abs(mixed.bias) < Math.abs(equalAge.bias) - 2, `recency-weighted ${mixed.bias} vs flat ${equalAge.bias}`);
    assert.ok(mixed.effectiveSamples < 20);
  });

  it("learns a compressed scale as a slope, within limits, and clamps extreme gaps", () => {
    const flat = fitCalibration(pairsOf(40, (p) => 60 + 0.4 * (p - 60), (i) => 5 + (i % 15)), NOW);
    assert.ok(flat.applied && flat.slope < 0.95 && flat.slope >= 0.7, `slope ${flat.slope}`);
    const extreme = fitCalibration(pairsOf(40, (p) => p - 60, (i) => 5 + (i % 15)), NOW);
    assert.ok(extreme.bias >= -15 && extreme.slope >= 0.7 && extreme.slope <= 1.3);
    for (const raw of [0, 3, 100]) {
      const { score } = applyCalibration(raw, extreme);
      assert.ok(score >= 0 && score <= 100, `${raw} -> ${score}`);
    }
  });

  it("pairs stored predictions with the posts their insights became, and skips what cannot be judged yet", () => {
    const post = (externalId: string, ageDays: number, performanceScore = 50) => ({ externalId, publishedAt: daysAgo(ageDays), performanceScore }) as Post;
    const pub = (externalId: string | null, predictedScore: number | null) => ({ externalId, predictedScore }) as Publication;
    const pairs = calibrationPairs(
      [pub("a", 70), pub("young", 70), pub("none", null), pub("orphan", 60), pub("a", 70), pub(null, 55)],
      [post("a", 10, 44), post("young", 1), post("none", 10)],
      NOW,
    );
    assert.deepEqual(pairs.map((p) => [p.predicted, p.actual]), [[70, 44]], "one pair: not too young, has a prediction and a post, no duplicates");
  });

  it("applies to the score but keeps the heuristic's own number, and says so", () => {
    const base = { idea: "Why do your gums bleed while brushing? Dentist explains 3 causes", platform: "instagram" as const, format: "reel" as const, industry: "healthcare-dental" as const, postingHour: 19, trends: ds.trends, accountSignals: signals };
    const plain = computePerformanceScore(base);
    assert.equal(plain.rawScore, plain.score);
    assert.equal(plain.calibration, undefined);
    const calibrated = computePerformanceScore({ ...base, calibration: fitCalibration(pairsOf(24, (p) => p - 15), NOW) });
    assert.equal(calibrated.rawScore, plain.score, "the factors and the stored prediction are untouched");
    assert.ok(calibrated.score < plain.score);
    assert.equal(calibrated.calibration?.delta, calibrated.score - calibrated.rawScore);
    assert.equal(calibrated.calibration?.samples, 24);
    assert.equal(Math.round(calibrated.factors.reduce((s, f) => s + f.contribution, 0)), calibrated.rawScore);
    const idle = computePerformanceScore({ ...base, calibration: fitCalibration(pairsOf(3, (p) => p - 30), NOW) });
    assert.equal(idle.score, plain.score, "below the minimum sample it is exactly the editorial score");
    assert.equal(idle.calibration, undefined);
  });
});
