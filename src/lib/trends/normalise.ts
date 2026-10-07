/** Keyword normalisation and near-duplicate detection for trend signals. */

const STOPWORDS = new Set(["a", "an", "the", "of", "in", "on", "for", "to", "and", "or", "vs", "v", "is", "are", "was", "with", "at", "by", "from", "as", "its", "it"]);

/** Lowercase word tokens with punctuation removed (any script; Hindi etc. survive). */
export function tokens(text: string): string[] {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s]+/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Order-insensitive key: "France vs Belgium" and "belgium v. france" both become "belgium france".
 * Falls back to all tokens when the text is only stopwords.
 */
export function normaliseKey(text: string): string {
  const all = tokens(text);
  const content = all.filter((t) => !STOPWORDS.has(t));
  return [...new Set(content.length ? content : all)].sort().join(" ");
}

/** Jaccard similarity of two normalised keys' token sets (0-1). */
export function keySimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const sa = new Set(a.split(" ").filter(Boolean));
  const sb = new Set(b.split(" ").filter(Boolean));
  if (!sa.size || !sb.size) return 0;
  let shared = 0;
  for (const t of sa) if (sb.has(t)) shared++;
  return shared / (sa.size + sb.size - shared);
}

/** Similarity at or above which two signals from the same source and region are the same trend. */
export const DUPLICATE_SIMILARITY = 0.8;
