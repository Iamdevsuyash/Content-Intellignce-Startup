/**
 * Gemini text-to-speech through generateContent with an AUDIO response (24 kHz mono). The model
 * reads its whole input aloud and rejects system instructions, so tone comes from the voice alone.
 */
import { parseWav, pcmFromBytes, type PcmAudio } from "@/lib/audio/wav";
import type { Tone } from "@/lib/types";
import { parseGeminiRateLimit } from "../../quota";
import { SpeechProviderError, type SpeechCallConfig, type SpeechClip, type SpeechProvider, type SpeechRequest } from "../types";

export const DEFAULT_GEMINI_TTS_MODEL = "gemini-3.8-flash-tts";
/** Tried when the main TTS model's quota is used up; it has its own (verified 2026-10-08). */
export const GEMINI_TTS_FALLBACK_MODELS = ["gemini-3.8-flash-lite-tts"];

/** Gemini prebuilt voices whose described character suits each brand tone. */
export const GEMINI_TONE_VOICES: Record<Tone, string> = {
  professional: "Charon", // informative
  friendly: "Achird", // friendly
  educational: "Sadaltager", // knowledgeable
  witty: "Puck", // upbeat
  inspiring: "Sulafat", // warm
  urgent: "Fenrir", // excitable
};

export const geminiSpeechProvider: SpeechProvider = {
  name: "gemini",
  async synthesize(req: SpeechRequest, cfg: SpeechCallConfig): Promise<SpeechClip> {
    const started = Date.now();
    const voice = cfg.voice || GEMINI_TONE_VOICES[req.tone ?? "friendly"];
    const base = cfg.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
    const res = await fetch(`${base}/models/${cfg.model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": cfg.apiKey },
      signal: req.signal,
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: req.text }] }],
        generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new SpeechProviderError(
        `Gemini TTS ${res.status}: ${errorText(body)}`,
        "gemini",
        res.status,
        res.status === 429 || res.status >= 500,
        res.status === 429 ? parseGeminiRateLimit(body) : undefined,
      );
    }
    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
      modelVersion?: string;
    };
    const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) throw new SpeechProviderError("Gemini TTS returned no audio", "gemini", res.status, true);
    return {
      audio: decodeAudio(new Uint8Array(Buffer.from(inline.data, "base64")), inline.mimeType ?? ""),
      provider: "gemini",
      model: data.modelVersion || cfg.model,
      voice,
      latencyMs: Date.now() - started,
    };
  },
};

/** `audio/wav`, or raw `audio/L16;codec=pcm;rate=24000` (older TTS models). */
function decodeAudio(bytes: Uint8Array, mimeType: string): PcmAudio {
  if (/wav/i.test(mimeType)) return parseWav(bytes);
  const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1]) || 24000;
  if (/L16|pcm/i.test(mimeType)) return pcmFromBytes(bytes, rate);
  // Unknown label: trust the bytes.
  try {
    return parseWav(bytes);
  } catch {
    throw new SpeechProviderError(`Gemini TTS returned unsupported audio (${mimeType || "no type"})`, "gemini");
  }
}

/** The first line of Gemini's `error.message` (its 429 body is several paragraphs of JSON). */
function errorText(body: string): string {
  try {
    const message = (JSON.parse(body) as { error?: { message?: string } }).error?.message;
    if (message) return message.split("\n")[0].slice(0, 200);
  } catch {
    // not JSON
  }
  return body.slice(0, 200);
}
