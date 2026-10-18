/**
 * Sitare text-to-speech layer — provider-agnostic, server-only. The video pipeline calls
 * `synthesizeSpeech`; it never talks to a TTS provider directly.
 *
 * `TTS_PROVIDER=gemini|none`. When unset, Gemini is used if a Gemini key is configured
 * (`TTS_API_KEY`, else `GEMINI_API_KEY`/`GOOGLE_API_KEY`; comma-separated keys rotate), so videos
 * get a voiceover; `none` keeps them silent. There is no mock voice: without a provider a video is
 * simply silent. Calls are budgeted per key and model like LLM calls (`../quota.ts`).
 */
import "server-only";
import { errorMessage } from "@/lib/errors";
import { noteRateLimited, noteRequest, pickSlot } from "../quota";
import { DEFAULT_GEMINI_TTS_MODEL, GEMINI_TTS_FALLBACK_MODELS, geminiSpeechProvider } from "./providers/gemini";
import { SpeechProviderError, type ResolvedSpeechConfig, type SpeechClip, type SpeechProvider, type SpeechProviderName, type SpeechRequest } from "./types";

export * from "./types";
export { GEMINI_TONE_VOICES, DEFAULT_GEMINI_TTS_MODEL } from "./providers/gemini";
export { SPEECH_VOICES, isSpeechVoice } from "./voices";

const REGISTRY: Record<SpeechProviderName, SpeechProvider> = { gemini: geminiSpeechProvider };
const TIMEOUT_MS = 60_000;
/** TTS allows ~3 requests a minute per key; a line waits for a slot rather than switch voice model mid-video. */
const MAX_SLOT_WAIT_MS = 65_000;

/** The configured TTS provider, or null when voiceovers are off. */
export function resolveSpeechConfig(): ResolvedSpeechConfig | null {
  const choice = (process.env.TTS_PROVIDER ?? "").trim().toLowerCase();
  if (choice === "none" || choice === "off") return null;
  if (choice && choice !== "gemini") return null;
  const keys = [...new Set((process.env.TTS_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").split(",").map((k) => k.trim()).filter(Boolean))];
  if (!keys.length) return null;
  const primary = process.env.TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL;
  const fallbackSetting = process.env.TTS_FALLBACK_MODELS?.trim();
  const fallbacks = fallbackSetting === undefined ? GEMINI_TTS_FALLBACK_MODELS : /^(none|off)$/i.test(fallbackSetting) ? [] : fallbackSetting.split(",").map((m) => m.trim()).filter(Boolean);
  return {
    provider: "gemini",
    models: [...new Set([primary, ...fallbacks])],
    apiKeys: keys,
    baseUrl: process.env.GEMINI_BASE_URL?.trim() || undefined,
    voice: process.env.TTS_VOICE?.trim() || undefined,
  };
}

/** For UI and logs: whether videos get a voiceover, and with what. Never includes keys. */
export function describeSpeechConfig(): { enabled: boolean; provider: SpeechProviderName | null; model: string | null; keyCount: number } {
  const cfg = resolveSpeechConfig();
  return { enabled: Boolean(cfg), provider: cfg?.provider ?? null, model: cfg?.models[0] ?? null, keyCount: cfg?.apiKeys.length ?? 0 };
}

/**
 * Synthesize one line. Each call takes a key with room in its rate budget; a 429 blocks that key
 * for the model (until the daily reset, or the provider's retry delay) and the next key or model
 * is tried. Throws when the provider is off or nothing works (the caller decides what a missing
 * voice means).
 */
export async function synthesizeSpeech(req: SpeechRequest, cfg = resolveSpeechConfig()): Promise<SpeechClip> {
  if (!cfg) throw new SpeechProviderError("No text-to-speech provider is configured", "gemini");
  const provider = REGISTRY[cfg.provider];
  let lastError: unknown;
  for (const model of cfg.models) {
    let tries = 0;
    while (tries < 2) {
      const slot = pickSlot(cfg.provider, cfg.apiKeys, model);
      if ("exhausted" in slot) {
        lastError = new SpeechProviderError(`${slot.reason}`, cfg.provider, 429, false, { daily: true });
        break;
      }
      if ("waitMs" in slot) {
        if (slot.waitMs > MAX_SLOT_WAIT_MS) {
          lastError = new SpeechProviderError(`the per-minute limit for ${model} is reached on every key`, cfg.provider, 429);
          break;
        }
        await new Promise((r) => setTimeout(r, slot.waitMs));
        continue;
      }
      tries++;
      noteRequest(cfg.provider, slot.key, model);
      const timeout = AbortSignal.timeout(TIMEOUT_MS);
      try {
        return await provider.synthesize(
          { ...req, signal: req.signal ? AbortSignal.any([req.signal, timeout]) : timeout },
          { model, apiKey: slot.key, baseUrl: cfg.baseUrl, voice: req.voice || cfg.voice },
        );
      } catch (err) {
        if (req.signal?.aborted) throw err;
        lastError = timeout.aborted ? new SpeechProviderError(`${cfg.provider} TTS did not answer within ${TIMEOUT_MS / 1000} s`, cfg.provider, undefined, true) : err;
        if (err instanceof SpeechProviderError && err.status === 429) {
          noteRateLimited(cfg.provider, slot.key, model, err.rateLimit ?? { daily: false });
          tries--; // another key may still have room
          continue;
        }
        if (err instanceof SpeechProviderError && err.status === 404) break; // model not available: next one
        const retryable = lastError instanceof SpeechProviderError ? lastError.retryable : true;
        if (!retryable) throw lastError;
        await new Promise((r) => setTimeout(r, 1_000));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(errorMessage(lastError));
}
