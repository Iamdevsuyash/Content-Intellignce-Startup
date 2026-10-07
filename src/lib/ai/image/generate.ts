import { errorMessage } from "@/lib/errors";
import { imageFallbackAllowed, resolveImageProviderConfig } from "./config";
import { cloudflareImageProvider } from "./providers/cloudflare";
import { mockImageProvider } from "./providers/mock";
import { ImageProviderError, type GeneratedImage, type ImageGenerationRequest, type ImageProvider, type ImageProviderName } from "./types";

const REGISTRY: Record<Exclude<ImageProviderName, "mock">, ImageProvider> = {
  cloudflare: cloudflareImageProvider,
};

export interface GenerateImageOptions {
  /** Attempts on retryable errors (rate limits, 5xx, timeouts) before giving up (default 2). */
  attempts?: number;
  /** Per-attempt timeout in ms (default 60 s). */
  timeoutMs?: number;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Generate one image with the configured provider. Retries retryable failures, then falls back
 * to the offline mock unless `IMAGE_FALLBACK_TO_MOCK` (or `AI_FALLBACK_TO_MOCK`) is `false`.
 */
export async function generateImage(req: ImageGenerationRequest, opts: GenerateImageOptions = {}): Promise<GeneratedImage> {
  const cfg = resolveImageProviderConfig();
  if (cfg.provider === "mock") return mockImageProvider.generate(req, cfg);

  const provider = REGISTRY[cfg.provider];
  const attempts = Math.max(1, opts.attempts ?? 2);
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const started = Date.now();
  let lastError: unknown;

  for (let i = 0; i < attempts; i++) {
    if (i > 0) await wait(1_000 * i);
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
    try {
      return await provider.generate({ ...req, signal }, cfg);
    } catch (err) {
      lastError = err;
      if (req.signal?.aborted) break;
      const retryable = err instanceof ImageProviderError ? err.retryable : true;
      if (!retryable) break;
    }
  }

  const reason = errorMessage(lastError);
  if (!imageFallbackAllowed()) throw lastError instanceof Error ? lastError : new Error(reason);
  console.warn(`[sitare/image] ${req.task} fell back to mock: ${reason}`);
  const mock = await mockImageProvider.generate(req, cfg);
  return { ...mock, latencyMs: Date.now() - started, fallbackReason: reason };
}
