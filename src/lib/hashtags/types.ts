/**
 * Where a scraped hashtag came from and how contested it is.
 * "top" and "popular" tags are huge (millions of posts, a small business drowns in them); "medium", "easy"
 * and "exact" are niche, where a local business can actually be seen; "trending" is what people in the
 * country are tagging right now; "unknown" is a tag we derived ourselves and know nothing about.
 */
export type HashtagTier = "top" | "popular" | "medium" | "easy" | "exact" | "trending" | "unknown";

/** The first two are scraped; "post" is derived from the post and business, "model" is what the LLM wrote, "trend_brief" is the Content Idea's own tags. */
export type HashtagSourceId = "best_hashtags" | "trends24" | "post" | "model" | "trend_brief";

export interface HashtagCandidate {
  /** Lower-case, no "#", no spaces. Unicode letters are kept (Hindi tags). */
  tag: string;
  source: HashtagSourceId;
  tier: HashtagTier;
  /** 0-based position in the source's list; the source's own ordering is a popularity signal. */
  rank: number;
  /** The industry keyword this tag was scraped for (best-hashtags), if any. */
  keyword?: string;
}
