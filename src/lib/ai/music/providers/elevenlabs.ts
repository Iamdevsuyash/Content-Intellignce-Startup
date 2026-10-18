/**
 * ElevenLabs Music: `POST /v1/music` with a text prompt and a length, instrumental only. Asking
 * for raw PCM (`pcm_24000`) means no MP3 decoder is needed on the server, and 24 kHz is the
 * narration's rate, so the bed mixes without resampling.
 */
import { parseWav, pcmFromBytes, type PcmAudio } from "@/lib/audio/wav";
import type { Tone } from "@/lib/types";
import { MusicProviderError, type MusicClip, type MusicProvider, type MusicRequest, type ResolvedMusicConfig } from "../types";

export const DEFAULT_ELEVENLABS_MUSIC_MODEL = "music_v1";
/** The API accepts 3 s to 10 min. */
const MIN_MS = 3_000;
const MAX_MS = 600_000;
const RATE = 24000;
export const ELEVENLABS_MUSIC_LICENCE = "Generated with ElevenLabs Music; usage rights follow the ElevenLabs plan of the account that made it.";
/** List price per generated minute (vendor-published, unverified here): used for cost tracking only. */
const USD_PER_MINUTE = 0.15;

/** What each brand tone should sound like. No artist or song names: they are refused. */
export const MUSIC_STYLES: Record<Tone, string> = {
  professional: "calm corporate instrumental, soft piano and warm pads, steady and unobtrusive",
  friendly: "warm, cheerful acoustic instrumental, gentle guitar and light percussion",
  educational: "light, curious instrumental, soft marimba and pizzicato strings, clear and uncluttered",
  witty: "playful, quirky instrumental, bouncy bass and pizzicato, light and fun",
  inspiring: "uplifting, hopeful instrumental, gentle piano and soft strings rising slowly",
  urgent: "driving, energetic instrumental, pulsing synth and tight drums, forward-moving",
};

export function musicPrompt(tone: Tone): string {
  return `Background music bed for a short social-media video: ${MUSIC_STYLES[tone]}. Instrumental, no vocals, steady tempo, no sudden changes or drops, mixed to leave room for a voiceover.`;
}

export const elevenLabsMusicProvider: MusicProvider = {
  name: "elevenlabs",
  async generate(req: MusicRequest, cfg: ResolvedMusicConfig): Promise<MusicClip> {
    const started = Date.now();
    const lengthMs = Math.min(MAX_MS, Math.max(MIN_MS, Math.round(req.durationSec * 1000)));
    const base = cfg.baseUrl ?? "https://api.elevenlabs.io";
    const res = await fetch(`${base}/v1/music?output_format=pcm_${RATE}`, {
      method: "POST",
      headers: { "content-type": "application/json", "xi-api-key": cfg.apiKey },
      signal: req.signal,
      body: JSON.stringify({ prompt: musicPrompt(req.tone), music_length_ms: lengthMs, model_id: cfg.model, force_instrumental: true }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new MusicProviderError(`ElevenLabs Music ${res.status}: ${errorText(body)}`, "elevenlabs", res.status, res.status === 429 || res.status >= 500);
    }
    const audio = decode(new Uint8Array(await res.arrayBuffer()), lengthMs);
    return {
      audio,
      provider: "elevenlabs",
      model: cfg.model,
      latencyMs: Date.now() - started,
      costUsd: (lengthMs / 60_000) * USD_PER_MINUTE,
      licence: ELEVENLABS_MUSIC_LICENCE,
    };
  },
};

/**
 * Raw 16-bit PCM at 24 kHz, normally mono. If the byte count is about twice what the requested
 * length needs, it is interleaved stereo: average the channels.
 */
function decode(bytes: Uint8Array, lengthMs: number): PcmAudio {
  if (bytes.length > 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF") return parseWav(bytes);
  if (bytes.length < 2) throw new MusicProviderError("ElevenLabs Music returned no audio", "elevenlabs", undefined, true);
  const pcm = pcmFromBytes(bytes, RATE);
  const expected = (lengthMs / 1000) * RATE;
  if (pcm.samples.length > expected * 1.6) {
    const mono = new Int16Array(Math.floor(pcm.samples.length / 2));
    for (let i = 0; i < mono.length; i++) mono[i] = Math.round((pcm.samples[2 * i] + pcm.samples[2 * i + 1]) / 2);
    return { samples: mono, sampleRate: RATE };
  }
  return pcm;
}

/** FastAPI validation errors are `{detail: [{msg}]}`; other errors `{detail: {message}}`. */
function errorText(body: string): string {
  try {
    const detail = (JSON.parse(body) as { detail?: unknown }).detail;
    if (Array.isArray(detail)) return String((detail[0] as { msg?: string })?.msg ?? "").slice(0, 200);
    if (detail && typeof detail === "object") return String((detail as { message?: string }).message ?? "").slice(0, 200);
    if (typeof detail === "string") return detail.slice(0, 200);
  } catch {
    // not JSON
  }
  return body.slice(0, 200);
}

