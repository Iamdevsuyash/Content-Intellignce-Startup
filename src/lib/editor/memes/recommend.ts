/**
 * Which meme formats to suggest for a business, and the captions to offer. Pure: the business, the
 * owner's typed context and the scraped sightings go in, a ranked list comes out.
 *
 * Rank = how well the format suits the industry, plus words from the owner's own description and tags,
 * plus how hot the format is on Indian meme pages (`trending.ts`). Nothing is invented: the caption's
 * blank is filled with what the owner typed, else with the business name.
 */
import { FIELD_MAX_CHARS } from "../types";
import type { Industry } from "@/lib/types";
import { MEME_FORMATS, type MemeFormat, type MemeLanguage } from "./catalogue";
import type { MemeSighting } from "./trending";

export interface MemeBusiness {
  industry: Industry;
  name: string;
  language: MemeLanguage;
}

export interface MemeContext {
  description: string;
  tags: string[];
  /** What the owner typed for the caption's blank (a product or service); empty = use the business name. */
  item: string;
}

export type MemeReason = { kind: "industry" } | { kind: "general" } | { kind: "words"; words: string[] } | { kind: "trending"; count: number };

export interface MemeRecommendation {
  formatId: string;
  name: string;
  origin: string;
  /** Ready-to-use captions in the business's language, blank filled. */
  captions: string[];
  score: number;
  reasons: MemeReason[];
  /** Hot posts that use this format (at most two), shown with a link as the evidence. */
  sightings: MemeSighting[];
}

/** The longest caption a meme card can hold: the plan stores it in a card blank (`FIELD_MAX_CHARS`). */
export const MEME_CAPTION_MAX = FIELD_MAX_CHARS;
/** The longest thing the owner can type for the blank, so the catalogue captions still fit around it. */
export const MEME_ITEM_MAX = 20;
const MAX_RESULTS = 8;
const INDUSTRY_POINTS = 4;
/** Shared out between the industries a format lists, so one made for few industries beats one made for many. */
const SPECIFIC_POINTS = 1.5;
const GENERAL_POINTS = 1.5;
const WORD_POINTS = 1;
const WORD_CAP = 3;
const HOT_CAP = 3;

const lower = (s: string) => s.toLowerCase();

/** Whole-word (or whole-phrase) containment, so "emi" is not found inside "feminist" or "sale" inside "wholesale". */
export function hasPhrase(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

/** Hot posts whose title names this format. */
export function sightingsFor(format: MemeFormat, sightings: MemeSighting[]): MemeSighting[] {
  return sightings.filter((s) => format.keywords.some((k) => hasPhrase(s.title, k)));
}

/** 1 for a top post, falling to ~0.04 at rank 25: several mentions and high ranks add up to the cap. */
function heat(matches: MemeSighting[]): number {
  return Math.min(HOT_CAP, matches.reduce((sum, s) => sum + (26 - Math.min(25, s.rank)) / 25, 0));
}

/** The format's captions with the blank filled; ones that would not fit the plan's limit are dropped. */
export function fillCaptions(format: MemeFormat, language: MemeLanguage, item: string, fallback: string): string[] {
  const typed = item.replace(/\s+/g, " ").trim().slice(0, MEME_ITEM_MAX);
  const all = format.captions[language];
  // With nothing typed, captions that need no blank come first; the rest use the business name.
  const word = typed || fallback.replace(/\s+/g, " ").trim() || (language === "hi" ? "ये" : "this");
  const free = all.filter((c) => !c.includes("{item}"));
  const needy = all.filter((c) => c.includes("{item}")).map((c) => c.replaceAll("{item}", word));
  const ordered = typed ? [...needy, ...free] : [...free, ...needy];
  return ordered.filter((c) => [...c].length <= MEME_CAPTION_MAX);
}

export function recommendMemes(business: MemeBusiness, context: MemeContext, sightings: MemeSighting[], formats: MemeFormat[] = MEME_FORMATS): MemeRecommendation[] {
  const haystack = lower([business.name, context.description, ...context.tags].join(" "));
  const out: MemeRecommendation[] = [];

  for (const format of formats) {
    const industryFit = format.industries !== "any" && format.industries.includes(business.industry);
    const general = format.industries === "any";
    const words = format.fit.filter((w) => hasPhrase(haystack, w));
    if (!industryFit && !general && !words.length) continue;

    const hotPosts = sightingsFor(format, sightings);
    const reasons: MemeReason[] = [];
    let score = 0;
    if (industryFit) {
      score += INDUSTRY_POINTS + SPECIFIC_POINTS / (format.industries as Industry[]).length;
      reasons.push({ kind: "industry" });
    } else if (general) {
      score += GENERAL_POINTS;
      reasons.push({ kind: "general" });
    }
    if (words.length) {
      score += Math.min(WORD_CAP, words.length) * WORD_POINTS;
      reasons.push({ kind: "words", words: words.slice(0, 3) });
    }
    if (hotPosts.length) {
      score += heat(hotPosts);
      reasons.push({ kind: "trending", count: hotPosts.length });
    }

    const captions = fillCaptions(format, business.language, context.item, business.name);
    if (!captions.length) continue;
    out.push({ formatId: format.id, name: format.name, origin: format.origin, captions, score: Math.round(score * 100) / 100, reasons, sightings: hotPosts.slice(0, 2) });
  }
  // Higher score first; equal scores keep the catalogue's order (the sort is stable).
  return out.sort((a, b) => b.score - a.score).slice(0, MAX_RESULTS);
}

/** The week's top posts across all communities, one per rank slot, for the "seen trending" strip. */
export function topSightings(sightings: MemeSighting[], limit = 6): MemeSighting[] {
  const seen = new Set<string>();
  return [...sightings]
    .sort((a, b) => a.rank - b.rank)
    .filter((s) => {
      const key = lower(s.title);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}
