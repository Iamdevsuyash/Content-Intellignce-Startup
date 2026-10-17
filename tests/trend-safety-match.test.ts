import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { runAITask } from "../src/lib/ai/client";
import { generationInputSchema } from "../src/lib/pipeline/input";
import { deterministicChecks } from "../src/lib/pipeline/stages/quality-check";
import { healthcareTrendIssues, isHealthcareIndustry, trendCopyBrief } from "../src/lib/pipeline/trend";
import { clearTrendCache } from "../src/lib/trend-intel/http";
import { getLearningStore } from "../src/lib/trend-intel/learning-store";
import { parseLocation, withTargets } from "../src/lib/trend-intel/location";
import { computeFit, diversify, excludeRecent, languageGuidance, matchResponseSchemaV2, matchTrendsToBusinessV2, mockMatchV2, subScoresSchema } from "../src/lib/trend-intel/match";
import { clusterKeyOf } from "../src/lib/trend-intel/observe";
import { ideaFor, memeLayoutFor, MEME_LAYOUTS, playbookIdeas } from "../src/lib/trend-intel/playbook";
import { rankSignals, selectCandidates } from "../src/lib/trend-intel/rank";
import { applySafety, buildSafetyMessages, classifyTrends, decideSafety, labelFromReason, labelsOf, mockSafety, needsModelCheck, SAFETY_BATCH, SAFETY_MIN_CONFIDENCE, type SafetyItem } from "../src/lib/trend-intel/safety";
import { recentKeysFor, recordTrendGeneration, logTrendFeedback } from "../src/lib/trend-intel/feedback";
import { scanTrends, matchToGenerationInput } from "../src/lib/trend-intel/service";
import { resetTrendStore } from "../src/lib/trend-intel/store";
import type { RankedTrend, TrendMatch, TrendScanContent, TrendSignal } from "../src/lib/trend-intel/types";
import { DEFAULT_BRAND, type Workspace } from "../src/lib/types";
import { FIXTURE_KEYWORDS, FIXTURE_NOW, FIXTURE_SIGNALS } from "./fixtures/rank-fixture";

const workspace: Workspace = {
  id: "ws_m",
  name: "Kothrud Dental",
  industry: "healthcare-dental",
  location: "Pune, Maharashtra",
  description: "Family dental clinic",
  handle: "@x",
  followers: 0,
  platforms: ["instagram"],
  timezone: "Asia/Kolkata",
  plan: "growth",
  brand: { ...DEFAULT_BRAND, services: ["braces", "teeth whitening"], tone: "friendly" },
};
const location = withTargets({ ...parseLocation("Pune, Maharashtra"), languages: ["mr", "hi", "en"], latitude: 18.5, longitude: 73.8 });

let n = 0;
function trend(title: string, over: Partial<RankedTrend> = {}): RankedTrend {
  return { id: `t${++n}`, title, kind: "topic", score: 60, momentum: 60, locality: { level: "country", name: "India" }, sources: ["google-trends"], hashtags: [], safety: { safe: true }, relevance: 50, signals: [], ...over };
}

/* ---------------------------------- safety ---------------------------------- */

