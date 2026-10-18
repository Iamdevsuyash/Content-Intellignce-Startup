/**
 * Cheap brand-safety prefilter, run before any LLM call. Catches the obvious cases (deaths,
 * disasters, crime, violence, communal or partisan politics) in English and common Hindi words;
 * the matching LLM applies the full policy on what is left.
 */
const UNSAFE = [
  "dead", "death", "deaths", "dies", "died", "killed", "killing", "murder", "suicide", "rape", "assault", "abuse",
  "accident", "crash", "collapse", "fire", "blast", "explosion", "flood", "floods", "earthquake", "cyclone", "landslide", "stampede",
  "terror", "terrorist", "attack", "shooting", "riot", "riots", "violence", "war", "missile", "bomb",
  "arrest", "arrested", "police", "court", "verdict", "scam", "fraud", "probe",
  "election", "elections", "poll", "polls", "bjp", "congress", "minister", "protest", "communal",
  "outbreak", "virus", "epidemic", "pandemic",
  "मौत", "हत्या", "हादसा", "दुर्घटना", "चुनाव",
];

const UNSAFE_RE = new RegExp(`(^|[^\\p{L}])(${UNSAFE.join("|")})(?=$|[^\\p{L}])`, "iu");

export function isObviouslyUnsafe(...texts: string[]): boolean {
  return texts.some((t) => UNSAFE_RE.test(t));
}
