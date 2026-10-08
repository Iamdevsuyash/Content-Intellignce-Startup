/**
 * Voiceover for a short video, spoken by the configured TTS provider (`@/lib/ai/speech`) during
 * composition, because scene timing follows the narration and changed words need new audio anyway.
 *
 * All or nothing: if any line cannot be spoken the video stays silent (a voice that drops out half
 * way sounds broken), and the reason is reported by quality check.
 */
import { SpeechProviderError, resolveSpeechConfig, synthesizeSpeech, type SpeechClip } from "@/lib/ai/speech";
import { trimSilence } from "@/lib/audio/wav";
import { errorMessage } from "@/lib/errors";
import type { Tone } from "@/lib/types";
import { mapWithConcurrency } from "../concurrency";

/** Lines spoken at once; TTS calls take ~10 s each. */
const SPEECH_CONCURRENCY = 3;
/** After a rate-limit or quota error, videos skip the voice this long instead of failing 4–6 calls each. */
const QUOTA_PAUSE_MS = 15 * 60_000;
let pausedUntil = 0;

/** Clears the quota pause (tests). */
export function resetVoiceoverPause() {
  pausedUntil = 0;
}

export type VoiceoverResult = { clips: SpeechClip[] } | { error: string } | null;

/** One clip per line, trimmed of the silence TTS adds; null when no TTS provider is configured. */
export async function speakVoiceover(lines: string[], tone: Tone): Promise<VoiceoverResult> {
  const cfg = resolveSpeechConfig();
  if (!cfg) return null;
  if (Date.now() < pausedUntil) {
    return { error: `the text-to-speech quota was used up; voiceovers resume after ${new Date(pausedUntil).toISOString().slice(11, 16)} UTC` };
  }
  try {
    const clips = await mapWithConcurrency(lines, SPEECH_CONCURRENCY, (text) => synthesizeSpeech({ text, tone, task: "pipeline.voiceover" }, cfg));
    return { clips: clips.map((c) => ({ ...c, audio: trimSilence(c.audio) })) };
  } catch (err) {
    if (err instanceof SpeechProviderError && err.status === 429) pausedUntil = Date.now() + QUOTA_PAUSE_MS;
    const reason = errorMessage(err);
    console.warn(`[sitare/speech] voiceover skipped, the video stays silent: ${reason}`);
    return { error: reason };
  }
}