describe("safety verdicts", () => {
  const item = (label: string, confidence = 0.9): SafetyItem => ({ key: "T1", label, confidence });
  it("the regex pre-block always wins", () => {
    const v = decideSafety({ safe: false, reason: "politics" }, item("safe", 1));
    assert.deepEqual([v.safe, v.label], [false, "politics"]);
  });
  it("a missing, unknown or unsure model answer fails closed", () => {
    assert.equal(decideSafety({ safe: true }, undefined).safe, false);
    assert.equal(decideSafety({ safe: true }, item("fine")).safe, false);
    assert.equal(decideSafety({ safe: true }, item("safe", SAFETY_MIN_CONFIDENCE - 0.01)).safe, false);
    assert.equal(decideSafety({ safe: true }, item("celebration", 0)).safe, false);
  });
  it("every bad label blocks, even with high confidence", () => {
    for (const label of ["tragedy", "crime", "politics", "communal", "adult", "gambling", "health_misinfo"]) {
      const v = decideSafety({ safe: true }, item(label, 1));
      assert.deepEqual([v.safe, v.reason, v.label], [false, `ai: ${label}`, label]);
    }
  });
  it("safe and celebration pass at the confidence threshold", () => {
    assert.equal(decideSafety({ safe: true }, item("safe", SAFETY_MIN_CONFIDENCE)).safe, true);
    assert.equal(decideSafety({ safe: true }, item("celebration", 0.95)).label, "celebration");
  });
  it("maps regex reasons to labels", () => {
    const map: Record<string, string> = { "death or tragedy": "tragedy", "accident or disaster": "tragedy", "violence or war": "tragedy", "crime or legal case": "crime", politics: "politics", "religion, caste or communal": "communal", "adult, gambling or substances": "adult" };
    for (const [reason, label] of Object.entries(map)) assert.equal(labelFromReason(reason), label, reason);
    assert.equal(labelFromReason(undefined), "safe");
  });
  it("weather and calendar items skip the model", () => {
    assert.equal(needsModelCheck(trend("a", { kind: "condition" })), false);
    assert.equal(needsModelCheck(trend("a", { kind: "event" })), false);
    assert.equal(needsModelCheck(trend("a")), true);
  });
  it("the offline model answer is never confident enough to pass", () => {
    for (const it of mockSafety([{ key: "T1" }]).items) assert.equal(decideSafety({ safe: true }, it).safe, false);
  });
  it("the prompt carries every title, including Hindi and Hinglish, and says to be strict", () => {
    const msgs = buildSafetyMessages([{ key: "T1", trend: trend("दिवाली की सफाई") }, { key: "T2", trend: trend("kal ka match ka result") }]);
    const text = msgs.map((m) => m.content).join("\n");
    assert.match(text, /दिवाली की सफाई/);
    assert.match(text, /Hinglish/);
    assert.match(text, /health_misinfo/);
    assert.match(text, /Be strict/);
  });
});

