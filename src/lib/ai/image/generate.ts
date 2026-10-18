import { errorMessage } from "@/lib/errors";
import { imageFallbackAllowed, resolveImageProviderConfig } from "./config";
import { cloudflareImageProvider } from "./providers/cloudflare";
import { huggingfaceImageProvider } from "./providers/huggingface";
import { mockImageProvider } from "./providers/mock";
import { ImageProviderError, type GeneratedImage, type ImageGenerationRequest, type ImageProvider, type ImageProviderName } from "./types";

const REGISTRY: Record<Exclude<ImageProviderName, "mock">, ImageProvider> = {
  cloudflare: cloudflareImageProvider,
  huggingface: huggingfaceImageProvider,
};

/**
 * The composer (Satori) reads PNG and JPEG only. Providers that return WebP are converted with
 * sharp (bundled with Next.js); without sharp the WebP is returned and the caller decides.
 */
export async function toComposerFormat(img: GeneratedImage): Promise<GeneratedImage> {
  if (img.mimeType !== "image/webp") return img;
  try {
    const sharp = (await import("sharp")).default;
    const png = await sharp(Buffer.from(img.bytes)).png().toBuffer();
    return { ...img, bytes: new Uint8Array(png), mimeType: "image/png" };
  } catch (err) {
    console.warn("[sitare/image] WebP conversion unavailable:", err instanceof Error ? err.message : err);
    return img;
  }
}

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
      return await toComposerFormat(await provider.generate({ ...req, signal }, cfg));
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
