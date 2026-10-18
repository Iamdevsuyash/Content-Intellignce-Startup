import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { describeConfig, pickKey, reportKeyFailure, resolveProviderConfig } from "../src/lib/ai/config";
import { extractJson, parseJsonWith } from "../src/lib/ai/json";
import { complete, runAITask } from "../src/lib/ai/client";
import { anthropicProvider } from "../src/lib/ai/providers/anthropic";
import { GEMINI_THINKING_HEADROOM, geminiProvider, isGeminiThinkingModel } from "../src/lib/ai/providers/gemini";
import { OPENAI_REASONING_HEADROOM, isOpenAIReasoningModel, openaiProvider } from "../src/lib/ai/providers/openai";
import { estimateLLMCostUsd } from "../src/lib/ai/pricing";
import { z } from "zod";

// Rate budgets are tested in quota.test.ts; here they would only slow repeated calls down.
process.env.AI_RATE_LIMITS = "off";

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
    assert.ok(isGeminiThinkingModel("gemini-3.5-flash") && isGeminiThinkingModel("gemini-2.5-pro") && isGeminiThinkingModel("gemini-flash-latest"));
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

describe("structured tasks", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const gemini = (texts: string[]) => {
    const bodies: { contents: { role: string; parts: { text?: string }[] }[] }[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      const text = texts[bodies.length - 1];
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } });
    }) as unknown as typeof fetch;
    return bodies;
  };
  const task = () =>
    runAITask({ task: "t", schema: z.object({ note: z.string().max(5) }), messages: [{ role: "user", content: "go" }], mock: () => ({ note: "mock" }) });

  it("asks the model to repair JSON that fails validation before using the mock", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const bodies = gemini(['{"note":"far too long"}', '{"note":"ok"}']);
    const res = await task();
    assert.deepEqual(res.data, { note: "ok" });
    assert.equal(res.meta.mock, false);
    assert.deepEqual(res.meta.usage, { inputTokens: 20, outputTokens: 10 }, "both calls are counted");
    const repair = bodies[1].contents;
    assert.equal(repair.length, 3);
    assert.equal(repair[1].role, "model");
    assert.match(repair[2].parts[0].text ?? "", /could not be used: Model JSON failed validation: note/);
  });

  it("falls back to the mock when the repair fails too", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const bodies = gemini(['{"note":"far too long"}', "not json"]);
    const res = await task();
    assert.equal(res.meta.mock, true);
    assert.equal(bodies.length, 2, "one repair round only");
  });
});

describe("request timeouts", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it("abandons a model that stops answering for the next in the chain, then reports the timeout", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.AI_FALLBACK_MODELS = "gemini-3.1-flash-lite";
    const models: string[] = [];
    // Never answers; only the request's abort signal ends it.
    globalThis.fetch = ((url: string, init: RequestInit) => {
      models.push(String(url).match(/models\/([^:]+)/)![1]);
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(init.signal!.reason)));
    }) as unknown as typeof fetch;
    const started = Date.now();
    // Timeout timers do not keep Node alive (a real request's socket does); hold the loop open.
    const keepAlive = setInterval(() => undefined, 1_000);
    try {
      await assert.rejects(
        complete({ task: "t", messages: [{ role: "user", content: "hi" }] }, { overrides: { provider: "gemini", model: "gemini-3.5-flash" }, timeoutMs: 40 }),
        /gemini-3\.1-flash-lite did not answer within 0 s/,
      );
    } finally {
      clearInterval(keepAlive);
      delete process.env.AI_FALLBACK_MODELS;
    }
    assert.deepEqual(models, ["gemini-3.5-flash", "gemini-3.1-flash-lite"], "Gemini 503 bursts stall Flash while Lite answers");
    assert.ok(Date.now() - started < 2_000);
  });
});