describe("classifyTrends", () => {
  type Runner = NonNullable<Parameters<typeof classifyTrends>[1]>["runner"];
  const answer = (label: (title: string) => [string, number]): Runner =>
    (async (args: { messages: { content: string }[]; mock: () => unknown }) => {
      const lines = args.messages[1].content.split("\n").filter((l) => /^T\d+: "/.test(l));
      const items = lines.map((l) => {
        const [, key, title] = l.match(/^(T\d+): "(.*?)"/)!;
        const [lab, confidence] = label(title);
        return { key, label: lab, confidence };
      });
      return { data: { items }, meta: { provider: "test", model: "m", mock: false, latencyMs: 1 } };
    }) as unknown as Runner;

  it("labels each trend and keeps regex-unsafe ones out of the model call", async () => {
    const seen: string[] = [];
    const runner = answer((t) => (seen.push(t), t.includes("sale") ? ["safe", 0.95] : ["crime", 0.9]));
    const ts = [trend("diwali sale"), trend("cheating racket busted"), trend("blocked", { safety: { safe: false, reason: "politics" } })];
    const r = await classifyTrends(ts, { runner });
    assert.equal(r.mode, "model");
    assert.deepEqual(seen, ["diwali sale", "cheating racket busted"]);
    assert.equal(r.verdicts.get(ts[0].id)?.safe, true);
    assert.deepEqual([r.verdicts.get(ts[1].id)?.safe, r.verdicts.get(ts[1].id)?.label], [false, "crime"]);
    assert.deepEqual([r.verdicts.get(ts[2].id)?.safe, r.verdicts.get(ts[2].id)?.label], [false, "politics"]);
  });
  it("batches 40 at a time and maps keys back per batch", async () => {
    const calls: number[] = [];
    const runner = (async (args: { messages: { content: string }[] }) => {
      const lines = args.messages[1].content.split("\n").filter((l) => /^T\d+: "/.test(l));
      calls.push(lines.length);
      return { data: { items: lines.map((l) => ({ key: l.match(/^(T\d+):/)![1], label: "safe", confidence: 0.9 })) }, meta: { mock: false } };
    }) as unknown as Runner;
    const ts = Array.from({ length: 85 }, (_, i) => trend(`topic ${i}`));
    const r = await classifyTrends(ts, { runner });
    assert.deepEqual(calls, [SAFETY_BATCH, SAFETY_BATCH, 5]);
    assert.ok(ts.every((t) => r.verdicts.get(t.id)?.safe === true));
  });
  it("fails closed when the model throws", async () => {
    const runner = (async () => {
      throw new Error("provider down");
    }) as unknown as Runner;
    const warn = console.warn;
    console.warn = () => {};
    const ts = [trend("a"), trend("b"), trend("w", { kind: "condition" })];
    const r = await classifyTrends(ts, { runner });
    console.warn = warn;
    assert.equal(r.failedBatches, 1);
    assert.deepEqual([r.verdicts.get(ts[0].id)?.safe, r.verdicts.get(ts[0].id)?.reason], [false, "safety check unavailable"]);
    assert.equal(r.verdicts.get(ts[2].id)?.safe, true, "weather needs no model");
  });
  it("fails closed when the model is too slow", async () => {
    const runner = (() => new Promise(() => {})) as unknown as Runner;
    const warn = console.warn;
    console.warn = () => {};
    const r = await classifyTrends([trend("a")], { runner, timeoutMs: 20 });
    console.warn = warn;
    assert.equal(r.failedBatches, 1);
    assert.equal([...r.verdicts.values()][0].safe, false);
  });
  it("a model that skips a trend leaves it unsafe", async () => {
    const runner = (async () => ({ data: { items: [{ key: "T1", label: "safe", confidence: 0.9 }] }, meta: { mock: false } })) as unknown as Runner;
    const ts = [trend("a"), trend("b")];
    const r = await classifyTrends(ts, { runner });
    assert.equal(r.verdicts.get(ts[0].id)?.safe, true);
    assert.equal(r.verdicts.get(ts[1].id)?.safe, false);
  });
  it("the real task falls back to the unconfident mock, which blocks everything", async () => {
    const runner = (async (args: Parameters<typeof runAITask>[0]) => ({ data: await args.mock(), meta: { mock: true, fallbackReason: "no key" } })) as unknown as Runner;
    const ts = [trend("a"), trend("b")];
    const r = await classifyTrends(ts, { runner });
    assert.equal(r.failedBatches, 2 > 0 ? 1 : 0);
    assert.ok(ts.every((t) => r.verdicts.get(t.id)?.safe === false));
  });
  it("with no model configured the regex verdicts stand", async () => {
    const prev = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
    try {
      const ts = [trend("fine topic"), trend("bad", { safety: { safe: false, reason: "crime or legal case" } })];
      const r = await classifyTrends(ts);
      assert.equal(r.mode, "regex-only");
      assert.deepEqual([r.verdicts.get(ts[0].id)?.safe, r.verdicts.get(ts[1].id)?.safe], [true, false]);
    } finally {
      if (prev === undefined) delete process.env.AI_PROVIDER;
      else process.env.AI_PROVIDER = prev;
    }
  });
  it("applySafety only ever makes things less safe and labelsOf lists them", async () => {
    const ts = [trend("a"), trend("b", { safety: { safe: false, reason: "crime or legal case" } })];
    const verdicts = new Map([[ts[0].id, { safe: false, reason: "ai: politics", label: "politics" }], [ts[1].id, { safe: true, label: "safe" }]]);
    const out = applySafety(ts, verdicts);
    assert.deepEqual(out.map((t) => t.safety.safe), [false, false]);
    assert.equal(out[1].safety.reason, "crime or legal case", "an unsafe trend cannot be rescued by the model");
    assert.deepEqual(labelsOf(verdicts), { [ts[0].id]: "politics", [ts[1].id]: "safe" });
  });
});

/* ---------------------------------- matching v2 ---------------------------------- */

describe("fit from sub-scores", () => {
  it("is computed in code from the weights", () => {
    assert.equal(computeFit({ relevance: 5, localConnection: 5, timeliness: 5, brandSafety: 5, effort: 1 }), 100);
    assert.equal(computeFit({ relevance: 4, localConnection: 5, timeliness: 3, brandSafety: 5, effort: 1 }), 85);
    assert.equal(computeFit({ relevance: 1, localConnection: 1, timeliness: 1, brandSafety: 1, effort: 5 }), 16);
    assert.equal(computeFit({ relevance: 5, localConnection: 5, timeliness: 5, brandSafety: 5, effort: 5 }), 80);
  });
  it("clamps out-of-range inputs", () => {
    assert.equal(computeFit({ relevance: 99, localConnection: 99, timeliness: 99, brandSafety: 99, effort: -4 }), 100);
    assert.equal(computeFit({ relevance: 0, localConnection: 0, timeliness: 0, brandSafety: 0, effort: 1 }), 20);
  });
  it("relevance matters most, effort costs", () => {
    const base = { relevance: 3, localConnection: 3, timeliness: 3, brandSafety: 3, effort: 1 };
    assert.ok(computeFit({ ...base, relevance: 5 }) - computeFit(base) > computeFit({ ...base, timeliness: 5 }) - computeFit(base));
    assert.ok(computeFit({ ...base, effort: 4 }) < computeFit(base));
  });
  it("the schema coerces numbers and defaults garbage to 3", () => {
    const s = subScoresSchema.parse({ relevance: "4", localConnection: 9, timeliness: "high", brandSafety: 5, effort: 2 });
    assert.deepEqual([s.relevance, s.localConnection, s.timeliness, s.brandSafety, s.effort, s.reason], [4, 3, 3, 5, 2, ""]);
  });
});

describe("diversity and exclusion", () => {
  const match = (id: string, fit: number): TrendMatch => ({ trendId: id, title: id, fitScore: fit, angle: "angle", hook: "hook", localConnection: "lc", format: "image", visualIdea: "visual", hashtags: [], risk: "low", sources: ["google-news"] });
  const pool = (spec: [string, number, RankedTrend["kind"], "city" | "country"][]) => {
    const trends = new Map<string, RankedTrend>();
    const matches = spec.map(([id, fit, kind, level]) => {
      trends.set(id, trend(id, { id, kind, locality: { level, name: "x" } }));
      return match(id, fit);
    });
    return { matches, trendOf: (m: TrendMatch) => trends.get(m.trendId) };
  };

  it("allows at most two per kind and six in total", () => {
    const p = pool([
      ["a", 95, "news", "country"], ["b", 94, "news", "country"], ["c", 93, "news", "country"], ["d", 92, "search", "country"], ["e", 91, "search", "country"], ["f", 90, "search", "country"],
      ["g", 89, "video", "country"], ["h", 88, "video", "country"], ["i", 87, "event", "country"], ["j", 86, "event", "country"],
    ]);
    const out = diversify(p.matches, p.trendOf);
    assert.equal(out.length, 6);
    for (const kind of ["news", "search", "video", "event"]) assert.ok(out.filter((m) => p.trendOf(m)!.kind === kind).length <= 2, kind);
    assert.deepEqual(out.map((m) => m.trendId), ["a", "b", "d", "e", "g", "h"]);
  });
  it("includes a city-level trend when one exists", () => {
    const p = pool([
      ["a", 95, "news", "country"], ["b", 94, "news", "country"], ["c", 93, "search", "country"], ["d", 92, "search", "country"], ["e", 91, "video", "country"], ["f", 90, "video", "country"],
      ["local", 60, "hashtag", "city"],
    ]);
    const out = diversify(p.matches, p.trendOf);
    assert.equal(out.length, 6);
    assert.ok(out.some((m) => m.trendId === "local"));
    assert.deepEqual(out.map((m) => m.fitScore), [...out.map((m) => m.fitScore)].sort((a, b) => b - a));
  });
  it("does not force a city trend that does not exist, or one already present", () => {
    const p = pool([["a", 90, "news", "country"], ["b", 80, "search", "country"]]);
    assert.equal(diversify(p.matches, p.trendOf).length, 2);
    const q = pool([["a", 90, "news", "city"], ["b", 80, "search", "country"], ["c", 70, "search", "country"], ["d", 60, "search", "country"]]);
    assert.deepEqual(diversify(q.matches, q.trendOf).map((m) => m.trendId), ["a", "b", "c"]);
  });
  it("drops candidates the workspace dismissed or posted recently", () => {
    const ts = [trend("Diwali sale"), trend("Dental camp"), trend("Other")];
    const kept = excludeRecent(ts, new Set([clusterKeyOf("diwali  SALE!"), clusterKeyOf("Dental camp")]), clusterKeyOf);
    assert.deepEqual(kept.map((t) => t.title), ["Other"]);
    assert.equal(excludeRecent(ts, new Set(), clusterKeyOf).length, 3);
  });
  it("describes the customers' languages", () => {
    assert.match(languageGuidance({ city: "Pune", languages: ["mr", "hi", "en"] }), /Marathi, Hindi, English/);
    assert.match(languageGuidance({ city: "Pune", languages: ["mr", "hi", "en"] }), /Hinglish/);
    assert.match(languageGuidance({ city: "Kochi" }), /Hindi, English/);
  });
});

describe("matchTrendsToBusinessV2", () => {
  let prev: string | undefined;
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    prev = process.env.AI_PROVIDER;
    process.env.AI_PROVIDER = "mock";
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    if (prev === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = prev;
  });
  const ranked = rankSignals(FIXTURE_SIGNALS, { keywords: FIXTURE_KEYWORDS, industry: "healthcare-dental", now: FIXTURE_NOW });
  const candidates = selectCandidates(ranked, 30);

  it("the offline path returns scored, diverse, sorted matches whose fit comes from the sub-scores", async () => {
    const res = await matchTrendsToBusinessV2(workspace, location, candidates);
    assert.ok(res.data.matches.length > 0 && res.data.matches.length <= 6);
    for (const m of res.data.matches) {
      assert.ok(m.scores);
      assert.equal(m.fitScore, computeFit(m.scores!));
    }
    assert.deepEqual(res.data.matches.map((m) => m.fitScore), [...res.data.matches.map((m) => m.fitScore)].sort((a, b) => b - a));
    const kinds = res.data.matches.map((m) => candidates.find((c) => c.id === m.trendId)!.kind);
    for (const k of new Set(kinds)) assert.ok(kinds.filter((x) => x === k).length <= 2);
  });
  it("never offers what the workspace dismissed or posted", async () => {
    const first = await matchTrendsToBusinessV2(workspace, location, candidates);
    const dismissed = first.data.matches[0];
    const again = await matchTrendsToBusinessV2(workspace, location, candidates, { recentKeys: new Set([clusterKeyOf(dismissed.title)]), keyOf: clusterKeyOf });
    assert.ok(again.data.matches.every((m) => m.trendId !== dismissed.trendId));
  });
  it("a model's sub-scores are turned into the fit by code, unknown keys are ignored, and solemn stays solemn", async () => {
    const solemn = trend("Pitru Paksha", { kind: "event", sensitivity: "solemn", locality: { level: "country", name: "India" }, sources: ["calendar"], relevance: 40 });
    const plain = trend("Free dental camp", { relevance: 80, locality: { level: "city", name: "Pune" }, sources: ["google-news"], kind: "news" });
    globalThis.fetch = (async (_url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
      assert.match(body.messages[1].content, /SOLEMN OCCASION/);
      assert.match(body.messages[1].content, /Marathi/);
      const reply = {
        summary: "Two ideas.",
        matches: [
          { key: "T1", scores: { relevance: 5, localConnection: 5, timeliness: 5, brandSafety: 5, effort: 1, reason: "perfect" }, angle: "A respectful remembrance", hook: "In remembrance", localConnection: "Observed across the city", format: "image", visualIdea: "a single lit diya", hashtags: ["pitrupaksha"], risk: "low" },
          { key: "T9", scores: { relevance: 5, localConnection: 5, timeliness: 5, brandSafety: 5, effort: 1 }, angle: "Invented trend", hook: "Hook", localConnection: "None", format: "image", visualIdea: "something", hashtags: [], risk: "low" },
          { key: "T2", scores: { relevance: "4", localConnection: 5, timeliness: 3, brandSafety: 5, effort: 1, reason: "local camp" }, angle: "Invite families to the camp", hook: "Free dental camp this Sunday", localConnection: "It is in Kothrud", format: "image", visualIdea: "a bright clinic reception", hashtags: ["dentalcamp"], risk: "low", fitScore: 100 },
        ],
      };
      return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }] });
    }) as typeof fetch;
    const res = await matchTrendsToBusinessV2(workspace, location, [solemn, plain], { overrides: { provider: "openai", apiKey: "k", model: "m" } });
    assert.equal(res.meta.mock, false);
    assert.equal(res.data.matches.length, 2, "the invented key was dropped");
    const [a, b] = res.data.matches;
    assert.equal(a.fitScore, 100);
    assert.equal(a.tone, "solemn");
    assert.equal(a.risk, "medium", "solemn occasions are never low risk");
    assert.equal(b.fitScore, 85, "a model-supplied fitScore is ignored");
    assert.equal(b.scoreReason, "local camp");
  });
  it("the v2 schema accepts what the model may send", () => {
    const ok = matchResponseSchemaV2.safeParse({ summary: "x", matches: [{ key: "T1", scores: {}, angle: "an angle", hook: "hook", localConnection: "local", format: "REEL", visualIdea: "a visual", hashtags: ["#a1", "b2"], risk: "HIGH" }] });
    assert.ok(ok.success);
    assert.equal(ok.data!.matches[0].format, "reel");
    assert.equal(ok.data!.matches[0].risk, "high");
  });
  it("mockMatchV2 keeps the playbook fallback working with no model", () => {
    const keyed = candidates.map((t, i) => ({ key: `T${i + 1}`, trend: t }));
    const res = mockMatchV2(workspace, location, keyed);
    assert.ok(res.matches.length >= 2);
    assert.ok(res.matches.every((m) => m.scores.relevance >= 1 && m.scores.relevance <= 5));
  });
  it("a solemn trend becomes a solemn generation input", () => {
    const m: TrendMatch = { trendId: "t", title: "Pitru Paksha", fitScore: 70, angle: "A respectful remembrance", hook: "In remembrance", localConnection: "lc", format: "image", visualIdea: "a single lit diya", hashtags: [], risk: "medium", sources: ["calendar"], tone: "solemn" };
    const input = matchToGenerationInput(m);
    assert.equal(input.trend?.tone, "solemn");
    assert.ok(generationInputSchema.safeParse(input).success);
    assert.match(trendCopyBrief(input.trend!), /SOLEMN OCCASION/);
    assert.doesNotMatch(trendCopyBrief({ ...input.trend!, tone: undefined }), /SOLEMN/);
  });
});

