/**
 * AI video-clip contracts. A caller hands over a finished still and a short description of how it
 * should move; each provider turns that into its own request, so nothing outside a provider knows
 * prompts, models, polling or file formats. A clip is an optional extra on one hero scene: without a
 * provider, or when one fails, the scene simply keeps its still picture and camera motion.
 */

export type VideoClipProviderName = "veo" | "mock";

export interface VideoClipRequest {
  /** The still the clip starts from (the scene's finished background). */
  image: { bytes: Uint8Array; mimeType: "image/jpeg" | "image/png" };
  /** What should move and how, in plain words. Providers add their own safety and style wording. */
  motion: string;
  /** Seconds wanted; providers round to what they can make. */
  durationSec: number;
  /** Frame shape of the clip. */
  aspect: "9:16" | "16:9" | "1:1";
  /** Logical task name for logs. */
  task: string;
  signal?: AbortSignal;
}

export interface VideoClip {
  /** An MP4 with no sound track that matters (the video's own audio is never taken from a clip). */
  bytes: Uint8Array;
  mimeType: "video/mp4";
  durationSec: number;
  provider: VideoClipProviderName;
  model: string;
  latencyMs: number;
  costUsd: number;
  /** Where the usage rights come from: shown with the video so the business knows what it may do. */
  licence: string;
}

export interface ResolvedVideoClipConfig {
  provider: VideoClipProviderName;
  model: string;
  apiKey: string;
  baseUrl?: string;
  /** What a second of clip costs, for cost tracking only (list prices change; check the vendor). */
  usdPerSecond: number;
  /** How often a long-running request is checked, ms (tests make it short). */
  pollMs?: number;
}

export interface VideoClipProvider {
  readonly name: VideoClipProviderName;
  generate(req: VideoClipRequest, cfg: ResolvedVideoClipConfig): Promise<VideoClip>;
}

export class VideoClipProviderError extends Error {
  constructor(
    message: string,
    readonly provider: VideoClipProviderName,
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "VideoClipProviderError";
  }
}