describe("provider request rules", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const capture = (reply: object) => {
    const bodies: Record<string, unknown>[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json(reply);
    }) as unknown as typeof fetch;
    return bodies;
  };
  const req = { task: "t", messages: [{ role: "system" as const, content: "Be brief." }, { role: "user" as const, content: "hi" }], json: true, temperature: 0.4, maxTokens: 900 };

  it("OpenAI reasoning models get no temperature, low effort and headroom; others keep temperature", async () => {
    assert.ok(isOpenAIReasoningModel("gpt-5") && isOpenAIReasoningModel("gpt-5.2-mini") && isOpenAIReasoningModel("o4-mini"));
    assert.ok(!isOpenAIReasoningModel("gpt-4o") && !isOpenAIReasoningModel("gpt-5-chat-latest"));
    const bodies = capture({ choices: [{ message: { content: "{}" }, finish_reason: "stop" }] });
    await openaiProvider.complete(req, { provider: "openai", model: "gpt-5", apiKey: "k", source: "env" });
    await openaiProvider.complete(req, { provider: "openai", model: "gpt-4o", apiKey: "k", source: "env" });
    assert.equal(bodies[0].temperature, undefined, "GPT-5 rejects any temperature but the default");
    assert.equal(bodies[0].reasoning_effort, "low");
    assert.equal(bodies[0].max_completion_tokens, 900 + OPENAI_REASONING_HEADROOM);
    assert.equal(bodies[1].temperature, 0.4);
    assert.equal(bodies[1].max_completion_tokens, 900);
    assert.equal(bodies[1].reasoning_effort, undefined);
  });

  it("OpenAI reports JSON cut off by the token cap instead of returning it", async () => {
    capture({ choices: [{ message: { content: '{"a":' }, finish_reason: "length" }], usage: { prompt_tokens: 1, completion_tokens: 9000, completion_tokens_details: { reasoning_tokens: 8800 } } });
    await assert.rejects(openaiProvider.complete(req, { provider: "openai", model: "gpt-5", apiKey: "k", source: "env" }), /truncated.*8800 reasoning tokens/);
  });

  it("Anthropic: no assistant prefill (Claude 4.6+ rejects it); JSON is asked for in the system prompt", async () => {
    const bodies = capture({ content: [{ type: "text", text: '{"ok":true}' }], usage: { input_tokens: 1, output_tokens: 1 } });
    const res = await anthropicProvider.complete(req, { provider: "anthropic", model: "claude-sonnet-5", apiKey: "k", source: "env" });
    const messages = bodies[0].messages as { role: string }[];
    assert.equal(messages.at(-1)?.role, "user");
    assert.match(String(bodies[0].system), /^Be brief\.\n\nReply with the JSON object only/);
    assert.equal(res.text, '{"ok":true}');
  });

  it("Gemini reports and prices the model that answered behind an alias", async () => {
    capture({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100 }, modelVersion: "gemini-3.5-flash" });
    const res = await geminiProvider.complete(req, { provider: "gemini", model: "gemini-flash-latest", apiKey: "k", source: "env" });
    assert.equal(res.model, "gemini-3.5-flash");
    assert.equal(estimateLLMCostUsd(res.model, res.usage), (1000 * 1.5 + 100 * 9) / 1e6);
    assert.equal(estimateLLMCostUsd("gemini-3.5-flash-lite", { inputTokens: 1000 }), undefined, "unpublished prices are not guessed");
  });
});

describe("images in messages", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const capture = (reply: object) => {
    const bodies: Record<string, unknown>[] = [];
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return Response.json(reply);
    }) as unknown as typeof fetch;
    return bodies;
  };
  const req = { task: "t", messages: [{ role: "user" as const, content: "What is in this picture?", images: [{ mimeType: "image/jpeg" as const, data: "QUJD" }] }] };

  it("sends them in each provider's format", async () => {
    const g = capture({ candidates: [{ content: { parts: [{ text: "x" }] } }] });
    await geminiProvider.complete(req, { provider: "gemini", model: "gemini-2.0-flash", apiKey: "k", source: "env" });
    assert.deepEqual((g[0].contents as { parts: unknown[] }[])[0].parts, [{ inlineData: { mimeType: "image/jpeg", data: "QUJD" } }, { text: "What is in this picture?" }]);

    const o = capture({ choices: [{ message: { content: "x" } }] });
    await openaiProvider.complete(req, { provider: "openai", model: "gpt-5", apiKey: "k", source: "env" });
    assert.deepEqual((o[0].messages as { content: unknown }[])[0].content, [
      { type: "text", text: "What is in this picture?" },
      { type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } },
    ]);

    const a = capture({ content: [{ type: "text", text: "x" }] });
    await anthropicProvider.complete(req, { provider: "anthropic", model: "claude-sonnet-5", apiKey: "k", source: "env" });
    assert.deepEqual((a[0].messages as { content: unknown }[])[0].content, [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } },
      { type: "text", text: "What is in this picture?" },
    ]);
  });
});
