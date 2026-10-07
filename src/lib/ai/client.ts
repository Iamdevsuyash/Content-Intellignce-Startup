import type { ZodType } from "zod";
import { errorMessage } from "@/lib/errors";
import { anthropicProvider } from "./providers/anthropic";
import { geminiProvider } from "./providers/gemini";
import { openaiProvider } from "./providers/openai";
import { reportKeyFailure, reportKeySuccess, resolveProviderConfig, type AIRequestOverrides } from "./config";
import { parseJsonWith } from "./json";
import { estimateLLMCostUsd } from "./pricing";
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
}

/**
 * A provider that stops answering (seen with Gemini during 503 bursts) would otherwise hold a
 * generation until the socket times out after 5 minutes. Thinking models need tens of seconds.
 */
export const DEFAULT_AI_TIMEOUT_MS = 90_000;

function aiTimeoutMs(opts: AIClientOptions) {
  return opts.timeoutMs ?? (Number(process.env.AI_TIMEOUT_MS) || DEFAULT_AI_TIMEOUT_MS);
}

/**
 * Low-level completion with automatic key rotation. Throws when every attempt fails; the
 * higher-level `runAITask` decides whether to fall back to mock output.
 */
export async function complete(req: AICompletionRequest, opts: AIClientOptions = {}): Promise<AICompletionResult> {
  const cfg = resolveProviderConfig(opts.overrides);
  if (cfg.provider === "mock") {
    throw new AIProviderError("No AI provider configured", "mock", undefined, false);
  }
  const provider = REGISTRY[cfg.provider];
  const attempts = Math.max(1, opts.attempts ?? 2);
  const timeoutMs = aiTimeoutMs(opts);
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    const attemptCfg = i === 0 ? cfg : resolveProviderConfig(opts.overrides); // re-pick a key after failure
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const result = await provider.complete({ ...req, signal: req.signal ? AbortSignal.any([req.signal, timeout]) : timeout }, attemptCfg);
      if (attemptCfg.apiKey) reportKeySuccess(cfg.provider, cfg.rawKey, attemptCfg.apiKey);
      return result;
    } catch (caught) {
      if (req.signal?.aborted) throw caught;
      const err = timeout.aborted ? new AIProviderError(`${cfg.provider} did not answer within ${Math.round(timeoutMs / 1000)} s`, cfg.provider, undefined, true) : caught;
      lastError = err;
      const status = err instanceof AIProviderError ? err.status : undefined;
      if (attemptCfg.apiKey) reportKeyFailure(cfg.provider, cfg.rawKey, attemptCfg.apiKey, status);
      const retryable = err instanceof AIProviderError ? err.retryable || status === 401 : true;
      if (!retryable) break;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("AI completion failed");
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
    let res = await complete(req, { overrides: args.overrides });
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
      const repaired = await complete({ ...req, messages: repairMessages }, { overrides: args.overrides });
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
