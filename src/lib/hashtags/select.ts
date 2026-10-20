import { isUsableTag, normaliseTag } from "./normalise";
import type { HashtagCandidate, HashtagTier } from "./types";

/** Instagram allows at most 5 hashtags on a post. */
export const INSTAGRAM_HASHTAG_LIMIT = 5;

export interface HashtagSelectionInput {
  businessName: string;
  /** Everything the post says: topic, caption, and the offer or event the business asked for. */
  postText: string;
  /** What the business is: industry vocabulary, services. */
  industryWords: string[];
  city: string;
  candidates: HashtagCandidate[];
  /** Hashtags of the trend the post started from; they are the post's own context, so they skip the relevance gate. */
  trendTags?: string[];
  /** A solemn occasion: no trending tags unless they belong to that occasion. */
  solemn?: boolean;
  /** Total tags including the business tag. */
  limit?: number;
}

export interface ScoredHashtag {
  tag: string;
  /** 0-1, higher is better. */
  score: number;
  relevance: number;
  reach: number;
  momentum: number;
  local: number;
  /** Short human reasons, for the UI and for debugging a pick. */
  why: string[];
}

export interface HashtagSelection {
  /** Business tag first (when the name makes a usable one), then the best scored tags. */
  tags: string[];
  business: string | null;
  /** Every candidate that passed the relevance gate, best first. */
  scored: ScoredHashtag[];
}

/**
 * How likely a small local business is to be seen under a tag of this tier. Giant tags (#dentist, 20M posts)
 * bury a post in minutes; niche ones keep it visible. Trending tags are fresh but crowded.
 */
const REACH_BY_TIER: Record<Exclude<HashtagTier, "unknown">, number> = { easy: 1, exact: 0.9, medium: 0.85, trending: 0.65, popular: 0.45, top: 0.25 };
/** Tags we derived or were handed have no size data; short generic words are the crowded ones, compounds are not. */
function unknownReach(tag: string): number {
  if (tag.length >= 12) return 0.85;
  if (tag.length >= 8) return 0.7;
  return tag.length >= 5 ? 0.55 : 0.4;
}

function reachOf(e: HashtagCandidate): number {
  return e.tier === "unknown" ? unknownReach(e.tag) : REACH_BY_TIER[e.tier];
}

export const WEIGHTS = { relevance: 0.4, reach: 0.3, momentum: 0.15, local: 0.15 } as const;
/** Below this, a tag is off-topic for the post and is dropped however well it scores otherwise. */
export const MIN_RELEVANCE = 0.3;
const MULTI_SOURCE_BONUS = 0.05;

const STOPWORDS = new Set(["the", "and", "for", "with", "your", "you", "our", "are", "this", "that", "from", "about", "what", "when", "should", "have", "has", "will", "can", "all", "any", "get", "new", "now", "how", "why", "who", "not", "but"]);

/** Offer and call-to-action filler that is never a useful hashtag on its own (nobody browses #offer). */
export const GENERIC_WORDS = new Set(["offer", "offers", "free", "book", "booking", "visit", "check", "checkup", "today", "best", "now", "special", "discount", "sale", "deal", "deals", "every", "with", "until", "just", "call", "message", "more", "make", "good", "great", "love", "like"]);

function words(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !STOPWORDS.has(w)))];
}

/** A tag and a word are "the same idea" when equal, or one is a stem of the other (dentist / dentists / dentistry). */
function related(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length < 4) return false;
  return long.startsWith(short.length >= 6 ? short.slice(0, -2) : short);
}

/** Spelling variants of one word (dentist / dentists / dentistry), not a generic tag and its specific one (teeth / teethwhitening). */
function sameIdea(a: string, b: string): boolean {
  return Math.abs(a.length - b.length) <= 3 && related(a, b);
}

