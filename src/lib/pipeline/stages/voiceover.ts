/**
 * Voiceover for a short video, spoken by the configured TTS provider (`@/lib/ai/speech`) during
 * composition, because scene timing follows the narration and changed words need new audio anyway.
 *
 * All or nothing: if any line cannot be spoken the video stays silent (a voice that drops out half
 * way sounds broken), and the reason is reported by quality check.
 *
 * The voice only depends on the script, so the pipeline starts it while the pictures are drawn
 * (`prewarmVoiceover`). The spoken lines wait in storage (`VoiceCache`, one file per line, named by
 * a hash of what is said and by whom) until composition asks for the same lines, and are removed once it has them.
 */
import { createHash } from "node:crypto";
import { resolveSpeechConfig, synthesizeSpeech, type SpeechClip } from "@/lib/ai/speech";
import { encodeWav, parseWav, trimSilence } from "@/lib/audio/wav";
import { errorMessage } from "@/lib/errors";
import { getStorage } from "@/lib/storage";
import type { Tone } from "@/lib/types";
import { mapWithConcurrency } from "../concurrency";

/** Lines spoken at once; TTS calls take ~10 s each (and are paced by the rate budget in `@/lib/ai/quota`). */
const SPEECH_CONCURRENCY = 3;

export type VoiceoverResult = { clips: SpeechClip[] } | { error: string } | null;

/** Where spoken lines wait between the stage that made them and the one that uses them. */
export interface VoiceCache {
  /** Storage folder, e.g. the generation's own. */
  folder: string;
}

type ClipMeta = Pick<SpeechClip, "provider" | "model" | "voice" | "latencyMs" | "costUsd">;

/** One clip per line, trimmed of the silence TTS adds; null when no TTS provider is configured. */
/** `voice` is the brand's chosen voice; empty falls back to `TTS_VOICE`, then to a voice for the tone. */
export async function speakVoiceover(lines: string[], tone: Tone, voice?: string, cache?: VoiceCache): Promise<VoiceoverResult> {
  const cfg = resolveSpeechConfig();
  if (!cfg) return null;
  const keyOf = (text: string) => lineKey(text, tone, voice, cfg.voice, cfg.models[0]);
  try {
    const clips = await mapWithConcurrency(lines, SPEECH_CONCURRENCY, async (text): Promise<SpeechClip> => {
      const key = keyOf(text);
      const cached = cache ? await readCached(cache, key) : null;
      if (cached) return cached;
      const spoken = await synthesizeSpeech({ text, tone, voice: voice || undefined, task: "pipeline.voiceover" }, cfg);
      const clip = { ...spoken, audio: trimSilence(spoken.audio) };
      if (cache) await writeCached(cache, key, clip);
      return clip;
    });
    return { clips };
  } catch (err) {
    const reason = errorMessage(err);
    console.warn(`[sitare/speech] voiceover skipped, the video stays silent: ${reason}`);
    return { error: reason };
  }
}

/** Speak the lines now so a later `speakVoiceover` with the same cache finds them ready. Never throws. */
export async function prewarmVoiceover(lines: string[], tone: Tone, voice: string | undefined, cache: VoiceCache): Promise<void> {
  await speakVoiceover(lines, tone, voice, cache).catch(() => undefined);
}

/** Remove the lines' cached files once the video has them. Never throws. */
export async function clearVoiceCache(lines: string[], tone: Tone, voice: string | undefined, cache: VoiceCache): Promise<void> {
  const cfg = resolveSpeechConfig();
  if (!cfg) return;
  const storage = await getStorage();
  await Promise.all(
    lines.flatMap((text) => {
      const base = cachePath(cache, lineKey(text, tone, voice, cfg.voice, cfg.models[0]));
      return [storage.delete(`${base}.wav`), storage.delete(`${base}.json`)].map((p) => p.catch(() => undefined));
    }),
  );
}

/** What was said, in which tone, by which voice and model: anything else changing must not reuse a clip. */
export function lineKey(text: string, tone: Tone | undefined, voice: string | undefined, defaultVoice: string | undefined, model: string): string {
  return createHash("sha256").update(JSON.stringify([text, tone ?? "", voice ?? "", defaultVoice ?? "", model])).digest("hex").slice(0, 32);
}

const cachePath = (cache: VoiceCache, key: string) => `${cache.folder}/voice-${key}`;

async function readCached(cache: VoiceCache, key: string): Promise<SpeechClip | null> {
  try {
    const storage = await getStorage();
    const base = cachePath(cache, key);
    const [wav, meta] = await Promise.all([storage.get(`${base}.wav`), storage.get(`${base}.json`)]);
    if (!wav || !meta) return null;
    return { audio: parseWav(wav), ...(JSON.parse(new TextDecoder().decode(meta)) as ClipMeta) };
  } catch {
    return null;
  }
}

async function writeCached(cache: VoiceCache, key: string, clip: SpeechClip): Promise<void> {
  try {
    const storage = await getStorage();
    const base = cachePath(cache, key);
    const meta: ClipMeta = { provider: clip.provider, model: clip.model, voice: clip.voice, latencyMs: clip.latencyMs, costUsd: clip.costUsd };
    await storage.put(`${base}.wav`, encodeWav(clip.audio), "audio/wav");
    await storage.put(`${base}.json`, new TextEncoder().encode(JSON.stringify(meta)), "application/json");
  } catch (err) {
    console.warn("[sitare/speech] could not cache a spoken line", err);
  }
}
