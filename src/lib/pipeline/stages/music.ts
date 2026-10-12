/**
 * Background music for a short video, from the configured music provider (`@/lib/ai/music`),
 * fetched during composition alongside the voiceover.
 *
 * Music is a nicety, never a reason to fail a video: if the provider is off or errors, the video
 * is made without it and quality check says why.
 */
import { provideMusic, resolveMusicConfig, type MusicBed } from "@/lib/ai/music";
import { errorMessage } from "@/lib/errors";
import type { Tone } from "@/lib/types";

export type MusicResult = { bed: MusicBed } | { error: string } | null;

/** The music bed for a video of about `videoSec` seconds; null when no music provider is configured. */
export async function prepareMusic(tone: Tone, videoSec: number): Promise<MusicResult> {
  const cfg = resolveMusicConfig();
  if (!cfg) return null;
  try {
    return { bed: await provideMusic(tone, videoSec, cfg) };
  } catch (err) {
    const reason = errorMessage(err);
    console.warn(`[sitare/music] background music skipped: ${reason}`);
    return { error: reason };
  }
}