/* ---------------------------------- playbook ---------------------------------- */

describe("festival and meme templates", () => {
  const event = (title: string, over: Partial<TrendSignal> = {}): RankedTrend => {
    const [r] = rankSignals([{ id: `calendar:${title}`, source: "calendar", kind: "event", title, summary: `${title} starts in 5 days.`, hashtags: [], locality: { level: "city", name: "Pune" }, metrics: { intensity: 80, rank: 1 }, fetchedAt: "", ...over }], { keywords: [], industry: "restaurant", now: FIXTURE_NOW });
    return r;
  };
  it("a festival becomes a greeting post with an industry-specific hook inside the headline limit", () => {
    for (const ws of [workspace, { ...workspace, industry: "restaurant" as const }, { ...workspace, industry: "beauty" as const }, { ...workspace, industry: "finance" as const }]) {
      const idea = ideaFor(event("Diwali"), ws, "Pune", []);
      assert.equal(idea?.opportunity, "festival");
      assert.ok(idea!.hook.length <= 40, idea!.hook);
      assert.match(idea!.hook + idea!.angle, /Diwali/);
      assert.equal(idea?.format, "image");
    }
    assert.match(ideaFor(event("Diwali"), workspace, "Pune", [])!.hook, /Sweet Diwali/);
  });
  it("a solemn occasion gets a respectful message with no promotion", () => {
    const idea = ideaFor(event("Pitru Paksha", { sensitivity: "solemn" }), workspace, "Pune", [])!;
    assert.match(idea.hook, /remembrance/i);
    assert.match(idea.angle, /No offers/);
    assert.match(idea.formatNotes ?? "", /no offer/i);
    assert.ok(idea.fit < ideaFor(event("Diwali"), workspace, "Pune", [])!.fit);
  });
  it("festivals appear in the playbook shortlist", () => {
    const ideas = playbookIdeas([event("Diwali"), event("Holi")], workspace, "Pune", [], 6);
    assert.equal(ideas.length, 2);
  });
  it("meme layouts describe a structure only and are stable per title", () => {
    assert.ok(MEME_LAYOUTS.length >= 5 && MEME_LAYOUTS.every((l) => l.license === "structure-only" && l.structure.length > 10));
    assert.equal(memeLayoutFor("Nobody vs me").id, memeLayoutFor("Nobody vs me").id);
    assert.ok(new Set(["a", "bb", "ccc", "dddd", "eeeee", "f6", "g7g", "h8h8"].map((t) => memeLayoutFor(t).id)).size > 1);
    const meme = rankSignals([{ id: "memes:x", source: "memes", kind: "meme", title: "Expectation vs reality", hashtags: [], locality: { level: "country", name: "India" }, metrics: { rank: 1 }, fetchedAt: "" }], { keywords: [], industry: "healthcare-dental", now: FIXTURE_NOW })[0];
    const idea = ideaFor(meme, workspace, "Pune", [])!;
    assert.match(idea.formatNotes!, /Original image only/);
    assert.ok(MEME_LAYOUTS.some((l) => idea.formatNotes!.startsWith(l.name)));
  });
});

