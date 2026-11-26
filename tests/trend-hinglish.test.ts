/**
 * Trend names, angles and post ideas read as Hinglish for businesses whose customers speak Hindi,
 * and stay exactly as before for everyone else. Offline (mock) model.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDemoDataset } from "../src/lib/demo/seed";
import { accountSignals } from "../src/lib/analytics/aggregate";
import type { WorkspaceContext } from "../src/lib/ai/context";
import { matchTrends, type TrendCandidate } from "../src/lib/ai/services/match-trends";
import { trendTextInstruction, wantsHinglish } from "../src/lib/workspace/language";

process.env.SITARE_FORCE_STATIC = "true";
for (const k of ["AI_PROVIDER", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) delete process.env[k];

const ds = getDemoDataset();
const base: WorkspaceContext = { ...ds, signals: accountSignals(ds.posts) };
const withLanguage = (language: string, customerLanguages: ("en" | "hi")[]): WorkspaceContext => ({
  ...base,
  workspace: { ...base.workspace, brand: { ...base.workspace.brand, language }, details: { ...base.workspace.details, customerLanguages } },
});

const candidate: TrendCandidate = { id: "c1", title: "World dental health awareness", kind: "topic", detail: "5000+ searches", headlines: [] };

describe("wantsHinglish", () => {
  it("is true for Hinglish, or English posts with Hindi-speaking customers", () => {
    assert.equal(wantsHinglish("Hinglish"), true);
    assert.equal(wantsHinglish(" hinglish "), true);
    assert.equal(wantsHinglish("English", ["hi"]), true);
    assert.equal(wantsHinglish("English", ["en", "hi"]), true);
  });

  it("leaves English-only and Hindi (Devanagari) businesses unchanged", () => {
    assert.equal(wantsHinglish("English"), false);
    assert.equal(wantsHinglish("English", ["en"]), false);
    assert.equal(wantsHinglish("Hindi", ["hi"]), false);
    assert.equal(wantsHinglish("Tamil", ["hi"]), false);
  });

  it("adds the prompt line only when wanted", () => {
    assert.equal(trendTextInstruction("English", ["en"]), "");
    assert.match(trendTextInstruction("Hinglish"), /Hinglish/);
    assert.match(trendTextInstruction("Hinglish"), /Never use Devanagari/);
  });
});

describe("matchTrends text language", () => {
  const run = async (ctx: WorkspaceContext) => (await matchTrends(ctx, [candidate])).data.matches[0];

  it("writes Hinglish in Roman script for a Hindi-speaking audience", async () => {
    const m = await run(withLanguage("English", ["hi"]));
    assert.ok(m.contentIdeas.length === 3);
    assert.ok(m.contentIdeas.some((i) => /aapko|aasaan|taiyaar/.test(i)), "ideas are Hinglish");
    assert.match(m.angle, /abhi|sahi mauka|aane wala/);
    for (const text of [m.name, m.angle, ...m.contentIdeas]) assert.ok(!/[ऀ-ॿ]/.test(text), "Roman script only");
  });

  it("keeps English wording for an English-only business", async () => {
    const m = await run(withLanguage("English", ["en"]));
    assert.ok(m.contentIdeas.every((i) => !/aapko|aasaan|taiyaar/.test(i)));
    assert.match(m.contentIdeas[0], /wants you to know/);
  });
});
