/**
 * Offline stand-in: a soft, deterministic chord pad (no network, no key). Used by tests and for
 * trying the pipeline without a music provider; it is never picked unless `MUSIC_PROVIDER=mock`.
 */
import type { Tone } from "@/lib/types";
import type { MusicClip, MusicProvider, MusicRequest } from "../types";

export const MOCK_MUSIC_LICENCE = "Synthesized locally; no third-party rights.";
const RATE = 24000;
/** Root note (Hz) per tone: brighter tones sit higher. */
const ROOTS: Record<Tone, number> = { professional: 196, friendly: 220, educational: 247, witty: 262, inspiring: 233, urgent: 175 };

export const mockMusicProvider: MusicProvider = {
  name: "mock",
  async generate(req: MusicRequest): Promise<MusicClip> {
    const root = ROOTS[req.tone];
    const total = Math.round(req.durationSec * RATE);
    const samples = new Int16Array(total);
    const chord = [1, 1.25, 1.5]; // a major triad
    for (let i = 0; i < total; i++) {
      const t = i / RATE;
      const swell = 0.7 + 0.3 * Math.sin((2 * Math.PI * t) / 6);
      let v = 0;
      for (const ratio of chord) v += Math.sin(2 * Math.PI * root * ratio * t);
      samples[i] = Math.round((v / chord.length) * swell * 9000);
    }
    return { audio: { samples, sampleRate: RATE }, provider: "mock", model: "mock-pad", latencyMs: 0, costUsd: 0, licence: MOCK_MUSIC_LICENCE };
  },
};