/* ---------------------------------- healthcare ---------------------------------- */

describe("healthcare check for trend posts", () => {
  it("flags cures, fear, before/after and medicine talk, and passes clean copy", () => {
    assert.deepEqual(healthcareTrendIssues(["Our laser cures gum disease"]), ["no cure claims or guarantees"]);
    assert.deepEqual(healthcareTrendIssues(["Ignore this silent killer"]), ["no fear-mongering"]);
    assert.deepEqual(healthcareTrendIssues(["Before and after: see the change"]), ["no before/after or timeline promises"]);
    assert.deepEqual(healthcareTrendIssues(["Take paracetamol 500 mg"]), ["no medicine names or doses"]);
    assert.deepEqual(healthcareTrendIssues(["Sweet Diwali, healthy smile", "Brush twice a day and rinse after sweets."]), []);
    assert.equal(healthcareTrendIssues(["miracle", "deadly", "lose 5 kg", "dolo"]).length, 4);
  });
  it("only healthcare industries are covered", () => {
    assert.ok(isHealthcareIndustry("healthcare-dental") && isHealthcareIndustry("healthcare-clinic"));
    assert.ok(!isHealthcareIndustry("fitness") && !isHealthcareIndustry("restaurant"));
  });
  it("quality check fails a healthcare trend post with a risky claim and accepts a clean one", () => {
    const qc = (caption: string, industry: Workspace["industry"], withTrend: boolean) =>
      deterministicChecks({
        workspace: { ...workspace, industry },
        input: { topic: "diwali", platform: "instagram", ...(withTrend ? { trend: { title: "Diwali", angle: "a", hook: "h", localConnection: "", format: "image", visualIdea: "v", hashtags: [], sources: ["calendar"] } } : {}) },
        script: { headline: "Sweet Diwali, healthy smile", supportingLine: "Brush after sweets", cta: "Book a check-up", caption, hashtags: ["diwali"] },
        scene: { textZones: [{ role: "cta", text: "Book a check-up" }] },
        composition: { width: 1080, height: 1350, contrast: 8 },
      } as never);
    const claim = "Take 2 tablets of paracetamol 500 mg after eating mithai and book a visit with us today to protect your smile this festive season.";
    assert.ok(qc(claim, "healthcare-dental", true).some((i) => i.check === "healthcare_trend_claim" && i.severity === "error"));
    assert.ok(!qc(claim, "healthcare-dental", false).some((i) => i.check === "healthcare_trend_claim"), "ordinary posts keep the existing rules");
    assert.ok(!qc(claim, "restaurant", true).some((i) => i.check === "healthcare_trend_claim"));
    const clean = "Enjoy the sweets of Diwali and keep your routine: brush twice a day, rinse with water after mithai and book a visit with us if anything feels sensitive.";
    assert.ok(!qc(clean, "healthcare-dental", true).some((i) => i.check === "healthcare_trend_claim"));
  });
});

