import { CONTENT_LANGUAGES, type ContentLanguage } from "@/lib/types";

/**
 * `BrandProfile.language` is stored as a name ("English", "Hindi") so existing rows and prompts
 * keep working. These helpers map it to a language code that logic (scripts, checks) can key on.
 */
const ALIASES: Record<string, ContentLanguage> = {
  english: "en",
  en: "en",
  hindi: "hi",
  hi: "hi",
  "हिन्दी": "hi",
  "हिंदी": "hi",
};

/** The language code for a stored name, or null for anything else (kept as the owner typed it). */
export function contentLanguageOf(name: string): ContentLanguage | null {
  return ALIASES[name.trim().toLowerCase()] ?? null;
}

/** The name stored in `BrandProfile.language` for a language code. */
export function languageName(code: ContentLanguage): string {
  return CONTENT_LANGUAGES.find((l) => l.code === code)!.label;
}

/**
 * The language line of a generation prompt. English and unknown languages keep the plain wording;
 * Hindi gets a contract about script and register, because "write in Hindi" alone drifts into
 * Roman script or stiff, Sanskritised Hindi that local customers do not speak.
 */
export function languageInstruction(name: string): string {
  const plain = `LANGUAGE: ${name} (all fields, including hashtags where natural).`;
  if (contentLanguageOf(name) !== "hi") return plain;
  return [
    "LANGUAGE: Hindi in Devanagari script for every field (headline, supporting line, CTA, caption, alt text).",
    "Write the everyday spoken Hindi a local patient or customer would use, not formal Sanskritised Hindi.",
    "Common English words people really say (doctor, clinic, sunscreen, appointment) may be written in Devanagari (डॉक्टर, क्लिनिक) or kept in English if that is how they are said.",
    "Address the reader respectfully as आप. Use digits for numbers. Never mix scripts inside one word.",
    "Keep names of the business and doctors exactly as given in the context. Hashtags may mix Hindi and English.",
  ].join(" ");
}

/** Share of letters in `text` that are Devanagari (0–1); 0 when there are no letters. */
export function devanagariShare(text: string): number {
  const letters = text.match(/[\p{L}\p{M}]/gu) ?? [];
  if (!letters.length) return 0;
  const deva = text.match(/\p{Script=Devanagari}/gu) ?? [];
  return deva.length / letters.length;
}

/**
 * Whether the business's trend ideas should be shown in Hinglish (Hindi in Roman script, mixed with
 * the English words people really say). True when the business names Hinglish as its language, or
 * its customers speak Hindi and it posts in English or Hindi. The trend matcher then writes a
 * Hinglish copy next to the English text, and Content Ideas opens in Hinglish.
 */
export function wantsHinglish(brandLanguage: string, customerLanguages: readonly string[] = []): boolean {
  if (brandLanguage.trim().toLowerCase() === "hinglish") return true;
  const posts = contentLanguageOf(brandLanguage);
  return (posts === "en" || posts === "hi") && customerLanguages.includes("hi");
}

/**
 * The languages the business's customers speak, for choosing the trend language. The service area's
 * list wins when one is saved: it starts from the state's languages and the owner can change it in
 * Settings. Without one, the languages from onboarding plus the defaults for the free-text location.
 */
export function customerLanguagesFor(
  workspace: { details: { customerLanguages: readonly string[] } },
  area: { customerLanguages: readonly string[] } | null | undefined,
  placeLanguages: readonly string[] = [],
): string[] {
  if (area) return [...area.customerLanguages];
  return [...new Set([...workspace.details.customerLanguages, ...placeLanguages])];
}
