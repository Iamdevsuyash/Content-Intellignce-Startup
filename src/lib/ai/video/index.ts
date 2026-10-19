/**
 * Sitare AI video-clip layer: provider-agnostic, server-only. The pipeline calls `provideHeroClip`;
 * it never talks to a clip provider directly.
 *
 * A clip costs real money (about $0.50), so unlike music it is never switched on by a key alone:
 * `VIDEO_CLIP_PROVIDER=veo|mock` must name a provider (`none` or unset: no clips), and each request has
 * to ask for it. `veo` uses `VIDEO_CLIP_API_KEY`, else `GEMINI_API_KEY`/`GOOGLE_API_KEY`. `mock` is a local
 * push-in over the still for offline runs and tests.
 */
import "server-only";
import { errorMessage } from "@/lib/errors";
import { DEFAULT_VEO_MODEL, DEFAULT_VEO_USD_PER_SECOND, VEO_LICENCE, veoVideoClipProvider } from "./providers/veo";
import { MOCK_CLIP_LICENCE, mockVideoClipProvider } from "./providers/mock";
import { VideoClipProviderError, type ResolvedVideoClipConfig, type VideoClip, type VideoClipProvider, type VideoClipProviderName, type VideoClipRequest } from "./types";

export * from "./types";
export { veoLength, veoPrompt } from "./providers/veo";

const REGISTRY: Record<VideoClipProviderName, VideoClipProvider> = { veo: veoVideoClipProvider, mock: mockVideoClipProvider };
/** A clip takes a minute or two to make. */
const TIMEOUT_MS = 240_000;
/** Longest a hero clip is asked to be: it is one shot, not the video. */
export const MAX_HERO_CLIP_SEC = 6;

/** The configured clip provider, or null when videos get no AI clips. */
export function resolveVideoClipConfig(): ResolvedVideoClipConfig | null {
  const choice = (process.env.VIDEO_CLIP_PROVIDER ?? "").trim().toLowerCase();
  if (choice === "mock") return { provider: "mock", model: "mock-push-in", apiKey: "", usdPerSecond: 0 };
  if (choice !== "veo") return null;
  const apiKey = (process.env.VIDEO_CLIP_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").split(",")[0].trim();
  if (!apiKey) return null;
  const price = Number(process.env.VIDEO_CLIP_USD_PER_SEC);
  return {
    provider: "veo",
    model: process.env.VIDEO_CLIP_MODEL?.trim() || DEFAULT_VEO_MODEL,
    apiKey,
    baseUrl: process.env.VIDEO_CLIP_BASE_URL?.trim() || undefined,
    usdPerSecond: Number.isFinite(price) && price >= 0 && process.env.VIDEO_CLIP_USD_PER_SEC?.trim() ? price : DEFAULT_VEO_USD_PER_SECOND,
  };
}

/** For UI and logs: whether videos can get an AI clip, and from what. Never includes keys. */
export function describeVideoClipConfig(): { enabled: boolean; provider: VideoClipProviderName | null; model: string | null } {
  const cfg = resolveVideoClipConfig();
  return { enabled: Boolean(cfg), provider: cfg?.provider ?? null, model: cfg?.model ?? null };
}

/**
 * One clip that brings `request.image` to life. Throws when the provider is off or fails; the caller
 * decides what a missing clip means (the scene keeps its still).
 */
export async function provideHeroClip(request: Omit<VideoClipRequest, "task" | "signal">, cfg = resolveVideoClipConfig()): Promise<VideoClip> {
  if (!cfg) throw new VideoClipProviderError("No video-clip provider is configured", "veo");
  const provider = REGISTRY[cfg.provider];
  const durationSec = Math.min(MAX_HERO_CLIP_SEC, Math.max(1, request.durationSec));
  // One attempt only: a clip is paid for once it is started, and a retry would start (and bill) another.
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    return await provider.generate({ ...request, durationSec, task: "pipeline.hero_clip", signal: timeout }, cfg);
  } catch (err) {
    if (timeout.aborted) throw new VideoClipProviderError(`${cfg.provider} did not answer within ${TIMEOUT_MS / 1000} s`, cfg.provider, undefined, true);
    throw err instanceof Error ? err : new Error(errorMessage(err));
  }
}

export function clipLicence(provider: VideoClipProviderName): string {
  return provider === "mock" ? MOCK_CLIP_LICENCE : VEO_LICENCE;
}
