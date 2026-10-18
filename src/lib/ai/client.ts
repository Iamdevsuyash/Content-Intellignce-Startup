import type { ZodType } from "zod";
import { errorMessage } from "@/lib/errors";
import { anthropicProvider } from "./providers/anthropic";
import { geminiProvider } from "./providers/gemini";
import { openaiProvider } from "./providers/openai";
import { modelChain, poolKeys, reportKeyFailure, reportKeySuccess, resolveProviderConfig, type AIRequestOverrides, type AITier } from "./config";
import { parseJsonWith } from "./json";
import { estimateLLMCostUsd } from "./pricing";
import { noteRateLimited, noteRequest, pickSlot } from "./quota";
import { AIProviderError, type AICompletionRequest, type AICompletionResult, type AIProvider, type AIProviderName } from "./types";

const REGISTRY: Record<Exclude<AIProviderName, "mock">, AIProvider> = {
  anthropic: anthropicProvider,
  openai: openaiProvider,
  gemini: geminiProvider,
};

export interface AIClientOptions {
  overrides?: AIRequestOverrides;
  /** Max attempts across rotated keys before giving up (default 2). */
  attempts?: number;
  /** Per-attempt timeout in ms (default `AI_TIMEOUT_MS`, else 90 s). */
  timeoutMs?: number;
  /** Which model chain to use (see `modelChain`); default `quality`. */
  tier?: AITier;
  /** Only the first configured model (e.g. the Settings connection test). */
  noFallback?: boolean;
}

/**
 * A provider that stops answering (seen with Gemini during 503 bursts) would otherwise hold a
 * generation until the socket times out after 5 minutes. Thinking models need tens of seconds.
 */
export const DEFAULT_AI_TIMEOUT_MS = 90_000;

function aiTimeoutMs(opts: AIClientOptions) {
  return opts.timeoutMs ?? (Number(process.env.AI_TIMEOUT_MS) || DEFAULT_AI_TIMEOUT_MS);
}

/** Longest a call waits for a per-minute slot before trying the next model; the last model waits longer. */
const MAX_SLOT_WAIT_MS = 12_000;
const MAX_LAST_MODEL_WAIT_MS = 65_000;
/** Network errors are not model-specific: after this many in a row, stop instead of walking the chain. */
const MAX_NETWORK_FAILURES = 2;

/**
 * Low-level completion. Walks the model chain (`modelChain`): for each model it takes a key with
 * room in the rate budget (`quota.ts`), so calls stay inside per-minute and per-day limits and
 * rotate across keys. A model whose quota is used up on every key, that was retired (404) or that
 * timed out hands over to the next model. Throws when nothing worked; `runAITask` decides whether
 * to fall back to the mock.
 */
export async function complete(req: AICompletionRequest, opts: AIClientOptions = {}): Promise<AICompletionResult> {
  const cfg = resolveProviderConfig(opts.overrides);
  if (cfg.provider === "mock") {
    throw new AIProviderError("No AI provider configured", "mock", undefined, false);
  }
  const provider = REGISTRY[cfg.provider];
  const attempts = Math.max(1, opts.attempts ?? 2);
  const timeoutMs = aiTimeoutMs(opts);
  const pool = poolKeys(cfg.provider, cfg.rawKey);
  // Keyless endpoints (a local OpenAI-compatible server) still get budgeted under an empty key.
  const keys = pool.length ? pool : [cfg.apiKey ?? ""];
  const models = opts.noFallback ? [cfg.model] : modelChain(cfg, opts.tier);
  let lastError: unknown;
  let networkFailures = 0;

  for (const [index, model] of models.entries()) {
    const lastModel = index === models.length - 1;
    let tries = 0;
    while (tries < attempts) {
      const slot = pickSlot(cfg.provider, keys, model);
      if ("exhausted" in slot) {
        lastError = new AIProviderError(`${cfg.provider}: ${slot.reason}`, cfg.provider, 429, true, { daily: true });
        break;
      }
      if ("waitMs" in slot) {
        if (slot.waitMs > (lastModel ? MAX_LAST_MODEL_WAIT_MS : MAX_SLOT_WAIT_MS)) {
          lastError = new AIProviderError(`${cfg.provider}: the per-minute limit for ${model} is reached on every key`, cfg.provider, 429, true);
          break;
        }
        await sleep(slot.waitMs, req.signal);
        continue;
      }

      tries++;
      noteRequest(cfg.provider, slot.key, model);
      const timeout = AbortSignal.timeout(timeoutMs);
      try {
        const result = await provider.complete(
          { ...req, signal: req.signal ? AbortSignal.any([req.signal, timeout]) : timeout },
          { ...cfg, model, apiKey: slot.key || undefined },
        );
        if (slot.key) reportKeySuccess(cfg.provider, cfg.rawKey, slot.key);
        return result;
      } catch (caught) {
        if (req.signal?.aborted) throw caught;
        if (timeout.aborted) {
          lastError = new AIProviderError(`${cfg.provider} ${model} did not answer within ${Math.round(timeoutMs / 1000)} s`, cfg.provider, undefined, true);
          break; // a stalled model (Gemini 503 bursts hit Flash, not Lite) hands over to the next
        }
        lastError = caught;
        if (!(caught instanceof AIProviderError)) {
          if (++networkFailures >= MAX_NETWORK_FAILURES) throw caught;
          continue;
        }
        networkFailures = 0;
        if (caught.status === 429) {
          noteRateLimited(cfg.provider, slot.key, model, caught.rateLimit ?? { daily: false });
          tries--; // another key may still have room
          continue;
        }
        if (caught.status === 404) break; // model retired or not available on this key
        if (caught.status === 401 || caught.status === 403) {
          if (slot.key) reportKeyFailure(cfg.provider, cfg.rawKey, slot.key, caught.status);
          continue;
        }
        if (!caught.retryable) throw caught;
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI completion failed");
}

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(signal.reason);
    });
  });
}

