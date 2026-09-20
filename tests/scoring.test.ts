import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDemoDataset } from "../src/lib/demo/seed";
import { accountSignals } from "../src/lib/analytics/aggregate";
import { computePerformanceScore, inferCategory, matchTrends, scoreHook } from "../src/lib/scoring/performance-score";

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
