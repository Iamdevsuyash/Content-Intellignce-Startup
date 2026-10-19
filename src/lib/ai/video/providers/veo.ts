/**
 * Google Veo through the Gemini API: image-to-video as a long-running operation. `predictLongRunning`
 * starts it, the operation is polled until it is done, and the finished MP4 is downloaded from the
 * returned URI. The request and response shapes follow Google's published REST reference and are
 * covered by stubbed-`fetch` tests only: they are not verified against a live key (a clip costs money).
 */
import { VideoClipProviderError, type ResolvedVideoClipConfig, type VideoClip, type VideoClipProvider, type VideoClipRequest } from "../types";

export const DEFAULT_VEO_MODEL = "veo-3.0-fast-generate-001";
/** Vendor-published list price per generated second (unverified here); override with `VIDEO_CLIP_USD_PER_SEC`. */
export const DEFAULT_VEO_USD_PER_SECOND = 0.15;
export const VEO_LICENCE = "Generated with Google Veo; usage rights follow the Google terms of the account that made it. Marked with SynthID.";
/** Veo makes 4, 6 or 8 second clips. */
const LENGTHS = [4, 6, 8];
const POLL_MS = 5_000;

/** The nearest length Veo can make, never shorter than asked for when it can avoid it. */
export function veoLength(wantedSec: number): number {
  return LENGTHS.find((s) => s >= wantedSec) ?? LENGTHS[LENGTHS.length - 1];
}

export function veoPrompt(motion: string): string {
  return `${motion.trim()} Smooth, natural, realistic movement from the first frame. Keep the subject, colours and framing of the starting picture. No text, captions, logos or watermarks, no sudden cuts, no speech.`;
}

export const veoVideoClipProvider: VideoClipProvider = {
  name: "veo",
  async generate(req: VideoClipRequest, cfg: ResolvedVideoClipConfig): Promise<VideoClip> {
    const started = Date.now();
    const base = (cfg.baseUrl ?? "https://generativelanguage.googleapis.com").replace(/\/$/, "");
    const headers = { "content-type": "application/json", "x-goog-api-key": cfg.apiKey };
    const seconds = veoLength(req.durationSec);

    const start = await fetch(`${base}/v1beta/models/${cfg.model}:predictLongRunning`, {
      method: "POST",
      headers,
      signal: req.signal,
      body: JSON.stringify({
        instances: [{ prompt: veoPrompt(req.motion), image: { bytesBase64Encoded: Buffer.from(req.image.bytes).toString("base64"), mimeType: req.image.mimeType } }],
        parameters: { aspectRatio: req.aspect, durationSeconds: seconds, personGeneration: "allow_adult" },
      }),
    });
    if (!start.ok) throw await failure(start, "start");
    const name = ((await start.json()) as { name?: string }).name;
    if (!name) throw new VideoClipProviderError("Veo did not return an operation to wait for", "veo", undefined, true);

    for (;;) {
      await sleep(cfg.pollMs ?? POLL_MS, req.signal);
      const poll = await fetch(`${base}/v1beta/${name}`, { headers, signal: req.signal });
      if (!poll.ok) throw await failure(poll, "poll");
      const op = (await poll.json()) as VeoOperation;
      if (!op.done) continue;
      if (op.error) throw new VideoClipProviderError(`Veo could not make the clip: ${String(op.error.message ?? "").slice(0, 200)}`, "veo");
      const sample = op.response?.generateVideoResponse;
      const uri = sample?.generatedSamples?.[0]?.video?.uri;
      // A clip refused by Veo's safety filters comes back done, with no sample and a reason.
      if (!uri) throw new VideoClipProviderError(`Veo returned no clip${sample?.raiMediaFilteredReasons?.[0] ? `: ${String(sample.raiMediaFilteredReasons[0]).slice(0, 200)}` : ""}`, "veo");
      const file = await fetch(uri, { headers: { "x-goog-api-key": cfg.apiKey }, signal: req.signal });
      if (!file.ok) throw await failure(file, "download");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length < 1000) throw new VideoClipProviderError("Veo returned an empty clip", "veo", undefined, true);
      return { bytes, mimeType: "video/mp4", durationSec: seconds, provider: "veo", model: cfg.model, latencyMs: Date.now() - started, costUsd: seconds * cfg.usdPerSecond, licence: VEO_LICENCE };
    }
  },
};

interface VeoOperation {
  done?: boolean;
  error?: { message?: string };
  response?: { generateVideoResponse?: { generatedSamples?: { video?: { uri?: string } }[]; raiMediaFilteredReasons?: string[] } };
}

async function failure(res: Response, step: string): Promise<VideoClipProviderError> {
  const body = await res.text().catch(() => "");
  let message = body.slice(0, 200);
  try {
    message = String((JSON.parse(body) as { error?: { message?: string } }).error?.message ?? message).slice(0, 200);
  } catch {
    // not JSON
  }
  return new VideoClipProviderError(`Veo ${step} ${res.status}: ${message}`, "veo", res.status, res.status === 429 || res.status >= 500);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });
}