export interface AITaskResult<T> {
  data: T;
  meta: {
    provider: AIProviderName;
    model: string;
    mock: boolean;
    latencyMs: number;
    /** Present when a real provider was attempted but the mock was used instead. */
    fallbackReason?: string;
    /** Token usage as reported by the provider (absent for mock output). */
    usage?: { inputTokens?: number; outputTokens?: number };
    /** List-price estimate in USD from `usage`; absent for mock output and unknown models. */
    costUsd?: number;
  };
}

export interface RunAITaskArgs<T> {
  task: string;
  messages: AICompletionRequest["messages"];
  schema: ZodType<T>;
  /** Deterministic offline result. Always used when no provider is configured. */
  mock: () => T | Promise<T>;
  temperature?: number;
  maxTokens?: number;
  overrides?: AIRequestOverrides;
  /** `fast` for frequent, simpler tasks: they start on the cheaper model with the larger quota. */
  tier?: AITier;
}

/**
 * Run a structured AI task: call the configured provider, validate the JSON against the schema,
 * and fall back to the deterministic mock when the provider is unavailable or returns bad output.
 */
export async function runAITask<T>(args: RunAITaskArgs<T>): Promise<AITaskResult<T>> {
  const cfg = resolveProviderConfig(args.overrides);
  const fallbackAllowed = process.env.AI_FALLBACK_TO_MOCK !== "false";
  const started = Date.now();

  if (cfg.provider === "mock") {
    const data = await args.mock();
    return { data, meta: { provider: "mock", model: cfg.model, mock: true, latencyMs: Date.now() - started } };
  }

  try {
    const req: AICompletionRequest = { task: args.task, messages: args.messages, json: true, temperature: args.temperature, maxTokens: args.maxTokens };
    let res = await complete(req, { overrides: args.overrides, tier: args.tier });
    let usage = res.usage;
    let data: T;
    try {
      data = parseJsonWith(args.schema, res.text);
    } catch (invalid) {
      // One repair round before the mock: models usually fix a field they got wrong when shown
      // the validation error, and the mock is much worse than one more call.
      const problem = (invalid instanceof Error ? invalid.message : String(invalid)).slice(0, 600);
      const repairMessages: AICompletionRequest["messages"] = [
        ...args.messages,
        { role: "assistant", content: res.text },
        { role: "user", content: `That reply could not be used: ${problem}\nReturn the corrected JSON only, in the same shape, following every rule above.` },
      ];
      const repaired = await complete({ ...req, messages: repairMessages }, { overrides: args.overrides, tier: args.tier });
      usage = addUsage(usage, repaired.usage);
      res = { ...repaired, latencyMs: res.latencyMs + repaired.latencyMs };
      data = parseJsonWith(args.schema, res.text);
    }
    return {
      data,
      meta: { provider: res.provider, model: res.model, mock: false, latencyMs: res.latencyMs, usage, costUsd: estimateLLMCostUsd(res.model, usage) },
    };
  } catch (err) {
    const reason = errorMessage(err);
    if (!fallbackAllowed) throw err;
    console.warn(`[sitare/ai] ${args.task} fell back to mock: ${reason}`);
    const data = await args.mock();
    return { data, meta: { provider: "mock", model: cfg.model, mock: true, latencyMs: Date.now() - started, fallbackReason: reason } };
  }
}

function addUsage(a: AICompletionResult["usage"], b: AICompletionResult["usage"]): AICompletionResult["usage"] {
  if (!a || !b) return a ?? b;
  const sum = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return { inputTokens: sum(a.inputTokens, b.inputTokens), outputTokens: sum(a.outputTokens, b.outputTokens) };
}

/** Free-text task (chat). Same fallback semantics, no schema. */
export async function runAIText(args: Omit<RunAITaskArgs<string>, "schema">): Promise<AITaskResult<string>> {
  const cfg = resolveProviderConfig(args.overrides);
  const fallbackAllowed = process.env.AI_FALLBACK_TO_MOCK !== "false";
  const started = Date.now();
  if (cfg.provider === "mock") {
    const data = await args.mock();
    return { data, meta: { provider: "mock", model: cfg.model, mock: true, latencyMs: Date.now() - started } };
  }
  try {
    const res = await complete(
      { task: args.task, messages: args.messages, json: false, temperature: args.temperature, maxTokens: args.maxTokens },
      { overrides: args.overrides },
    );
    return { data: res.text, meta: { provider: res.provider, model: res.model, mock: false, latencyMs: res.latencyMs } };
  } catch (err) {
    const reason = errorMessage(err);
    if (!fallbackAllowed) throw err;
    console.warn(`[sitare/ai] ${args.task} fell back to mock: ${reason}`);
    const data = await args.mock();
    return { data, meta: { provider: "mock", model: cfg.model, mock: true, latencyMs: Date.now() - started, fallbackReason: reason } };
  }
}
