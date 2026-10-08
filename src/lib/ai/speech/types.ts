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
  model: string;
  apiKey: string;
  baseUrl?: string;
  /** Overrides the tone-based voice (`TTS_VOICE`). */
  voice?: string;
}

export interface SpeechProvider {
  readonly name: SpeechProviderName;
  synthesize(req: SpeechRequest, cfg: ResolvedSpeechConfig): Promise<SpeechClip>;
}

export class SpeechProviderError extends Error {
  constructor(
    message: string,
    readonly provider: SpeechProviderName,
    readonly status?: number,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "SpeechProviderError";
  }
}
