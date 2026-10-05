import type { ZodType } from "zod";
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
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    const attemptCfg = i === 0 ? cfg : resolveProviderConfig(opts.overrides); // re-pick a key after failure
    try {
      const result = await provider.complete(req, attemptCfg);
      if (attemptCfg.apiKey) reportKeySuccess(cfg.provider, cfg.rawKey, attemptCfg.apiKey);
      return result;
    } catch (err) {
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
    const res = await complete(
      { task: args.task, messages: args.messages, json: true, temperature: args.temperature, maxTokens: args.maxTokens },
      { overrides: args.overrides },
    );
    const data = parseJsonWith(args.schema, res.text);
    return {
      data,
      meta: { provider: res.provider, model: res.model, mock: false, latencyMs: res.latencyMs, usage: res.usage, costUsd: estimateLLMCostUsd(res.model, res.usage) },
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    if (!fallbackAllowed) throw err;
    console.warn(`[sitare/ai] ${args.task} fell back to mock: ${reason}`);
    const data = await args.mock();
    return { data, meta: { provider: "mock", model: cfg.model, mock: true, latencyMs: Date.now() - started, fallbackReason: reason } };
  }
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
    const reason = err instanceof Error ? err.message : String(err);
    if (!fallbackAllowed) throw err;
    console.warn(`[sitare/ai] ${args.task} fell back to mock: ${reason}`);
    const data = await args.mock();
    return { data, meta: { provider: "mock", model: cfg.model, mock: true, latencyMs: Date.now() - started, fallbackReason: reason } };
  }
}
