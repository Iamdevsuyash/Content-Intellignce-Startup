/**
 * The voices a brand can pick for its videos. Client-safe (no server imports) so Settings and the
 * server-side validation share one list. Names are the TTS provider's own prebuilt voices; an
 * empty brand voice means "choose by tone" (see `GEMINI_TONE_VOICES`).
 */
export const SPEECH_VOICES = [
  { name: "Achernar", style: "soft" },
  { name: "Achird", style: "friendly" },
  { name: "Algenib", style: "gravelly" },
  { name: "Algieba", style: "smooth" },
  { name: "Alnilam", style: "firm" },
  { name: "Aoede", style: "breezy" },
  { name: "Autonoe", style: "bright" },
  { name: "Callirrhoe", style: "easy-going" },
  { name: "Charon", style: "informative" },
  { name: "Despina", style: "smooth" },
  { name: "Enceladus", style: "breathy" },
  { name: "Erinome", style: "clear" },
  { name: "Fenrir", style: "excitable" },
  { name: "Gacrux", style: "mature" },
  { name: "Iapetus", style: "clear" },
  { name: "Kore", style: "firm" },
  { name: "Laomedeia", style: "upbeat" },
  { name: "Leda", style: "youthful" },
  { name: "Orus", style: "firm" },
  { name: "Puck", style: "upbeat" },
  { name: "Pulcherrima", style: "forward" },
  { name: "Rasalgethi", style: "informative" },
  { name: "Sadachbia", style: "lively" },
  { name: "Sadaltager", style: "knowledgeable" },
  { name: "Schedar", style: "even" },
  { name: "Sulafat", style: "warm" },
  { name: "Umbriel", style: "easy-going" },
  { name: "Vindemiatrix", style: "gentle" },
  { name: "Zephyr", style: "bright" },
  { name: "Zubenelgenubi", style: "casual" },
] as const;

export const SPEECH_VOICE_NAMES: string[] = SPEECH_VOICES.map((v) => v.name);

/** True for a known voice name; the empty string (use the tone's voice) is handled by callers. */
export function isSpeechVoice(name: string): boolean {
  return SPEECH_VOICE_NAMES.includes(name);
}
