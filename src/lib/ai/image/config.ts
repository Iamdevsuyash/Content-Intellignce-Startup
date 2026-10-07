import { DEFAULT_IMAGE_MODELS, IMAGE_PROVIDER_NAMES, type ImageProviderName, type ResolvedImageProviderConfig } from "./types";

function isImageProviderName(v: unknown): v is ImageProviderName {
  return typeof v === "string" && (IMAGE_PROVIDER_NAMES as string[]).includes(v);
}

/** Whether the provider's credentials are present in the environment. */
function isConfigured(provider: ImageProviderName): boolean {
  switch (provider) {
    case "cloudflare":
      return Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN);
    case "huggingface":
      // Works anonymously within a small quota, but is only auto-selected with a token.
      return Boolean(process.env.HF_TOKEN);
    case "mock":
      return true;
  }
}

/** `IMAGE_PROVIDER` if set, otherwise the first provider with credentials, otherwise mock. */
export function autoDetectImageProvider(): ImageProviderName {
  const preferred = process.env.IMAGE_PROVIDER;
  if (isImageProviderName(preferred)) return preferred;
  for (const p of IMAGE_PROVIDER_NAMES) if (p !== "mock" && isConfigured(p)) return p;
  return "mock";
}

export function resolveImageProviderConfig(): ResolvedImageProviderConfig {
  const provider = autoDetectImageProvider();
  const model = process.env.IMAGE_MODEL || DEFAULT_IMAGE_MODELS[provider];
  const source = process.env.IMAGE_PROVIDER ? "env" : "default";
  switch (provider) {
    case "cloudflare":
      return {
        provider,
        model,
        apiKey: process.env.CLOUDFLARE_API_TOKEN || undefined,
        accountId: process.env.CLOUDFLARE_ACCOUNT_ID || undefined,
        baseUrl: process.env.CLOUDFLARE_AI_BASE_URL || undefined,
        source,
      };
    case "huggingface": {
      const space = process.env.HF_IMAGE_SPACE || process.env.IMAGE_MODEL || DEFAULT_IMAGE_MODELS.huggingface;
      return { provider, model: space, apiKey: process.env.HF_TOKEN || undefined, baseUrl: space, source };
    }
    case "mock":
      return { provider, model: DEFAULT_IMAGE_MODELS.mock, source };
  }
}

/** Defaults to the LLM setting so one switch controls both. */
export function imageFallbackAllowed(): boolean {
  const v = process.env.IMAGE_FALLBACK_TO_MOCK ?? process.env.AI_FALLBACK_TO_MOCK;
  return v !== "false";
}

/** Key-free description of the active image configuration. */
export function describeImageConfig() {
  const cfg = resolveImageProviderConfig();
  return {
    provider: cfg.provider,
    model: cfg.model,
    source: cfg.source,
    hasKey: cfg.provider === "mock" ? false : isConfigured(cfg.provider) || cfg.provider === "huggingface",
    mockFallback: imageFallbackAllowed(),
  };
}