/** The business's own tag: "Dr. Mehta's Dental Care" → "drmehtasdentalcare". */
export function businessTag(name: string): string | null {
  const tag = normaliseTag(name.replace(/['’]/g, ""));
  return isUsableTag(tag) ? tag : null;
}

interface Merged {
  tag: string;
  entries: HashtagCandidate[];
}

function merge(candidates: HashtagCandidate[]): Merged[] {
  const byTag = new Map<string, Merged>();
  for (const c of candidates) {
    const tag = normaliseTag(c.tag);
    if (!isUsableTag(tag)) continue;
    const m = byTag.get(tag) ?? { tag, entries: [] };
    m.entries.push({ ...c, tag });
    byTag.set(tag, m);
  }
  return [...byTag.values()];
}

/** How much a tag is about the post, 0-1, and why. */
function textRelevance(tag: string, post: string[], industry: string[], city: string): [number, string] {
  // A compound of two or more of the post's own words (teethwhitening) is the post, as one tag.
  if (post.filter((w) => w.length >= 4 && tag.includes(w)).length >= 2 || post.includes(tag)) return [1, "in the post"];
  if (industry.includes(tag)) return [0.9, "your industry"];
  if (post.some((w) => related(w, tag) || (w.length >= 5 && tag.includes(w)))) return [0.7, "related to the post"];
  if (industry.some((w) => related(w, tag))) return [0.6, "related to your industry"];
  if (city.length >= 3 && tag.includes(city)) return [0.6, "your city"];
  return [0, ""];
}

export function scoreHashtags(input: HashtagSelectionInput): ScoredHashtag[] {
  const post = words(input.postText);
  const industry = input.industryWords.flatMap(words);
  const city = normaliseTag(input.city);
  const trendTags = new Set((input.trendTags ?? []).map(normaliseTag));
  const out: ScoredHashtag[] = [];

  for (const { tag, entries } of merge(input.candidates)) {
    const why: string[] = [];
    const inTrend = trendTags.has(tag);
    const trendingOnly = entries.every((e) => e.tier === "trending");

    if (GENERIC_WORDS.has(tag) && !entries.some((e) => e.source === "best_hashtags")) continue;
    const [textScore, reason] = textRelevance(tag, post, industry, city);
    let relevance = textScore;
    if (reason) why.push(reason);
    if (inTrend) {
      relevance = Math.max(relevance, 0.8);
      why.push("trend hashtag");
    }
    // Scraped for one of the business's own keywords: on-topic by construction.
    if (entries.some((e) => e.source === "best_hashtags")) relevance = Math.max(relevance, 0.5);
    if (relevance < MIN_RELEVANCE) continue;
    if (input.solemn && trendingOnly && !inTrend) continue;

    const reach = Math.max(...entries.map(reachOf));
    const trending = entries.filter((e) => e.source === "trends24");
    const momentum = inTrend ? 1 : trending.length ? Math.max(0.4, 1 - Math.min(...trending.map((e) => e.rank)) / 30) : 0;
    if (momentum > 0) why.push("trending now");
    const local = city.length >= 3 && tag.includes(city) ? 1 : 0;
    if (local) why.push("local");
    if (reach >= 0.85) why.push("less crowded");

    const sources = new Set(entries.map((e) => e.source));
    const bonus = sources.size > 1 ? MULTI_SOURCE_BONUS : 0;
    const score = Math.min(1, WEIGHTS.relevance * relevance + WEIGHTS.reach * reach + WEIGHTS.momentum * momentum + WEIGHTS.local * local + bonus);
    out.push({ tag, score: Math.round(score * 1000) / 1000, relevance, reach, momentum, local, why });
  }
  return out.sort((a, b) => b.score - a.score || a.tag.localeCompare(b.tag));
}

/**
 * The hashtags to put on the post: the business's own tag first, then the best local tag, then the best-scoring others, skipping
 * near-duplicates (#dentist / #dentistry) and allowing only one giant tag, so the set is varied and reachable.
 */
export function selectHashtags(input: HashtagSelectionInput): HashtagSelection {
  const limit = Math.max(1, input.limit ?? INSTAGRAM_HASHTAG_LIMIT);
  const business = businessTag(input.businessName);
  const scored = scoreHashtags(input).filter((s) => s.tag !== business);
  const tags: string[] = business ? [business] : [];
  // One slot is reserved for the best local tag (#lucknowdental): reaching people nearby is the point.
  const local = scored.find((s) => s.local === 1 && !tags.some((t) => sameIdea(t, s.tag)));
  if (local && limit > tags.length) tags.push(local.tag);
  let giants = 0;
  for (const s of scored) {
    if (tags.length >= limit) break;
    if (tags.includes(s.tag) || tags.some((t) => sameIdea(t, s.tag))) continue;
    const giant = s.reach <= 0.45;
    if (giant && giants >= 1) continue;
    if (giant) giants++;
    tags.push(s.tag);
  }
  return { tags, business, scored };
}
