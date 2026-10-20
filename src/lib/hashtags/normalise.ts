/** "#Dentist!" → "dentist"; keeps letters, digits and underscores of any script. Empty for junk. */
export function normaliseTag(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_]/gu, "");
}

/** Instagram allows long tags, but past ~30 characters it is a sentence nobody searches. */
export function isUsableTag(tag: string): boolean {
  return tag.length >= 2 && tag.length <= 30 && !/^\d+$/.test(tag);
}

/** Every "#word" in a piece of text, normalised and deduplicated in order. */
export function extractHashtags(text: string): string[] {
  const found = [...text.matchAll(/#([\p{L}\p{N}\p{M}_]+)/gu)].map((m) => normaliseTag(m[1]));
  return [...new Set(found)].filter(isUsableTag);
}
