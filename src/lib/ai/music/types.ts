/**
 * Background-music contracts. Callers ask for an instrumental bed in a brand tone and a length;
 * each provider turns the tone into its own prompt, so nothing outside a provider knows prompts,
 * models or formats. Music is optional: without a provider a video simply has none.
 */
import type { PcmAudio } from "@/lib/audio/wav";
import type { Tone } from "@/lib/types";

export type MusicProviderName = "elevenlabs" | "mock";

export interface MusicRequest {
  /** Brand tone; the provider picks a style that suits it. */
  tone: Tone;
  /** How long a track to make (providers may round). */
  durationSec: number;
  /** Logical task name for logs. */
  task: string;
  signal?: AbortSignal;
}

export interface MusicClip {
  /** Mono 16-bit PCM. */
  audio: PcmAudio;
  provider: MusicProviderName;
  model: string;
  latencyMs: number;
  costUsd: number;
  /** Where the usage rights come from: shown with the video so the business knows what it may do. */
  licence: string;
}

export interface ResolvedMusicConfig {
  provider: MusicProviderName;
  model: string;
  apiKey: string;
  baseUrl?: string;
}

export interface MusicProvider {
  readonly name: MusicProviderName;
  generate(req: MusicRequest, cfg: ResolvedMusicConfig): Promise<MusicClip>;
}

export class MusicProviderError extends Error {
  constructor(
    message: string,
    readonly provider: MusicProviderName,
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "MusicProviderError";
  }
}
