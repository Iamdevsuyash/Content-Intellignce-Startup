/**
 * Offline Indian PIN lookup and the static geography tables used to aim sources at a place.
 * Pure: no network. `data/india-pincodes.json` has 3-digit prefixes (city-level) and optionally
 * exact 6-digit entries (see `scripts/import-pincodes.ts`); the state comes from the PIN ranges.
 *
 * Accuracy: prefix lookups are city-level approximations. Ranges that mix states (244, 247, 605,
 * 682, 814) fall back to the dominant state; ask the user to confirm the city in onboarding.
 */
import pinData from "../../../data/india-pincodes.json";
import { INDIAN_REGIONS } from "./regions";

export interface PinEntry {
  city?: string;
  district?: string;
  stateCode: string;
  lat?: number;
  lng?: number;
  offices?: string[];
}

export interface PinLookup extends PinEntry {
  pincode: string;
  stateName: string;
  /** "pin" = exact entry, "prefix" = 3-digit table, "state" = only the state is known. */
  precision: "pin" | "prefix" | "state";
}

interface PinFile {
  prefixes: Record<string, PinEntry>;
  pins: Record<string, PinEntry>;
}
const DATA = pinData as unknown as PinFile;

export const isPincode = (s: string) => /^[1-9]\d{5}$/.test(s.trim());

const STATE_NAME_BY_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(INDIAN_REGIONS).map(([name, code]) => [code, name.replace(/\b\p{L}/gu, (c) => c.toUpperCase())]),
);
// The region table has no Goa / Sikkim etc. under every spelling, so make sure the extras exist.
Object.assign(STATE_NAME_BY_CODE, { "IN-LA": "Ladakh", "IN-AN": "Andaman and Nicobar Islands", "IN-AR": "Arunachal Pradesh" });

export const stateNameOf = (code: string) => STATE_NAME_BY_CODE[code] ?? code;

/** [first 3 digits from, to, ISO code], first match wins, so exceptions come first. */
const STATE_RANGES: [number, number, string][] = [
  [110, 110, "IN-DL"],
  [160, 160, "IN-CH"],
  [403, 403, "IN-GA"],
  [737, 737, "IN-SK"],
  [744, 744, "IN-AN"],
  [194, 194, "IN-LA"],
  [246, 246, "IN-UT"],
  [248, 249, "IN-UT"],
  [262, 263, "IN-UT"],
  [814, 835, "IN-JH"],
  [121, 136, "IN-HR"],
  [140, 159, "IN-PB"],
  [171, 177, "IN-HP"],
  [180, 193, "IN-JK"],
  [201, 285, "IN-UP"],
  [301, 345, "IN-RJ"],
  [360, 396, "IN-GJ"],
  [400, 445, "IN-MH"],
  [450, 488, "IN-MP"],
  [490, 497, "IN-CT"],
  [500, 509, "IN-TG"],
  [515, 535, "IN-AP"],
  [560, 591, "IN-KA"],
  [600, 643, "IN-TN"],
  [670, 695, "IN-KL"],
  [700, 743, "IN-WB"],
  [751, 770, "IN-OR"],
  [781, 788, "IN-AS"],
  [790, 792, "IN-AR"],
  [793, 794, "IN-ML"],
  [795, 795, "IN-MN"],
  [796, 796, "IN-MZ"],
  [797, 798, "IN-NL"],
  [799, 799, "IN-TR"],
  [800, 855, "IN-BR"],
];

export function stateFromPin(pin: string): string | null {
  if (!isPincode(pin)) return null;
  const p3 = Number(pin.slice(0, 3));
  return STATE_RANGES.find(([a, b]) => p3 >= a && p3 <= b)?.[2] ?? null;
}

/** Exact PIN, then 3-digit prefix, then just the state. Null for an invalid PIN or unknown range. */
export function lookupPincode(pin: string): PinLookup | null {
  const p = pin.trim();
  if (!isPincode(p)) return null;
  const exact = DATA.pins[p];
  if (exact) return { ...exact, pincode: p, stateName: stateNameOf(exact.stateCode), precision: "pin" };
  const prefix = DATA.prefixes[p.slice(0, 3)];
  const stateCode = prefix?.stateCode ?? stateFromPin(p);
  if (!stateCode) return null;
  if (prefix) return { ...prefix, pincode: p, stateName: stateNameOf(stateCode), precision: "prefix" };
  return { stateCode, pincode: p, stateName: stateNameOf(stateCode), precision: "state" };
}

/* ---------------------------------- languages ---------------------------------- */

const DEFAULT_LANGUAGES: Record<string, string[]> = {
  "IN-MH": ["mr", "hi", "en"],
  "IN-WB": ["bn", "en", "hi"],
  "IN-TN": ["ta", "en"],
  "IN-KL": ["ml", "en"],
  "IN-KA": ["kn", "en"],
  "IN-GJ": ["gu", "hi", "en"],
  "IN-UP": ["hi", "en"],
  "IN-BR": ["hi", "en"],
  "IN-TG": ["te", "hi", "en"],
  "IN-AP": ["te", "en"],
  "IN-PB": ["pa", "hi", "en"],
  "IN-OR": ["or", "en", "hi"],
  "IN-AS": ["as", "en", "hi"],
};
export const DEFAULT_FALLBACK_LANGUAGES = ["hi", "en"];

export function defaultLanguages(stateCode?: string): string[] {
  return [...((stateCode && DEFAULT_LANGUAGES[stateCode]) || DEFAULT_FALLBACK_LANGUAGES)];
}

