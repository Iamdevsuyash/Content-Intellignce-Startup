/**
 * Provider-agnostic image generation contracts.
 *
 * Image providers are separate from LLM providers (`../types.ts`): a deployment can use Gemini
 * for text and Cloudflare for images. To add a provider (e.g. Gemini or OpenAI):
 *   1. add its name to `ImageProviderName` / `IMAGE_PROVIDER_NAMES` and a default model,
 *   2. implement `ImageProvider` in `providers/<name>.ts`,
 *   3. register it in `generate.ts` and teach `config.ts` where its credentials live.
 */
import type { ImageMimeType } from "@/lib/assets/image-info";

export type ImageProviderName = "cloudflare" | "huggingface" | "mock";
export const IMAGE_PROVIDER_NAMES: ImageProviderName[] = ["cloudflare", "huggingface", "mock"];

export interface ImageGenerationRequest {
  /** Full prompt. Brand context is already injected by the caller; providers never add text. */
  prompt: string;
  /** Desired output size. Providers may round or ignore it; the result reports the real size. */
  width: number;
  height: number;
  seed?: number;
  /** Hex colours. Only the mock uses them; real providers get colours through the prompt. */
  palette?: string[];
  /** Logical task name, used for logging. */
  task: string;
  signal?: AbortSignal;
}

export interface GeneratedImage {
  bytes: Uint8Array;
  mimeType: ImageMimeType;
  width: number;
  height: number;
  provider: ImageProviderName;
  model: string;
  /** True when the image came from the offline mock. */
  mock: boolean;
  latencyMs: number;
  /** List-price estimate in USD (free-tier usage is still reported at paid rates). */
  costUsd?: number;
  /** Present when a real provider was attempted but the mock was used instead. */
  fallbackReason?: string;
}

export interface ImageProvider {
  readonly name: ImageProviderName;
  generate(req: ImageGenerationRequest, cfg: ResolvedImageProviderConfig): Promise<GeneratedImage>;
}

export interface ResolvedImageProviderConfig {
  provider: ImageProviderName;
  model: string;
  apiKey?: string;
  /** Cloudflare account id (part of the Workers AI URL). */
  accountId?: string;
  /** Cloudflare: AI Gateway URL. Hugging Face: Space id or URL. */
  baseUrl?: string;
  source: "env" | "default";
}

export class ImageProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: ImageProviderName,
    public readonly status?: number,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "ImageProviderError";
  }
}

export const DEFAULT_IMAGE_MODELS: Record<ImageProviderName, string> = {
  cloudflare: "@cf/black-forest-labs/flux-2-klein-4b",
  huggingface: "black-forest-labs/FLUX.1-schnell",
  mock: "sitare-mock-gradient-v1",
};
