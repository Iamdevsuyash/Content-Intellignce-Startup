/**
 * Replies that mean "stop messaging me". The whole reply must be the keyword (after trimming,
 * lower-casing and dropping punctuation), so "please don't stop by tomorrow" is not an opt-out but
 * "STOP." is. English keywords are the standard set (Twilio's, CTIA's); Hindi covers the words people
 * actually type, in Devanagari and Roman letters.
 *
 * Opting out is cheap to undo (the owner can clear it) and a missed STOP is a compliance failure, so the
 * list leans toward catching more.
 */
const OPT_OUT_KEYWORDS: readonly string[] = [
  "stop",
  "stopall",
  "stop all",
  "unsubscribe",
  "cancel",
  "end",
  "quit",
  "opt out",
  "optout",
  "remove me",
  "do not message",
  "dont message",
  "बंद",
  "बंद करो",
  "बंद करें",
  "रोको",
  "रोकें",
  "स्टॉप",
  "band karo",
  "band kar do",
  "mat bhejo",
  "message mat bhejo",
];

function normalize(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isOptOutKeyword(text: string): boolean {
  const t = normalize(text);
  return t.length > 0 && OPT_OUT_KEYWORDS.includes(t);
}
