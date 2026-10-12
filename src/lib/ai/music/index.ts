/**
 * Sitare background-music layer: provider-agnostic, server-only. The video pipeline calls
 * `provideMusic`; it never talks to a music provider directly.
 *
 * `MUSIC_PROVIDER=elevenlabs|mock|none`. When unset, ElevenLabs is used if a key is configured
 * (`MUSIC_API_KEY`, else `ELEVENLABS_API_KEY`); otherwise videos have no music. `mock` is a local
 * synthesized pad for offline runs and tests, never chosen automatically.
 *
 * A generated track costs money and takes seconds, so tracks are cached in storage per provider,
 * model, tone and length bucket and reused by every video that needs the same feel.
 */
import "server-only";
import { encodeWav, parseWav, type PcmAudio } from "@/lib/audio/wav";
import { errorMessage } from "@/lib/errors";
import { getStorage } from "@/lib/storage";
import type { Tone } from "@/lib/types";
import { DEFAULT_ELEVENLABS_MUSIC_MODEL, ELEVENLABS_MUSIC_LICENCE, elevenLabsMusicProvider } from "./providers/elevenlabs";
import { MOCK_MUSIC_LICENCE, mockMusicProvider } from "./providers/mock";
import { MusicProviderError, type MusicClip, type MusicProvider, type MusicProviderName, type ResolvedMusicConfig } from "./types";

export * from "./types";
export { MUSIC_STYLES, musicPrompt } from "./providers/elevenlabs";

const REGISTRY: Record<MusicProviderName, MusicProvider> = { elevenlabs: elevenLabsMusicProvider, mock: mockMusicProvider };
/** Music takes a while to compose. */
const TIMEOUT_MS = 120_000;
const RETRY_DELAY_MS = 2_000;
/** Cached tracks come in these lengths, so a 23 s and a 27 s video share one 30 s track. */
const BUCKET_SEC = 10;
const MIN_BUCKET_SEC = 20;
const MAX_BUCKET_SEC = 60;

/** The configured music provider, or null when videos get no music. */
export function resolveMusicConfig(): ResolvedMusicConfig | null {
  const choice = (process.env.MUSIC_PROVIDER ?? "").trim().toLowerCase();
  if (choice === "none" || choice === "off") return null;
  if (choice === "mock") return { provider: "mock", model: "mock-pad", apiKey: "" };
  if (choice && choice !== "elevenlabs") return null;
  const apiKey = (process.env.MUSIC_API_KEY || process.env.ELEVENLABS_API_KEY || "").split(",")[0].trim();
  if (!apiKey) return null;
  return {
    provider: "elevenlabs",
    model: process.env.MUSIC_MODEL?.trim() || DEFAULT_ELEVENLABS_MUSIC_MODEL,
    apiKey,
    baseUrl: process.env.MUSIC_BASE_URL?.trim() || undefined,
  };
}

/** For UI and logs: whether videos can get music, and from what. Never includes keys. */
export function describeMusicConfig(): { enabled: boolean; provider: MusicProviderName | null; model: string | null } {
  const cfg = resolveMusicConfig();
  return { enabled: Boolean(cfg), provider: cfg?.provider ?? null, model: cfg?.model ?? null };
}

/** The track length to ask for: the video's length plus room for the voice to run long, in whole buckets. */
export function musicBucketSec(videoSec: number): number {
  const wanted = Math.ceil((videoSec * 1.3) / BUCKET_SEC) * BUCKET_SEC;
  return Math.min(MAX_BUCKET_SEC, Math.max(MIN_BUCKET_SEC, wanted));
}

export interface MusicBed {
  audio: PcmAudio;
  provider: MusicProviderName;
  model: string;
  tone: Tone;
  /** True when an earlier video's track was reused (no generation, no cost). */
  cached: boolean;
  costUsd: number;
  licence: string;
}

/**
 * A background track in `tone` for a video of about `videoSec` seconds. Throws when the provider is
 * off or fails; the caller decides what missing music means (the video stays without it).
 */
export async function provideMusic(tone: Tone, videoSec: number, cfg = resolveMusicConfig()): Promise<MusicBed> {
  if (!cfg) throw new MusicProviderError("No music provider is configured", "elevenlabs");
  const seconds = musicBucketSec(videoSec);
  const key = `_music/${cfg.provider}-${cfg.model.replace(/[^A-Za-z0-9_-]/g, "_")}/${tone}-${seconds}s.wav`;
  const storage = await getStorage();
  const stored = await storage.get(key).catch(() => null);
  if (stored) {
    try {
      return { audio: parseWav(stored), provider: cfg.provider, model: cfg.model, tone, cached: true, costUsd: 0, licence: licenceOf(cfg.provider) };
    } catch {
      // A damaged cache entry is replaced below.
    }
  }

  const clip = await generateWithRetry(cfg, tone, seconds);
  // A failure to cache must not lose a track that was just paid for.
  await storage.put(key, encodeWav(clip.audio), "audio/wav").catch((err) => console.warn(`[sitare/music] could not cache the track: ${errorMessage(err)}`));
  return { audio: clip.audio, provider: clip.provider, model: clip.model, tone, cached: false, costUsd: clip.costUsd, licence: clip.licence };
}

async function generateWithRetry(cfg: ResolvedMusicConfig, tone: Tone, durationSec: number): Promise<MusicClip> {
  const provider = REGISTRY[cfg.provider];
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      return await provider.generate({ tone, durationSec, task: "pipeline.music", signal: timeout }, cfg);
    } catch (err) {
      lastError = timeout.aborted ? new MusicProviderError(`${cfg.provider} music did not answer within ${TIMEOUT_MS / 1000} s`, cfg.provider, undefined, true) : err;
      const retryable = lastError instanceof MusicProviderError ? lastError.retryable : true; // a network failure
      if (!retryable) break;
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(errorMessage(lastError));
}

function licenceOf(provider: MusicProviderName): string {
  return provider === "mock" ? MOCK_MUSIC_LICENCE : ELEVENLABS_MUSIC_LICENCE;
}
