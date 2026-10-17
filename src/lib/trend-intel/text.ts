/**
 * Pure text helpers shared by sources and ranking. No I/O, no cache, no clock: `rank.ts` imports
 * from here so it stays pure even though `http.ts` talks to the network and the database.
 */

/* ------------------------------------------------------------------------------------------ */
/* Number and text normalisation                                                              */
/* ------------------------------------------------------------------------------------------ */

/**
 * Parses view/post counts as sites print them: "27 lakh views", "1.2M", "3.4K", "2,000+",
 * "1.5 crore", "12 thousand".
 */
export function parseCount(text: string | undefined): number | undefined {
  if (!text) return undefined;
  const m = text
    .replace(/,/g, "")
    .toLowerCase()
    .match(/(\d+(?:\.\d+)?)\s*(k|m|b|thousand|million|billion|lakh|lac|crore|cr)?\b/);
  if (!m) return undefined;
  const n = Number(m[1]);
  const mult: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9, lakh: 1e5, lac: 1e5, crore: 1e7, cr: 1e7 };
  return Math.round(n * (m[2] ? mult[m[2]] : 1));
}

export function extractHashtags(text: string): string[] {
  const tags = [...text.matchAll(/#([\p{L}\p{M}\p{N}_]{2,40})/gu)].map((m) => m[1].toLowerCase());
  return [...new Set(tags)];
}

/** Lowercase, accent-free, punctuation-free form used for ids and clustering. */
export function normaliseTitle(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2") // #MondayMotivation → monday motivation
    .toLowerCase()
    .replace(/#/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Short stable hash (FNV-1a) for signal ids. */
export function hashId(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function signalId(source: string, title: string) {
  return `${source}:${hashId(normaliseTitle(title))}`;
}
