import { readImageInfo } from "@/lib/assets/image-info";
import { errorMessage } from "@/lib/errors";
import { ImageProviderError, type GeneratedImage, type ImageGenerationRequest, type ImageProvider, type ResolvedImageProviderConfig } from "../types";

/**
 * Cloudflare Workers AI text-to-image via the REST API (fetch, no SDK).
 *
 * - FLUX.2 [klein] models take multipart form data and honour width/height (fixed 4 steps).
 * - FLUX.1 [schnell] takes JSON, ignores size (1024×1024) and accepts `steps` ≤ 8.
 * The free plan includes 10,000 neurons/day; see docs/research/GENERATION_TOOLING.md.
 */

const MIN_SIDE = 256;
const MAX_SIDE = 1920;
const MAX_PROMPT = 2048;
const SCHNELL_STEPS = 4;

function isSchnell(model: string) {
  return model.includes("flux-1-schnell");
}

/** Scale into the supported range (keeping aspect ratio) and round to multiples of 16. */
export function fitCloudflareSize(width: number, height: number) {
  let scale = 1;
  if (Math.max(width, height) > MAX_SIDE) scale = MAX_SIDE / Math.max(width, height);
  if (Math.min(width, height) * scale < MIN_SIDE) scale = MIN_SIDE / Math.min(width, height);
  const round = (v: number) => Math.min(MAX_SIDE, Math.max(MIN_SIDE, Math.round((v * scale) / 16) * 16));
  return { width: round(width), height: round(height) };
}

/** List price in USD (Workers AI pricing, 2026-10). Undefined for models we have no price for. */
export function estimateCloudflareCost(model: string, width: number, height: number): number | undefined {
  const tiles = Math.ceil(width / 512) * Math.ceil(height / 512);
  if (isSchnell(model)) return tiles * 0.0000528 + SCHNELL_STEPS * 0.0001056;
  if (model.includes("flux-2-klein-4b")) return tiles * 0.000287;
  if (model.includes("flux-2-klein-9b")) return 0.015 + Math.max(0, (width * height) / 1_000_000 - 1) * 0.002;
  return undefined;
}

export const cloudflareImageProvider: ImageProvider = {
  name: "cloudflare",
  async generate(req: ImageGenerationRequest, cfg: ResolvedImageProviderConfig): Promise<GeneratedImage> {
    if (!cfg.apiKey || !cfg.accountId) {
      throw new ImageProviderError("Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN", "cloudflare", 401);
    }
    const started = Date.now();
    const prompt = req.prompt.slice(0, MAX_PROMPT);
    const base = cfg.baseUrl ?? `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/ai/run`;
    const headers: Record<string, string> = { authorization: `Bearer ${cfg.apiKey}` };

    let body: BodyInit;
    if (isSchnell(cfg.model)) {
      headers["content-type"] = "application/json";
      body = JSON.stringify({ prompt, steps: SCHNELL_STEPS });
    } else {
      const size = fitCloudflareSize(req.width, req.height);
      const form = new FormData();
      form.set("prompt", prompt);
      form.set("width", String(size.width));
      form.set("height", String(size.height));
      body = form; // fetch sets the multipart boundary
    }

    let res: Response;
    try {
      res = await fetch(`${base}/${cfg.model}`, { method: "POST", headers, body, signal: req.signal });
    } catch (err) {
      const reason = errorMessage(err);
      throw new ImageProviderError(`Cloudflare request failed: ${reason}`, "cloudflare", undefined, true);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new ImageProviderError(`Cloudflare ${res.status}: ${text.slice(0, 300)}`, "cloudflare", res.status, res.status === 429 || res.status >= 500);
    }

    const data = (await res.json()) as { result?: { image?: string }; image?: string };
    const b64 = data.result?.image ?? data.image;
    if (!b64) throw new ImageProviderError("Cloudflare response contained no image", "cloudflare", res.status, true);
    const bytes = new Uint8Array(Buffer.from(b64, "base64"));
    const info = readImageInfo(bytes);
    if (!info) throw new ImageProviderError("Cloudflare returned an unrecognised image format", "cloudflare", res.status, true);

    return {
      bytes,
      mimeType: info.mimeType,
      width: info.width,
      height: info.height,
      provider: "cloudflare",
      model: cfg.model,
      mock: false,
      latencyMs: Date.now() - started,
      costUsd: estimateCloudflareCost(cfg.model, info.width, info.height),
    };
  },
};
