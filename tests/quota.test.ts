/**
 * Rate budgets and model chains: per-key, per-model RPM/RPD counting with Gemini's free-tier
 * limits, key rotation, Gemini's 429 details, the Pacific-midnight reset, and `complete` walking
 * the model chain when a model's quota is used up or it is retired (Gemini stubbed at `fetch`).
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { complete } from "../src/lib/ai/client";
import { modelChain } from "../src/lib/ai/config";
import { limitsFor, nextQuotaReset, noteRateLimited, noteRequest, pacificDay, parseGeminiRateLimit, pickSlot, quotaSnapshot, resetQuotaState } from "../src/lib/ai/quota";

const ENV = ["AI_RATE_LIMITS", "AI_FALLBACK_MODELS", "AI_FAST_MODEL", "AI_MODEL", "AI_PROVIDER", "GEMINI_API_KEY", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"];
const saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;
beforeEach(() => {
  for (const k of ENV) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  resetQuotaState();
});
afterEach(() => {
  for (const k of ENV) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  globalThis.fetch = realFetch;
});

const geminiDaily429 = JSON.stringify({
  error: {
    code: 429,
    status: "RESOURCE_EXHAUSTED",
    message: "You exceeded your current quota.",
    details: [
      { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "20" }] },
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "21668s" },
    ],
  },
});

describe("Rate budgets", () => {
  it("knows Gemini's free-tier limits, takes overrides, and can be turned off", () => {
    assert.deepEqual(limitsFor("gemini", "gemini-3.5-flash"), { rpm: 5, rpd: 20 });
    assert.deepEqual(limitsFor("gemini", "gemini-3.5-flash-lite"), { rpm: 15, rpd: 500 }, "longest prefix wins");
    assert.deepEqual(limitsFor("gemini", "gemini-3.8-flash-tts"), { rpm: 3, rpd: 10 });
    assert.equal(limitsFor("openai", "gpt-5"), null);
    process.env.AI_RATE_LIMITS = "gemini-3.5-flash=1000/,gpt-5=/50";
    assert.deepEqual(limitsFor("gemini", "gemini-3.5-flash"), { rpm: 1000 });
    assert.deepEqual(limitsFor("openai", "gpt-5"), { rpd: 50 });
    process.env.AI_RATE_LIMITS = "off";
    assert.equal(limitsFor("gemini", "gemini-3.5-flash"), null);
  });

  it("rotates keys, waits out a full minute window, and stops at the daily limit", () => {
    const t0 = Date.UTC(2026, 9, 8, 12, 0, 0);
    const keys = ["k1", "k2"];
    const send = (now: number) => {
      const slot = pickSlot("gemini", keys, "gemini-3.8-flash-tts", now);
      if ("key" in slot) noteRequest("gemini", slot.key, "gemini-3.8-flash-tts", now);
      return slot;
    };
    // 3 RPM per key: six calls fit in a minute across two keys, alternating.
    const used = Array.from({ length: 6 }, (_, i) => send(t0 + i * 1000)).map((s) => ("key" in s ? s.key : "-"));
    assert.deepEqual(used, ["k1", "k2", "k1", "k2", "k1", "k2"]);
    const seventh = pickSlot("gemini", keys, "gemini-3.8-flash-tts", t0 + 6000);
    assert.ok("waitMs" in seventh && seventh.waitMs > 53_000 && seventh.waitMs < 55_000, JSON.stringify(seventh));
    // 10 RPD per key: by 20 calls both keys are out for the day...
    for (let i = 0; i < 14; i++) send(t0 + 61_000 * (i + 1));
    assert.deepEqual(pickSlot("gemini", keys, "gemini-3.8-flash-tts", t0 + 61_000 * 16), { exhausted: true, reason: "the daily quota for gemini-3.8-flash-tts is used up on every key" });
    assert.equal(quotaSnapshot("gemini", t0 + 61_000 * 16)[0].usedToday, 20);
    // ...until midnight Pacific.
    assert.ok("key" in pickSlot("gemini", keys, "gemini-3.8-flash-tts", nextQuotaReset(t0) + 1000));
  });

  it("respects Gemini's 429: a daily quota blocks the key until the reset", () => {
    assert.deepEqual(parseGeminiRateLimit(geminiDaily429), { daily: true, retryAfterMs: 21_668_000 });
    assert.deepEqual(parseGeminiRateLimit('{"error":{"details":[{"retryDelay":"7s","violations":[{"quotaId":"GenerateRequestsPerMinutePerProjectPerModel-FreeTier"}]}]}}'), { daily: false, retryAfterMs: 7000 });
    const now = Date.UTC(2026, 9, 8, 12, 0, 0);
    noteRateLimited("gemini", "k1", "gemini-3.5-flash", { daily: true, retryAfterMs: 1000 }, now);
    assert.deepEqual(pickSlot("gemini", ["k1", "k2"], "gemini-3.5-flash", now), { key: "k2" });
    noteRateLimited("gemini", "k2", "gemini-3.5-flash", { daily: false, retryAfterMs: 7000 }, now);
    const slot = pickSlot("gemini", ["k1", "k2"], "gemini-3.5-flash", now);
    assert.ok("waitMs" in slot && slot.waitMs === 7000, "a per-minute 429 means wait, not give up");
  });

  it("resets at midnight Pacific, through daylight saving time", () => {
    assert.equal(pacificDay(Date.UTC(2026, 9, 8, 6, 59)), "2026-10-07");
    assert.equal(nextQuotaReset(Date.UTC(2026, 9, 8, 12, 0)), Date.UTC(2026, 9, 9, 7, 0), "PDT is UTC−7");
    assert.equal(nextQuotaReset(Date.UTC(2026, 11, 8, 12, 0)), Date.UTC(2026, 11, 9, 8, 0), "PST is UTC−8");
  });
});

describe("Model chains", () => {
  it("Gemini: configured models first, then the other Flash models, then Flash-Lite; fast tasks start on Lite", () => {
    const cfg = { provider: "gemini" as const, model: "gemini-3.5-flash", models: ["gemini-3.5-flash"] };
    assert.deepEqual(modelChain(cfg), ["gemini-3.5-flash", "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]);
    assert.deepEqual(modelChain(cfg, "fast").slice(0, 3), ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"]);
    process.env.AI_FALLBACK_MODELS = "none";
    assert.deepEqual(modelChain(cfg), ["gemini-3.5-flash"]);
    assert.deepEqual(modelChain({ provider: "openai", model: "gpt-5" }), ["gpt-5"], "other providers chain only what is configured");
  });

  it("complete() rotates keys and walks to the next model when a quota runs out or a model is retired", async () => {
    process.env.GEMINI_API_KEY = "key-a,key-b";
    process.env.AI_MODEL = "gemini-3.8-flash,gemini-2.0-flash,gemini-3.5-flash-lite";
    process.env.AI_FALLBACK_MODELS = "none";
    const calls: { model: string; key: string }[] = [];
    globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
      const model = String(url).match(/models\/([^:]+)/)![1];
      const key = new Headers(init.headers).get("x-goog-api-key")!;
      calls.push({ model, key });
      if (model === "gemini-3.8-flash") return new Response(geminiDaily429, { status: 429 });
      if (model === "gemini-2.0-flash") return new Response('{"error":{"code":404,"message":"model not found"}}', { status: 404 });
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "ok" }] } }], modelVersion: model });
    }) as typeof fetch;

    const res = await complete({ task: "t", messages: [{ role: "user", content: "hi" }] });
    assert.equal(res.model, "gemini-3.5-flash-lite");
    assert.deepEqual(
      calls.map((c) => c.model),
      ["gemini-3.8-flash", "gemini-3.8-flash", "gemini-2.0-flash", "gemini-3.5-flash-lite"],
      "both keys tried on the exhausted model, the retired model once",
    );
    assert.notEqual(calls[0].key, calls[1].key);

    // Known to be exhausted now: the next call skips it without a request.
    calls.length = 0;
    await complete({ task: "t", messages: [{ role: "user", content: "hi again" }] });
    assert.ok(!calls.some((c) => c.model === "gemini-3.8-flash"));
  });
});
