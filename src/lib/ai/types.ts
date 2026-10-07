/**
 * Provider-agnostic AI contracts.
 *
 * Sitare never hard-codes a single LLM. The active provider, model and API key are resolved at
 * request time from (in priority order):
 *   1. Per-request overrides (headers set from the Settings page — lets keys be rotated live)
 *   2. Environment variables (AI_PROVIDER / AI_MODEL / AI_API_KEY or provider-specific keys)
 *   3. Mock provider (deterministic, offline) when nothing is configured or a call fails
 */

export type AIProviderName = "anthropic" | "openai" | "gemini" | "mock";
export const AI_PROVIDER_NAMES: AIProviderName[] = ["anthropic", "openai", "gemini", "mock"];

/** An image attached to a message, for models that can see (all three providers can). */
export interface AIImage {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  /** Base64, without a data: prefix. */
  data: string;
}

export interface AIMessage {
  role: "system" | "user" | "assistant";
  content: string;
  /** Images shown with a user message. Providers place them before the text. */
  images?: AIImage[];
}

export interface AICompletionRequest {
  messages: AIMessage[];
  /** Ask the provider for strict JSON output when supported. */
  json?: boolean;
  temperature?: number;
  maxTokens?: number;
  /** Logical task name, used for logging & the mock router. */
  task: string;
  /** Aborts the provider request (set per attempt by `complete` for its timeout). */
  signal?: AbortSignal;
}

export interface AICompletionResult {
  text: string;
  provider: AIProviderName;
  model: string;
  /** True when the result came from the deterministic mock (no external API used). */
  mock: boolean;
  latencyMs: number;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface AIProvider {
  readonly name: AIProviderName;
  complete(req: AICompletionRequest, cfg: ResolvedProviderConfig): Promise<AICompletionResult>;
}

export interface ResolvedProviderConfig {
  provider: AIProviderName;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  /** Where the config came from (for the Settings UI / logs) */
  source: "request" | "env" | "default";
}

export class AIProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: AIProviderName,
    public readonly status?: number,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}

export const DEFAULT_MODELS: Record<AIProviderName, string> = {
  anthropic: "claude-sonnet-5",
  openai: "gpt-5",
  // An alias Google keeps pointed at a current Flash model; pinned versions get retired (2.0 and 2.5 return 404 since 2026).
  gemini: "gemini-flash-latest",
  mock: "sitare-mock-v1",
};
