/**
 * Voiceover for a short video, spoken by the configured TTS provider (`@/lib/ai/speech`) during
 * composition, because scene timing follows the narration and changed words need new audio anyway.
 *
 * All or nothing: if any line cannot be spoken the video stays silent (a voice that drops out half
 * way sounds broken), and the reason is reported by quality check.
 */
import { resolveSpeechConfig, synthesizeSpeech, type SpeechClip } from "@/lib/ai/speech";
import { trimSilence } from "@/lib/audio/wav";
import { errorMessage } from "@/lib/errors";
import type { Tone } from "@/lib/types";
import { mapWithConcurrency } from "../concurrency";

/** Lines spoken at once; TTS calls take ~10 s each (and are paced by the rate budget in `@/lib/ai/quota`). */
const SPEECH_CONCURRENCY = 3;

export type VoiceoverResult = { clips: SpeechClip[] } | { error: string } | null;

/** One clip per line, trimmed of the silence TTS adds; null when no TTS provider is configured. */
/** `voice` is the brand's chosen voice; empty falls back to `TTS_VOICE`, then to a voice for the tone. */
export async function speakVoiceover(lines: string[], tone: Tone, voice?: string): Promise<VoiceoverResult> {
  const cfg = resolveSpeechConfig();
  if (!cfg) return null;
  try {
    const clips = await mapWithConcurrency(lines, SPEECH_CONCURRENCY, (text) => synthesizeSpeech({ text, tone, voice: voice || undefined, task: "pipeline.voiceover" }, cfg));
    return { clips: clips.map((c) => ({ ...c, audio: trimSilence(c.audio) })) };
  } catch (err) {
    const reason = errorMessage(err);
    console.warn(`[sitare/speech] voiceover skipped, the video stays silent: ${reason}`);
    return { error: reason };
  }
}
