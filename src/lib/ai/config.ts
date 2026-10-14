import { quotaSnapshot } from "./quota";
import { AI_PROVIDER_NAMES, DEFAULT_MODELS, type AIProviderName, type ResolvedProviderConfig } from "./types";

/**
 * Per-request overrides. The Settings page can store provider/model/key in the browser and send
 * them as headers (demo and development; see `resolveAIOverrides`). A workspace's own key is
 * resolved on the server (`workspace-secrets.ts`) into the same shape, marked `source: "workspace"`.
 * The marker is never read from headers, so a request cannot claim it.
 */
export interface AIRequestOverrides {
  provider?: string | null;
  model?: string | null;
  apiKey?: string | null;
  baseUrl?: string | null;
  /** Set by the server when `apiKey` is a workspace secret. */
  source?: "request" | "workspace";
}

import { AI_HEADERS } from "./headers";
export { AI_HEADERS };

function isProviderName(v: unknown): v is AIProviderName {
  return typeof v === "string" && (AI_PROVIDER_NAMES as string[]).includes(v);
}

/* ---------------------------------------------------------------------------------------------- */
/* Key pool — supports comma-separated keys and rotates on rate-limit / auth failures.             */
/* ---------------------------------------------------------------------------------------------- */

interface KeyState {
  key: string;
  cooldownUntil: number;
  failures: number;
}

const pools = new Map<string, { keys: KeyState[]; cursor: number }>();

function poolFor(provider: AIProviderName, raw: string) {
  const id = `${provider}:${raw}`;
  let pool = pools.get(id);
  if (!pool) {
    const keys = raw
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean)
      .map((key) => ({ key, cooldownUntil: 0, failures: 0 }));
    pool = { keys, cursor: 0 };
    pools.set(id, pool);
  }
  return pool;
}

/** Pick the next healthy key (round-robin), skipping keys that are cooling down. */
export function pickKey(provider: AIProviderName, raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const pool = poolFor(provider, raw);
  if (!pool.keys.length) return undefined;
  const now = Date.now();
  for (let i = 0; i < pool.keys.length; i++) {
    const idx = (pool.cursor + i) % pool.keys.length;
    const k = pool.keys[idx];
    if (k.cooldownUntil <= now) {
      pool.cursor = (idx + 1) % pool.keys.length;
      return k.key;
    }
  }
  // All cooling down — return the one that recovers soonest.
  return [...pool.keys].sort((a, b) => a.cooldownUntil - b.cooldownUntil)[0]?.key;
}

/** Mark a key as failed; rate-limits get a short cooldown, auth errors a long one. */
export function reportKeyFailure(provider: AIProviderName, raw: string | undefined, key: string, status?: number) {
  if (!raw) return;
  const pool = poolFor(provider, raw);
  const k = pool.keys.find((x) => x.key === key);
  if (!k) return;
  k.failures += 1;
  const isAuth = status === 401 || status === 403;
  const isRate = status === 429 || status === 529 || status === 503;
  k.cooldownUntil = Date.now() + (isAuth ? 10 * 60_000 : isRate ? 45_000 : 15_000);
}

export function reportKeySuccess(provider: AIProviderName, raw: string | undefined, key: string) {
  if (!raw) return;
  const k = poolFor(provider, raw).keys.find((x) => x.key === key);
  if (k) k.failures = 0;
}

/* ---------------------------------------------------------------------------------------------- */
/* Resolution                                                                                      */
/* ---------------------------------------------------------------------------------------------- */

function envKeyFor(provider: AIProviderName): string | undefined {
  const specific: Record<AIProviderName, string | undefined> = {
    anthropic: process.env.ANTHROPIC_API_KEY,
    openai: process.env.OPENAI_API_KEY,
    gemini: process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY,
    mock: undefined,
  };
  return specific[provider] || process.env.AI_API_KEY || undefined;
}

function envBaseUrlFor(provider: AIProviderName): string | undefined {
  const specific: Record<AIProviderName, string | undefined> = {
    anthropic: process.env.ANTHROPIC_BASE_URL,
    openai: process.env.OPENAI_BASE_URL,
    gemini: process.env.GEMINI_BASE_URL,
    mock: undefined,
  };
  return specific[provider] || process.env.AI_BASE_URL || undefined;
}

/** Providers that have an env key configured, in preference order. */
export function autoDetectProvider(): AIProviderName {
  const preferred = process.env.AI_PROVIDER;
  if (isProviderName(preferred) && preferred !== "mock") return preferred;
  for (const p of ["anthropic", "openai", "gemini"] as const) if (envKeyFor(p)) return p;
  return "mock";
}

/**
 * Resolve the provider config for a request. `rawKey` may contain several comma-separated keys;
 * the returned `apiKey` is a single healthy key chosen from the pool.
 */
