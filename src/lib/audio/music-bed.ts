/**
 * Background music under a voiceover. Pure functions on mono 16-bit PCM, so the finished track is
 * mixed the same way whichever renderer plays it: the music is looped to the video's length,
 * levelled well below the voice, faded at both ends and lowered ("ducked") whenever a line is
 * spoken, then summed with the narration into the single audio track the renderers already play.
 */
import { resample, type PcmAudio } from "./wav";

export interface SpeechWindow {
  startSec: number;
  durationSec: number;
}

export interface MusicBedOptions {
  /** Music loudness (RMS, dBFS) while nobody speaks. The narration is levelled to −16 dBFS. */
  bedDbfs: number;
  /** How far the music drops while a line is spoken. */
  duckDb: number;
  /** Time constant of the drop and of the recovery (seconds). */
  attackSec: number;
  releaseSec: number;
  /** Start lowering this long before a line, and keep it low this long after (bridges short gaps). */
  leadSec: number;
  holdSec: number;
  fadeInSec: number;
  fadeOutSec: number;
}

export const DEFAULT_MUSIC_BED: MusicBedOptions = {
  bedDbfs: -26,
  duckDb: 14,
  attackSec: 0.08,
  releaseSec: 0.35,
  leadSec: 0.15,
  holdSec: 0.3,
  fadeInSec: 0.6,
  fadeOutSec: 1.5,
};

const clip16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));

/** RMS of the whole clip in dBFS (−Infinity for silence). */
export function rmsDbfs(a: PcmAudio, from = 0, to = a.samples.length): number {
  let energy = 0;
  const end = Math.min(to, a.samples.length);
  const start = Math.max(0, from);
  for (let i = start; i < end; i++) energy += a.samples[i] * a.samples[i];
  const n = end - start;
  return n > 0 && energy > 0 ? 20 * Math.log10(Math.sqrt(energy / n) / 32768) : -Infinity;
}

/**
 * Exactly `durationSec` long: a longer track is cut, a shorter one repeats, each repeat
 * cross-faded into the last so the loop point does not click.
 */
export function loopToLength(a: PcmAudio, durationSec: number, crossfadeSec = 1): PcmAudio {
  const total = Math.max(0, Math.round(durationSec * a.sampleRate));
  if (!a.samples.length || !total) return { samples: new Int16Array(total), sampleRate: a.sampleRate };
  if (a.samples.length >= total) return { samples: a.samples.slice(0, total), sampleRate: a.sampleRate };
  const fade = Math.min(Math.round(crossfadeSec * a.sampleRate), Math.floor(a.samples.length / 2));
  const out = new Float32Array(total);
  let at = 0;
  while (at < total) {
    const overlap = at === 0 ? 0 : fade;
    const start = at - overlap;
    for (let i = 0; i < a.samples.length && start + i < total; i++) {
      // Fade the repeat in over the tail of what is already there (the tail is faded out below).
      const w = i < overlap ? i / overlap : 1;
      const tail = i < overlap ? 1 - w : 1;
      out[start + i] = out[start + i] * tail + a.samples[i] * w;
    }
    at = start + a.samples.length;
  }
  return { samples: Int16Array.from(out, clip16), sampleRate: a.sampleRate };
}

/** Scale to an RMS of `targetDbfs`, never past −1 dBFS peaks. Silence is returned as is. */
export function levelTo(a: PcmAudio, targetDbfs: number): PcmAudio {
  const rms = rmsDbfs(a);
  if (!Number.isFinite(rms)) return a;
  let peak = 0;
  for (let i = 0; i < a.samples.length; i++) peak = Math.max(peak, Math.abs(a.samples[i]));
  const gain = Math.min(10 ** ((targetDbfs - rms) / 20), (32768 * 10 ** (-1 / 20)) / peak);
  return { samples: Int16Array.from(a.samples, (s) => clip16(s * gain)), sampleRate: a.sampleRate };
}

/** Linear fade in at the start and out at the end. */
export function fadeEnds(a: PcmAudio, inSec: number, outSec: number): PcmAudio {
  const n = a.samples.length;
  const fi = Math.min(n, Math.round(inSec * a.sampleRate));
  const fo = Math.min(n, Math.round(outSec * a.sampleRate));
  const samples = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let g = 1;
    if (i < fi) g = Math.min(g, i / fi);
    if (i >= n - fo) g = Math.min(g, (n - 1 - i) / fo);
    samples[i] = clip16(a.samples[i] * g);
  }
  return { samples, sampleRate: a.sampleRate };
}

/**
 * Per-sample music gain (1 = untouched, `10^(-duckDb/20)` = fully ducked): the speech windows,
 * widened by the lead and hold, smoothed with a fast attack and a slower release.
 */
export function duckGain(speech: SpeechWindow[], length: number, sampleRate: number, o: Pick<MusicBedOptions, "duckDb" | "attackSec" | "releaseSec" | "leadSec" | "holdSec">): Float32Array {
  const speaking = new Uint8Array(length);
  for (const w of speech) {
    const from = Math.max(0, Math.round((w.startSec - o.leadSec) * sampleRate));
    const to = Math.min(length, Math.round((w.startSec + w.durationSec + o.holdSec) * sampleRate));
    speaking.fill(1, from, Math.max(from, to));
  }
  const floor = 10 ** (-o.duckDb / 20);
  const attack = 1 - Math.exp(-1 / (o.attackSec * sampleRate));
  const release = 1 - Math.exp(-1 / (o.releaseSec * sampleRate));
  const gain = new Float32Array(length);
  let depth = 0; // 0 = music up, 1 = fully ducked
  for (let i = 0; i < length; i++) {
    const target = speaking[i];
    depth += (target - depth) * (target > depth ? attack : release);
    gain[i] = 1 - depth * (1 - floor);
  }
  return gain;
}

/**
 * The finished audio track: `narration` (or silence) plus the music bed, `durationSec` long at the
 * narration's sample rate. `speech` says when the voice is heard, which is when the music ducks.
 */
export function mixMusicBed(
  narration: PcmAudio | null,
  music: PcmAudio,
  speech: SpeechWindow[],
  durationSec: number,
  sampleRate: number,
  options: Partial<MusicBedOptions> = {},
): PcmAudio {
  const o = { ...DEFAULT_MUSIC_BED, ...options };
  const length = Math.ceil(durationSec * sampleRate);
  const bed = fadeEnds(levelTo(loopToLength(resample(music, sampleRate), durationSec), o.bedDbfs), o.fadeInSec, o.fadeOutSec);
  const gain = duckGain(speech, length, sampleRate, o);
  const samples = new Int16Array(length);
  for (let i = 0; i < length; i++) samples[i] = clip16((narration && i < narration.samples.length ? narration.samples[i] : 0) + (i < bed.samples.length ? bed.samples[i] * gain[i] : 0));
  return { samples, sampleRate };
}