export interface NewsEdition {
  hl: string;
  ceid: string;
}

/** Google News India editions that exist for regional languages. Others fall back to English. */
const NEWS_EDITIONS: Record<string, NewsEdition> = {
  en: { hl: "en-IN", ceid: "IN:en" },
  hi: { hl: "hi", ceid: "IN:hi" },
  bn: { hl: "bn", ceid: "IN:bn" },
  ta: { hl: "ta", ceid: "IN:ta" },
  te: { hl: "te", ceid: "IN:te" },
  ml: { hl: "ml", ceid: "IN:ml" },
  mr: { hl: "mr", ceid: "IN:mr" },
  gu: { hl: "gu", ceid: "IN:gu" },
  kn: { hl: "kn", ceid: "IN:kn" },
};

export const newsEditionFor = (lang: string): NewsEdition | null => NEWS_EDITIONS[lang] ?? null;

/* ---------------------------------- place aliases ---------------------------------- */

/** City names in their own scripts, for queries and relevance. Keys are city slugs. */
export const NATIVE_CITY_NAMES: Record<string, string[]> = {
  varanasi: ["वाराणसी", "बनारस"],
  lucknow: ["लखनऊ"],
  delhi: ["दिल्ली"],
  "new-delhi": ["नई दिल्ली"],
  noida: ["नोएडा"],
  gurugram: ["गुरुग्राम"],
  agra: ["आगरा"],
  kanpur: ["कानपुर"],
  prayagraj: ["प्रयागराज", "इलाहाबाद"],
  patna: ["पटना"],
  ranchi: ["रांची"],
  jaipur: ["जयपुर"],
  indore: ["इंदौर"],
  bhopal: ["भोपाल"],
  nagpur: ["नागपुर"],
  mumbai: ["मुंबई"],
  pune: ["पुणे"],
  nashik: ["नाशिक"],
  chandigarh: ["चंडीगढ़"],
  kolkata: ["কলকাতা"],
  howrah: ["হাওড়া"],
  chennai: ["சென்னை"],
  coimbatore: ["கோயம்புத்தூர்"],
  madurai: ["மதுரை"],
  hyderabad: ["హైదరాబాద్", "हैदराबाद"],
  bengaluru: ["ಬೆಂಗಳೂರು"],
  bangalore: ["ಬೆಂಗಳೂರು"],
  mysuru: ["ಮೈಸೂರು"],
  kochi: ["കൊച്ചി"],
  thiruvananthapuram: ["തിരുവനന്തപുരം"],
  ahmedabad: ["અમદાવાદ"],
  surat: ["સુરત"],
  vadodara: ["વડોદરા"],
  rajkot: ["રાજકોટ"],
};

/** Common alternative spellings / old names. */
export const CITY_ALIASES: Record<string, string[]> = {
  varanasi: ["Banaras", "Benares", "Kashi"],
  bengaluru: ["Bangalore"],
  bangalore: ["Bengaluru"],
  mumbai: ["Bombay"],
  kolkata: ["Calcutta"],
  chennai: ["Madras"],
  prayagraj: ["Allahabad"],
  gurugram: ["Gurgaon"],
  mysuru: ["Mysore"],
  kochi: ["Cochin"],
  thiruvananthapuram: ["Trivandrum"],
  "new-delhi": ["Delhi"],
};

/** City → X (Twitter) WOEID. UNVERIFIED: values are from memory; confirm against X's trends/available before relying on them. */
export const X_WOEID: Record<string, number> = {
  india: 23424848,
  mumbai: 2295411,
  delhi: 20070458,
  "new-delhi": 20070458,
  bengaluru: 2295420,
  bangalore: 2295420,
  chennai: 2295424,
  hyderabad: 2295414,
  kolkata: 2295386,
  pune: 2295412,
  ahmedabad: 2295402,
  jaipur: 2295401,
  lucknow: 2295377,
};

/** Subreddits that exist for a city (static; Reddit source is opt-in and needs written approval). */
export const CITY_SUBREDDITS: Record<string, string[]> = {
  mumbai: ["mumbai"],
  delhi: ["delhi"],
  "new-delhi": ["delhi"],
  bengaluru: ["bangalore"],
  bangalore: ["bangalore"],
  pune: ["pune"],
  hyderabad: ["hyderabad"],
  chennai: ["chennai"],
  kolkata: ["kolkata"],
  ahmedabad: ["ahmedabad"],
  lucknow: ["lucknow"],
  jaipur: ["jaipur"],
  chandigarh: ["chandigarh"],
  kochi: ["kerala"],
  indore: ["indore"],
  bhopal: ["bhopal"],
  nagpur: ["nagpur"],
  patna: ["patna"],
};

/** Metro cluster a city belongs to (shares trends with its neighbours). */
export const METRO_CLUSTERS: Record<string, string> = {
  noida: "delhi-ncr",
  gurugram: "delhi-ncr",
  ghaziabad: "delhi-ncr",
  faridabad: "delhi-ncr",
  delhi: "delhi-ncr",
  "new-delhi": "delhi-ncr",
  mumbai: "mumbai-mmr",
  thane: "mumbai-mmr",
  "navi-mumbai": "mumbai-mmr",
  kolkata: "kolkata-kmc",
  howrah: "kolkata-kmc",
  pune: "pune-pcmc",
  bengaluru: "bengaluru",
  bangalore: "bengaluru",
};
