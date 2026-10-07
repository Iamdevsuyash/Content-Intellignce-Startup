import { readImageInfo } from "@/lib/assets/image-info";
import { ImageProviderError, type GeneratedImage, type ImageGenerationRequest, type ImageProvider, type ResolvedImageProviderConfig } from "../types";

/**
 * Hugging Face Space text-to-image via the Gradio HTTP API (fetch, no SDK). Default Space:
 * `black-forest-labs/FLUX.1-schnell` (Apache 2.0), which runs on ZeroGPU and works without a
 * token within a small anonymous quota; HF_TOKEN raises the quota.
 *
 *   POST {space}/gradio_api/call/{fn}  {data:[prompt, seed, randomize, width, height, steps]}
 *   GET  {space}/gradio_api/call/{fn}/{event_id}  → server-sent events, `event: complete` has the file
 *
 * Spaces return WebP; `generateImage` converts it for the composer.
 */

const MAX_SIDE = 1280;
const MIN_SIDE = 256;
const STEPS = 4;
const MAX_PROMPT = 1500;

/** Space id → https://owner-name.hf.space */
export function spaceUrl(space: string) {
  if (/^https?:\/\//.test(space)) return space.replace(/\/+$/, "");
  return `https://${space.toLowerCase().replace(/[/._]/g, "-")}.hf.space`;
}

/** Keep aspect ratio, cap the long side, round to multiples of 32 (FLUX latent grid). */
export function fitSpaceSize(width: number, height: number) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const round = (v: number) => Math.max(MIN_SIDE, Math.round((v * scale) / 32) * 32);
  return { width: round(width), height: round(height) };
}

/** Parses the Gradio SSE stream; returns the `complete` payload or throws the `error` message. */
export function parseGradioEvents(text: string): unknown[] {
  const events = text.split(/\n\n+/).map((block) => ({
    event: block.match(/^event:\s*(.+)$/m)?.[1]?.trim(),
    data: block.match(/^data:\s*([\s\S]*)$/m)?.[1]?.trim(),
  }));
  const done = events.find((e) => e.event === "complete");
  if (done?.data) return JSON.parse(done.data) as unknown[];
  const error = events.find((e) => e.event === "error");
  if (!error) throw new ImageProviderError("Hugging Face Space closed the stream without a result", "huggingface", undefined, true);
  // The /call API hides the reason (`data: null`); on ZeroGPU Spaces it is almost always the
  // per-user GPU quota, which a free HF_TOKEN raises. Retrying immediately does not help.
  const msg =
    error.data && error.data !== "null"
      ? error.data
      : "the Space refused the job (usually the anonymous ZeroGPU quota is used up — set HF_TOKEN, or use IMAGE_PROVIDER=cloudflare)";
  throw new ImageProviderError(`Hugging Face Space error: ${msg.slice(0, 300)}`, "huggingface", undefined, /queue|busy|timeout/i.test(msg));
}

export const huggingfaceImageProvider: ImageProvider = {
  name: "huggingface",
  async generate(req: ImageGenerationRequest, cfg: ResolvedImageProviderConfig): Promise<GeneratedImage> {
    const started = Date.now();
    const base = spaceUrl(cfg.baseUrl ?? "black-forest-labs/FLUX.1-schnell");
    const fn = "infer";
    const size = fitSpaceSize(req.width, req.height);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;

    const call = async <T>(p: Promise<Response>, what: string): Promise<T> => {
      let res: Response;
      try {
        res = await p;
      } catch (err) {
        throw new ImageProviderError(`Hugging Face ${what} failed: ${err instanceof Error ? err.message : String(err)}`, "huggingface", undefined, true);
      }
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new ImageProviderError(`Hugging Face ${what} ${res.status}: ${body.slice(0, 200)}`, "huggingface", res.status, res.status === 429 || res.status >= 500);
      }
      return (what === "result" ? res.text() : what === "download" ? res.arrayBuffer() : res.json()) as Promise<T>;
    };

    const seed = req.seed ?? 0;
    const { event_id } = await call<{ event_id: string }>(
      fetch(`${base}/gradio_api/call/${fn}`, {
        method: "POST",
        headers,
        body: JSON.stringify({ data: [req.prompt.slice(0, MAX_PROMPT), seed, req.seed === undefined, size.width, size.height, STEPS] }),
        signal: req.signal,
      }),
      "submit",
    );
    const stream = await call<string>(fetch(`${base}/gradio_api/call/${fn}/${event_id}`, { headers, signal: req.signal }), "result");
    const [file] = parseGradioEvents(stream) as [{ url?: string; path?: string } | string];
    const url = typeof file === "string" ? file : (file?.url ?? (file?.path ? `${base}/gradio_api/file=${file.path}` : undefined));
    if (!url) throw new ImageProviderError("Hugging Face Space returned no file", "huggingface", undefined, true);

    const bytes = new Uint8Array(await call<ArrayBuffer>(fetch(url, { headers: cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}, signal: req.signal }), "download"));
    const info = readImageInfo(bytes);
    if (!info) throw new ImageProviderError("Hugging Face Space returned an unrecognised image format", "huggingface", undefined, true);
    return {
      bytes,
      mimeType: info.mimeType,
      width: info.width,
      height: info.height,
      provider: "huggingface",
      model: cfg.model,
      mock: false,
      latencyMs: Date.now() - started,
      costUsd: 0,
    };
  },
};
