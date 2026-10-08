/**
 * Sitare text-to-speech layer — provider-agnostic, server-only. The video pipeline calls
 * `synthesizeSpeech`; it never talks to a TTS provider directly.
 *
 * `TTS_PROVIDER=gemini|none`. When unset, Gemini is used if a Gemini key is configured
 * (`TTS_API_KEY`, else `GEMINI_API_KEY`/`GOOGLE_API_KEY`), so videos get a voiceover; `none`
 * keeps them silent. There is no mock voice: without a provider a video is simply silent.
 */
import "server-only";
import { errorMessage } from "@/lib/errors";
import { DEFAULT_GEMINI_TTS_MODEL, geminiSpeechProvider } from "./providers/gemini";
import { SpeechProviderError, type ResolvedSpeechConfig, type SpeechClip, type SpeechProvider, type SpeechProviderName, type SpeechRequest } from "./types";

export * from "./types";
export { GEMINI_TONE_VOICES, DEFAULT_GEMINI_TTS_MODEL } from "./providers/gemini";

const REGISTRY: Record<SpeechProviderName, SpeechProvider> = { gemini: geminiSpeechProvider };
const TIMEOUT_MS = 60_000;

/** The configured TTS provider, or null when voiceovers are off. */
export function resolveSpeechConfig(): ResolvedSpeechConfig | null {
  const choice = (process.env.TTS_PROVIDER ?? "").trim().toLowerCase();
  if (choice === "none" || choice === "off") return null;
  if (choice && choice !== "gemini") return null;
  const key = (process.env.TTS_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").split(",")[0].trim();
  if (!key) return null;
  return {
    provider: "gemini",
    model: process.env.TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL,
    apiKey: key,
    baseUrl: process.env.GEMINI_BASE_URL?.trim() || undefined,
    voice: process.env.TTS_VOICE?.trim() || undefined,
  };
}

/** For UI and logs: whether videos get a voiceover, and with what. Never includes the key. */
export function describeSpeechConfig(): { enabled: boolean; provider: SpeechProviderName | null; model: string | null } {
  const cfg = resolveSpeechConfig();
  return { enabled: Boolean(cfg), provider: cfg?.provider ?? null, model: cfg?.model ?? null };
}

/**
 * Synthesize one line. Retries once on rate limits, server errors and timeouts; throws when the
 * provider is off or keeps failing (the caller decides what a missing voice means).
 */
export async function synthesizeSpeech(req: SpeechRequest, cfg = resolveSpeechConfig()): Promise<SpeechClip> {
  if (!cfg) throw new SpeechProviderError("No text-to-speech provider is configured", "gemini");
  const provider = REGISTRY[cfg.provider];
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      return await provider.synthesize({ ...req, signal: req.signal ? AbortSignal.any([req.signal, timeout]) : timeout }, cfg);
    } catch (err) {
      lastError = timeout.aborted ? new SpeechProviderError(`${cfg.provider} TTS did not answer within ${TIMEOUT_MS / 1000} s`, cfg.provider, undefined, true) : err;
      if (req.signal?.aborted) break;
      const retryable = lastError instanceof SpeechProviderError ? lastError.retryable : true;
      if (!retryable) break;
      await new Promise((r) => setTimeout(r, 1_000));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(errorMessage(lastError));
}
