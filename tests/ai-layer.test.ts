import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { describeConfig, pickKey, reportKeyFailure, resolveProviderConfig } from "../src/lib/ai/config";
import { extractJson, parseJsonWith } from "../src/lib/ai/json";
import { GEMINI_THINKING_HEADROOM, geminiProvider, isGeminiThinkingModel } from "../src/lib/ai/providers/gemini";
import { z } from "zod";

const ENV_KEYS = ["AI_PROVIDER", "AI_MODEL", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"];
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("provider resolution (no fixed LLM)", () => {
  it("falls back to mock when nothing is configured", () => {
    const cfg = resolveProviderConfig();
    assert.equal(cfg.provider, "mock");
    assert.equal(describeConfig().hasKey, false);
  });

  it("auto-detects the provider from whichever key is present", () => {
    process.env.GEMINI_API_KEY = "g-1";
    assert.equal(resolveProviderConfig().provider, "gemini");
    process.env.OPENAI_API_KEY = "o-1";
    assert.equal(resolveProviderConfig().provider, "anthropic" === process.env.AI_PROVIDER ? "anthropic" : "openai");
    process.env.ANTHROPIC_API_KEY = "a-1";
    assert.equal(resolveProviderConfig().provider, "anthropic");
  });

  it("lets per-request overrides switch provider, model and key", () => {
    process.env.ANTHROPIC_API_KEY = "a-1";
    const cfg = resolveProviderConfig({ provider: "openai", model: "gpt-x", apiKey: "o-9" });
    assert.equal(cfg.provider, "openai");
    assert.equal(cfg.model, "gpt-x");
    assert.equal(cfg.apiKey, "o-9");
    assert.equal(cfg.source, "request");
    const mock = resolveProviderConfig({ provider: "mock" });
    assert.equal(mock.provider, "mock");
  });

  it("rotates through a comma-separated key pool and cools down failures", () => {
    const raw = "k1,k2,k3";
    const first = pickKey("openai", raw);
    const second = pickKey("openai", raw);
    const third = pickKey("openai", raw);
    assert.deepEqual([first, second, third], ["k1", "k2", "k3"]);
    reportKeyFailure("openai", raw, "k1", 429);
    const afterFail = [pickKey("openai", raw), pickKey("openai", raw), pickKey("openai", raw)];
    assert.ok(!afterFail.includes("k1"), `k1 should be cooling down, got ${afterFail.join(",")}`);
  });

  it("reports key counts without leaking keys", () => {
    process.env.AI_PROVIDER = "openai";
    process.env.AI_API_KEY = "sk-aaaaaaaaaa,sk-bbbbbbbbbb";
    const d = describeConfig();
    assert.equal(d.keyCount, 2);
    assert.ok(d.keyHint && d.keyHint.includes("…"));
    assert.ok(!JSON.stringify(d).includes("aaaaaaaaaa"));
  });
});

describe("JSON extraction from model output", () => {
  it("parses fenced, prefixed and bare JSON", () => {
    assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
    assert.deepEqual(extractJson('Sure! Here you go: {"a":[1,2]} hope this helps'), { a: [1, 2] });
    assert.deepEqual(extractJson('{"a":true}'), { a: true });
  });
  it("validates against a zod schema", () => {
    const schema = z.object({ score: z.number().min(0).max(100) });
    assert.deepEqual(parseJsonWith(schema, '{"score": 42}'), { score: 42 });
    assert.throws(() => parseJsonWith(schema, '{"score": 420}'), /validation/i);
  });
});

describe("Gemini thinking models", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const cfg = (model: string) => ({ provider: "gemini" as const, model, apiKey: "test-key", source: "env" as const });
  /** Captures the request body and answers with the given candidate. */
  const stub = (candidate: object, usage: object = {}) => {
    const bodies: { generationConfig: { maxOutputTokens: number } }[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json({ candidates: [candidate], usageMetadata: usage });
    }) as unknown as typeof fetch;
    return bodies;
  };
  const req = { task: "t", messages: [{ role: "user" as const, content: "hi" }], json: true, maxTokens: 1000 };

  it("adds thinking headroom on 2.5+ models only", async () => {
    assert.ok(isGeminiThinkingModel("gemini-3.5-flash") && isGeminiThinkingModel("gemini-2.5-pro"));
    assert.ok(!isGeminiThinkingModel("gemini-2.0-flash") && !isGeminiThinkingModel("gemini-1.5-pro"));
    const bodies = stub({ finishReason: "STOP", content: { parts: [{ text: "{}" }] } });
    await geminiProvider.complete(req, cfg("gemini-3.5-flash"));
    await geminiProvider.complete(req, cfg("gemini-2.0-flash"));
    assert.deepEqual(bodies.map((b) => b.generationConfig.maxOutputTokens), [1000 + GEMINI_THINKING_HEADROOM, 1000]);
  });

  it("reports truncated JSON instead of returning it, and bills thinking as output", async () => {
    stub({ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"scenes":[' }] } }, { thoughtsTokenCount: 956 });
    await assert.rejects(geminiProvider.complete(req, cfg("gemini-3.5-flash")), /truncated/);
    stub({ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }, { promptTokenCount: 76, candidatesTokenCount: 328, thoughtsTokenCount: 920 });
    const res = await geminiProvider.complete(req, cfg("gemini-3.5-flash"));
    assert.deepEqual(res.usage, { inputTokens: 76, outputTokens: 1248 });
  });
});
