/**
 * Exercises every AI service end-to-end in offline (mock) mode with a small sample.
 * Run with the `react-server` condition so `server-only` resolves to a no-op:
 *   npx tsx --conditions=react-server --test tests/ai-services.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDemoDataset } from "../src/lib/demo/seed";
import { accountSignals } from "../src/lib/analytics/aggregate";
import type { WorkspaceContext } from "../src/lib/ai/context";
import { summarizeContext, systemPersona } from "../src/lib/ai/context";
import { analyzeContent, analyzePost } from "../src/lib/ai/services/analyze-content";
import { discoverTrends } from "../src/lib/ai/services/discover-trends";
import { generateContentIdeas } from "../src/lib/ai/services/generate-content";
import { predictPerformance } from "../src/lib/ai/services/predict-performance";
import { analyzeCompetitors } from "../src/lib/ai/services/analyze-competitors";
import { generateContentStrategy } from "../src/lib/ai/services/generate-strategy";
import { optimizeContent } from "../src/lib/ai/services/optimize-content";
import { strategistChat } from "../src/lib/ai/services/strategist-chat";
import { contentAnalysisSchema, generatedContentSchema, strategyPlanSchema } from "../src/lib/ai/schemas";

const ds = getDemoDataset();
const ctx: WorkspaceContext = { ...ds, signals: accountSignals(ds.posts) };
const MOCK = { provider: "mock" as const };

describe("AI services (offline mock mode, small sample)", () => {
  it("builds a compact context summary", () => {
    const s = summarizeContext(ctx);
    assert.ok(s.includes("SmileCare"));
    assert.ok(s.length < 4000, `summary stays token-efficient (${s.length} chars)`);
  });

  it("analyzeContent returns schema-valid insights with a data-derived headline", async () => {
    const r = await analyzeContent(ctx, MOCK);
    assert.equal(r.meta.mock, true);
    contentAnalysisSchema.parse(r.data);
    assert.ok(r.data.insights.some((i) => /performs \d+% better than promotional/i.test(i.title)), "example-style insight present");
    assert.ok(r.data.actions.length >= 3);
  });

  it("analyzePost explains a single post", async () => {
    const r = await analyzePost(ctx, ds.posts[0], MOCK);
    assert.ok(r.data.verdict.length > 20);
    assert.equal(r.data.whyItWorked.length, 3);
  });

  it("discoverTrends recommends ideas for selected trends", async () => {
    const ids = ds.trends.slice(0, 2).map((t) => t.id);
    const r = await discoverTrends(ctx, ids, MOCK);
    assert.equal(r.data.recommendations.length, 2);
    assert.ok(r.data.recommendations.every((rec) => rec.ideas.length === 3));
  });

  it("generateContentIdeas produces a full content pack", async () => {
    const r = await generateContentIdeas(
      ctx,
      { industry: "healthcare-dental", platform: "instagram", contentType: "reel", audience: "Parents in Varanasi", tone: "friendly", topic: "why gums bleed while brushing" },
      MOCK,
    );
    generatedContentSchema.parse(r.data);
    assert.ok(r.data.scenes.length >= 4);
    assert.ok(r.data.hashtags.length >= 6);
    assert.ok(r.data.predictedScore > 0);
  });

  it("predictPerformance combines heuristic score with narrative", async () => {
    const r = await predictPerformance(ctx, { idea: "Dentist reacts to viral DIY whitening hack", platform: "instagram", format: "reel", postingHour: 19 }, MOCK);
    assert.ok(r.data.score.score >= 50, `strong idea scores well (${r.data.score.score})`);
    assert.ok(r.data.narrative.improvedHook.length > 5);
  });

  it("analyzeCompetitors produces a gap analysis", async () => {
    const r = await analyzeCompetitors(ctx, MOCK);
    assert.ok(r.data.gaps.length >= 3);
    assert.ok(r.data.summary.includes("#"));
  });

  it("generateContentStrategy plans within the requested window", async () => {
    const r = await generateContentStrategy(ctx, { startDate: "2026-09-04", days: 30, postsPerWeek: 5 }, MOCK);
    strategyPlanSchema.parse(r.data);
    assert.ok(r.data.items.length >= 18 && r.data.items.length <= 24, `~21 items for 5/wk over 30 days (got ${r.data.items.length})`);
    for (const i of r.data.items) assert.ok(i.date >= "2026-09-04" && i.date <= "2026-10-03", i.date);
    assert.equal(r.data.pillars.reduce((s, p) => s + p.share, 0), 100);
  });

  it("optimizeContent improves the score", async () => {
    const r = await optimizeContent(ctx, { content: "Our clinic timings have changed.\nWe now open at 9am.", platform: "instagram", goal: "engagement" }, MOCK);
    assert.ok(r.data.scoreAfter > r.data.scoreBefore);
    assert.ok(r.data.hookOptions.length >= 2);
  });

  it("strategistChat answers the six core questions", async () => {
    const questions = ["What should I post this week?", "Why are my reels not performing?", "Give me content ideas", "What trends should I use?", "How can I improve engagement?", "What are competitors doing?"];
    for (const q of questions) {
      const r = await strategistChat(ctx, { messages: [{ role: "user", content: q }] }, MOCK);
      assert.ok(r.data.length > 80, `answer for "${q}" is substantive`);
      assert.ok(r.data.includes("**"), "markdown formatting present");
    }
  });
});

describe("systemPersona", () => {
  it("takes industry and location from the workspace instead of hard-coding them", () => {
    const text = systemPersona({ industry: "real-estate", location: "Lisbon, Portugal" });
    assert.match(text, /Real Estate/);
    assert.match(text, /Lisbon, Portugal/);
    assert.doesNotMatch(text, /India|clinic/i);
  });

  it("omits the location when the workspace has none", () => {
    assert.doesNotMatch(systemPersona({ industry: "fitness", location: " " }), /based in/);
  });
});