export function resolveProviderConfig(overrides: AIRequestOverrides = {}): ResolvedProviderConfig & { rawKey?: string } {
  // 1. Request-level overrides
  if (isProviderName(overrides.provider) && overrides.provider !== "mock") {
    const provider = overrides.provider;
    const rawKey = overrides.apiKey?.trim() || envKeyFor(provider);
    const models = modelList(overrides.model?.trim() || process.env.AI_MODEL || DEFAULT_MODELS[provider]);
    return {
      provider,
      model: models[0],
      models,
      apiKey: pickKey(provider, rawKey),
      rawKey,
      baseUrl: overrides.baseUrl?.trim() || envBaseUrlFor(provider),
      source: overrides.source ?? "request",
    };
  }
  if (overrides.provider === "mock") {
    return { provider: "mock", model: DEFAULT_MODELS.mock, source: "request" };
  }

  // 2. Environment
  const provider = autoDetectProvider();
  if (provider === "mock") return { provider: "mock", model: DEFAULT_MODELS.mock, source: "default" };
  const rawKey = envKeyFor(provider);
  const models = modelList(process.env.AI_MODEL || DEFAULT_MODELS[provider]);
  return {
    provider,
    model: models[0],
    models,
    apiKey: pickKey(provider, rawKey),
    rawKey,
    baseUrl: envBaseUrlFor(provider),
    source: "env",
  };
}

function modelList(value: string): string[] {
  const list = [...new Set(value.split(",").map((m) => m.trim()).filter(Boolean))];
  return list.length ? list : [value];
}

/* ---------------------------------------------------------------------------------------------- */
/* Model chains                                                                                    */
/* ---------------------------------------------------------------------------------------------- */

/**
 * Gemini models tried after the configured ones. Each has its own free-tier quota per project, so
 * a chain of Flash models gives ~80 requests a day before the Flash-Lite models (500 a day each).
 */
const GEMINI_FALLBACK_MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
/** Gemini model that high-volume tasks (image checks, photo picks, trend matching) start with. */
const GEMINI_FAST_MODEL = "gemini-3.5-flash-lite";

/**
 * `quality`: tasks whose words or judgement reach the business (copy, storyboard, review).
 * `fast`: frequent, simpler tasks, which start on a cheaper model with a larger quota.
 */
export type AITier = "quality" | "fast";

/**
 * Models to try in order: the configured ones, then fallbacks (`AI_FALLBACK_MODELS`, comma list
 * or `none`; Gemini has a built-in chain), so a model whose quota is used up, or that has been
 * retired, does not fail the task. `fast` tasks start with `AI_FAST_MODEL` (Gemini: Flash-Lite)
 * and the cheaper fallbacks before the configured models.
 */
export function modelChain(cfg: Pick<ResolvedProviderConfig, "provider" | "model" | "models">, tier: AITier = "quality"): string[] {
  const configured = cfg.models?.length ? cfg.models : [cfg.model];
  const setting = process.env.AI_FALLBACK_MODELS?.trim();
  const fallbacks = setting !== undefined ? (/^(none|off)$/i.test(setting) ? [] : modelList(setting)) : cfg.provider === "gemini" ? GEMINI_FALLBACK_MODELS : [];
  if (tier === "fast") {
    const fast = process.env.AI_FAST_MODEL?.trim() || (cfg.provider === "gemini" ? GEMINI_FAST_MODEL : "");
    if (fast) {
      // Whole name parts: "gemini" contains "mini".
      const cheap = fallbacks.filter((m) => /(^|-)(lite|mini|nano|haiku)(-|$)/i.test(m));
      return [...new Set([fast, ...cheap, ...configured, ...fallbacks])];
    }
  }
  return [...new Set([...configured, ...fallbacks])];
}

/** Every key in a provider's pool (rotation happens per model in `quota.ts`). */
export function poolKeys(provider: AIProviderName, raw: string | undefined): string[] {
  if (!raw) return [];
  const now = Date.now();
  const keys = poolFor(provider, raw).keys;
  // Keys rejected as invalid (401/403) sit out their cooldown.
  const healthy = keys.filter((k) => k.cooldownUntil <= now || k.failures === 0).map((k) => k.key);
  return healthy.length ? healthy : keys.map((k) => k.key);
}

/** Public, key-free description of the active configuration for the Settings page. */
export function describeConfig(overrides: AIRequestOverrides = {}) {
  const cfg = resolveProviderConfig(overrides);
  const keyCount = cfg.rawKey ? cfg.rawKey.split(",").filter((k) => k.trim()).length : 0;
  return {
    provider: cfg.provider,
    model: cfg.model,
    /** Models tried in order for writing tasks and for frequent, simpler tasks. */
    modelChain: cfg.provider === "mock" ? [] : modelChain(cfg),
    fastModelChain: cfg.provider === "mock" ? [] : modelChain(cfg, "fast"),
    /** Requests sent today per model (this server process) against the configured budgets. */
    usage: cfg.provider === "mock" ? [] : quotaSnapshot(cfg.provider),
    source: cfg.source,
    hasKey: Boolean(cfg.apiKey),
    keyCount,
    // A workspace secret is write-only: only its last 4 characters ever leave the server.
    keyHint: cfg.apiKey ? (cfg.source === "workspace" ? `…${cfg.apiKey.slice(-4)}` : `${cfg.apiKey.slice(0, 6)}…${cfg.apiKey.slice(-4)}`) : null,
    mockFallback: process.env.AI_FALLBACK_TO_MOCK !== "false",
    envProviders: (["anthropic", "openai", "gemini"] as const).filter((p) => Boolean(envKeyFor(p))),
  };
}

/** Overrides the browser sent as headers. Never carries `source`: that is decided on the server. */
export function overridesFromHeaders(headers: Headers): AIRequestOverrides {
  return {
    provider: headers.get(AI_HEADERS.provider),
    model: headers.get(AI_HEADERS.model),
    apiKey: headers.get(AI_HEADERS.apiKey),
    baseUrl: headers.get(AI_HEADERS.baseUrl),
  };
}