/* ---------------------------------- the whole scan ---------------------------------- */

describe("a scan with the model safety review and matching v2", () => {
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  const realInfo = console.info;
  beforeEach(() => {
    clearTrendCache();
    resetTrendStore();
    console.warn = () => {};
    console.info = () => {};
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
    console.info = realInfo;
    delete process.env.TREND_SAFETY_LLM;
    delete process.env.TREND_RANK_V2;
  });

  const rss = (titles: string[]) => `<rss>${titles.map((t, i) => `<item><title>${t}</title><ht:approx_traffic>${(i + 1) * 1000}+</ht:approx_traffic></item>`).join("")}</rss>`;

  function stubNetwork(onSafety?: (titles: string[]) => void) {
    globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.host === "geocoding-api.open-meteo.com") return Response.json({ results: [{ name: "Pune", latitude: 18.5, longitude: 73.8, country_code: "IN", country: "India", admin1: "Maharashtra" }] });
      if (url.host === "trends.google.com") return new Response(rss(["dental camp pune", "braces offers", "bank loan scam exposed", "teeth whitening tips", "city cricket league"]));
      if (url.host === "news.google.com") return new Response("<rss></rss>");
      if (url.host === "suggestqueries.google.com") return Response.json(["q", []]);
      if (url.pathname.endsWith("/chat/completions")) {
        const body = JSON.parse(String(init?.body)) as { messages: { content: string }[] };
        const prompt = body.messages[1].content;
        const lines = prompt.split("\n").filter((l) => /^T\d+: "/.test(l));
        if (/brand-safety reviewer/.test(body.messages[0].content)) {
          onSafety?.(lines.map((l) => l.match(/^T\d+: "(.*?)"/)![1]));
          const items = lines.map((l) => {
            const [, key, title] = l.match(/^(T\d+): "(.*?)"/)!;
            return { key, label: /scam/.test(title) ? "crime" : /cricket/.test(title) ? "safe" : "safe", confidence: /cricket/.test(title) ? 0.4 : 0.95 };
          });
          return Response.json({ choices: [{ message: { content: JSON.stringify({ items }) } }] });
        }
        const first = lines.slice(0, 3).map((l, i) => {
          const [, key] = l.match(/^(T\d+): "/)!;
          return { key, scores: { relevance: 5 - i, localConnection: 3, timeliness: 3, brandSafety: 5, effort: 1, reason: "r" }, angle: "An angle for the clinic", hook: `Hook ${i}`, localConnection: "It matters locally", format: "image", visualIdea: "a bright clinic", hashtags: ["dentist"], risk: "low" };
        });
        return Response.json({ choices: [{ message: { content: JSON.stringify({ summary: "ok", matches: first }) } }] });
      }
      return new Response("nope", { status: 404 });
    }) as typeof fetch;
  }

  it("blocks what the model labels unsafe or is unsure about, and never sends regex-blocked titles to it", async () => {
    process.env.TREND_SAFETY_LLM = "true";
    const sent: string[][] = [];
    stubNetwork((t) => sent.push(t));
    const content: TrendScanContent = await scanTrends(workspace, { sources: ["google-trends", "google-news", "google-suggest"] as never, noCache: true, now: FIXTURE_NOW, overrides: { provider: "openai", apiKey: "k", model: "m" } });
    const flat = sent.flat();
    assert.ok(flat.includes("dental camp pune") && flat.includes("city cricket league"));
    const scam = content.trends.find((t) => t.title === "bank loan scam exposed")!;
    assert.equal(scam.safety.safe, false, "the regex already blocks 'scam', so it is not sent to the model");
    assert.ok(!flat.includes("bank loan scam exposed"), "regex-blocked titles are not sent");
    const cricket = content.trends.find((t) => t.title === "city cricket league")!;
    assert.deepEqual([cricket.safety.safe, cricket.safety.reason], [false, "safety check not confident"]);
    assert.ok(content.matches.every((m) => m.title !== "city cricket league" && m.title !== "bank loan scam exposed"));
    assert.ok(content.trends.find((t) => t.title === "dental camp pune")!.safety.safe);
  });

  it("v2 serves scored matches, and what a workspace dismissed or posted is not offered again", async () => {
    process.env.TREND_RANK_V2 = "true";
    stubNetwork();
    const opts = { sources: ["google-trends"] as never, noCache: true, now: FIXTURE_NOW, overrides: { provider: "openai", apiKey: "k", model: "m" } };
    const first = await scanTrends(workspace, opts);
    assert.equal(first.rankVersion, "v2");
    assert.ok(first.matches.length > 0 && first.matches.every((m) => m.scores && m.fitScore === computeFit(m.scores)));
    // Dismiss the best match, generate from the second, then scan again.
    const learning = await getLearningStore();
    const [a, b] = first.matches;
    await logTrendFeedback({ workspaceId: workspace.id, userId: null, scanId: "s1", content: first, items: [{ trendId: a.trendId, event: "dismissed" }], now: FIXTURE_NOW });
    await recordTrendGeneration({ workspaceId: workspace.id, userId: null, scanId: "s1", trend: first.trends.find((t) => t.id === b.trendId), trendId: b.trendId, title: b.title, generationId: "g1", now: FIXTURE_NOW });
    const keys = await recentKeysFor(workspace.id, FIXTURE_NOW + 3_600_000);
    assert.ok(keys.has(clusterKeyOf(a.title)) && keys.has(clusterKeyOf(b.title)));
    assert.equal((await recentKeysFor(workspace.id, FIXTURE_NOW + 15 * 86_400_000)).size, 0, "forgotten after 14 days");
    assert.equal((await recentKeysFor("someone-else", FIXTURE_NOW)).size, 0);
    const second = await scanTrends(workspace, { ...opts, now: FIXTURE_NOW + 3_600_000 });
    assert.ok(second.matches.every((m) => m.title !== a.title && m.title !== b.title));
    assert.ok(learning);
  });
});
