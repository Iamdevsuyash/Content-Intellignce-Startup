import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEMO_TODAY, generateCompetitors, generatePosts, generateTrends, getDemoDataset } from "../src/lib/demo/seed";

describe("demo dataset", () => {
  const ds = getDemoDataset();

  it("has the required volumes", () => {
    assert.equal(ds.posts.length, 50);
    assert.equal(ds.trends.length, 12);
    assert.equal(ds.competitors.length, 5);
    assert.ok(ds.metrics.length >= 180, `expected ~6 months of daily metrics, got ${ds.metrics.length}`);
    assert.ok(ds.calendar.length >= 15);
  });

  it("is deterministic across generations", () => {
    const a = generatePosts();
    const b = generatePosts();
    assert.deepEqual(a, b);
    assert.deepEqual(generateTrends(), generateTrends());
    assert.deepEqual(generateCompetitors(), generateCompetitors());
  });

  it("ends on the demo date with calibrated followers", () => {
    const last = ds.metrics[ds.metrics.length - 1];
    assert.equal(last.date, DEMO_TODAY);
    assert.equal(last.followers, ds.workspace.followers);
  });

  it("keeps metrics internally consistent (small sample)", () => {
    for (const p of ds.posts.slice(0, 10)) {
      assert.ok(p.reach > 0 && p.impressions >= p.reach, `impressions >= reach for ${p.id}`);
      assert.ok(p.likes + p.comments + p.shares + p.saves <= p.reach, `engagements <= reach for ${p.id}`);
      assert.ok(p.performanceScore >= 0 && p.performanceScore <= 100);
      assert.ok(p.engagementRate > 0 && p.engagementRate < 20);
    }
  });

  it("labels trends with valid vocabulary and scores in range", () => {
    const labels = new Set(["Rising", "Growing", "Exploding", "Early Opportunity"]);
    for (const t of ds.trends) {
      assert.ok(labels.has(t.label), t.label);
      for (const v of [t.trendScore, t.competition, t.industryRelevance, t.opportunityScore]) assert.ok(v >= 0 && v <= 100);
      assert.equal(t.history.length, 12);
      assert.ok(t.contentIdeas.length >= 3);
    }
    // Every label should be represented at least once in the demo for a rich UI
    for (const l of labels) assert.ok(ds.trends.some((t) => t.label === l), `missing label ${l}`);
  });

  it("gives every competitor a 26-week history and recent posts", () => {
    for (const c of ds.competitors) {
      assert.equal(c.followerHistory.length, 26);
      assert.equal(c.followerHistory[25], c.followers);
      assert.equal(c.recentPosts.length, 8);
      const mix = Object.values(c.formatMix).reduce((s, v) => s + v, 0);
      assert.ok(mix >= 95 && mix <= 105, `format mix sums to ~100 for ${c.name} (${mix})`);
    }
  });
});
