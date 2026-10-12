/**
 * Text-to-speech contracts. Callers ask for a line in a tone; each provider maps the tone to one of
 * its own voices, so nothing outside a provider knows voice names.
 */
import type { PcmAudio } from "@/lib/audio/wav";
import type { Tone } from "@/lib/types";

export type SpeechProviderName = "gemini";

export interface SpeechRequest {
  /** Exactly what is said. Never instructions: TTS models read them aloud. */
  text: string;
  /** Brand tone; the provider picks a voice that suits it. */
  tone?: Tone;
  /** A specific voice (a brand's choice); beats the `TTS_VOICE` default and the tone mapping. */
  voice?: string;
  /** Logical task name for logs. */
  task: string;
  signal?: AbortSignal;
}

export interface SpeechClip {
  audio: PcmAudio;
  provider: SpeechProviderName;
  model: string;
  voice: string;
  latencyMs: number;
  costUsd?: number;
}

export interface ResolvedSpeechConfig {
  provider: SpeechProviderName;
  /** Models to try, best first (a quota-exhausted or retired model hands over to the next). */
  models: string[];
  /** Every key; each call takes one with room in its rate budget. */
  apiKeys: string[];
  baseUrl?: string;
  /** Overrides the tone-based voice (`TTS_VOICE`); a request's own voice still wins. */
  voice?: string;
}

/** One call: a single model and key chosen by `synthesizeSpeech`. */
export interface SpeechCallConfig {
  model: string;
  apiKey: string;
  baseUrl?: string;
  voice?: string;
}

export interface SpeechProvider {
  readonly name: SpeechProviderName;
  synthesize(req: SpeechRequest, cfg: SpeechCallConfig): Promise<SpeechClip>;
}

export class SpeechProviderError extends Error {
  constructor(
    message: string,
    readonly provider: SpeechProviderName,
    readonly status?: number,
    readonly retryable = false,
    /** For a 429: whether a daily quota ran out, and when to try again. */
    readonly rateLimit?: { daily: boolean; retryAfterMs?: number },
  ) {
    super(message);
    this.name = "SpeechProviderError";
  }
}
