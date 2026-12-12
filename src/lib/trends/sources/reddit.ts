import type { Industry, TrendSignalInput } from "@/lib/types";
import { normaliseKey } from "../normalise";
import { isCountryRegion } from "../regions";
import { fetchOrThrow, SourceRateLimitedError, SOURCE_REQUEST_TIMEOUT_MS, type TrendSource } from "./types";

/**
 * Communities per industry (generic vocabulary, not business data). Every entry answered with a
 * public hot.rss feed when checked on 2026-10-14; edit freely, a dead one is skipped at run time.
 */
export const INDUSTRY_SUBREDDITS: Record<Industry, string[]> = {
  "healthcare-dental": ["dentistry"],
  "healthcare-clinic": ["AskDocs"],
  "healthcare-skin": ["IndianSkincareAddicts", "SkincareAddiction"],
  "healthcare-physician": ["AskDocs", "diabetes"],
  "healthcare-physio": ["physicaltherapy", "backpain"],
  "healthcare-homeopathy": ["Homeopathy"],
  "healthcare-ayurveda": ["Ayurveda"],
  fitness: ["Fitness", "yoga"],
  beauty: ["IndianMakeupAddicts", "MakeupAddiction"],
  "real-estate": ["IndianRealEstate", "realestate"],
  education: ["JEENEETards"],
  restaurant: ["IndianFood", "restaurateur"],
  "personal-brand": ["NewTubers", "socialmedia"],
  ecommerce: ["ecommerce"],
  finance: ["IndiaInvestments", "personalfinanceindia"],
};

/** Reddit allows an unauthenticated client roughly one request a minute, so a run makes few. */
const DEFAULT_MAX_REQUESTS = 1;
const REQUEST_SPACING_MS = 1_100;
/** The subreddit set rotates every run window so all of them get a turn (fetches are 3 h apart). */
const ROTATION_MS = 3 * 3_600_000;
/** Hot feeds keep pinned and long-running posts; anything older than this is not "now". */
const MAX_POST_AGE_MS = 3 * 86_400_000;
const MAX_PER_SUBREDDIT = 8;

/** Recurring threads, not trends. */
const RECURRING = /megathread|^\W*(weekly|daily|monthly)\b|daily discussion|weekly discussion|^\W*(discussion|questions?) thread|free talk|self[- ]promo(tion)? (thread|day)/i;

/**
 * Reddit hot feeds (Atom, no key) — what people in an industry's communities are talking about.
 * Each post title becomes a `news` signal tagged with the industry, so only that industry's
 * workspaces see it. The .json endpoint is blocked (403) but .rss is open.
 *
 * Reddit throttles hard: a run asks for one subreddit (TRENDS_REDDIT_MAX_REQUESTS), rotating
 * through the configured ones; a 429 after an earlier success keeps what that returned, and a
 * 403/404 on one subreddit skips it.
 */
export function createRedditSource(spacingMs = REQUEST_SPACING_MS): TrendSource {
  return {
    id: "reddit",
    minIntervalHours: 3,
    enabled: () => process.env.TRENDS_REDDIT_DISABLED !== "true",
    supports: isCountryRegion,
    async fetch({ region, topics, now, fetch, deadline }) {
      const pairs = topics.flatMap((q) => (INDUSTRY_SUBREDDITS[q.topic] ?? []).map((sub) => ({ topic: q.topic, sub })));
      if (!pairs.length) return [];
      const max = Math.max(1, Number(process.env.TRENDS_REDDIT_MAX_REQUESTS) || DEFAULT_MAX_REQUESTS);
      const start = (Math.floor(now.getTime() / ROTATION_MS) * max) % pairs.length;
      const batch = Array.from({ length: Math.min(max, pairs.length) }, (_, i) => pairs[(start + i) % pairs.length]);

      const out: TrendSignalInput[] = [];
      let failure: unknown;
      for (const [i, { topic, sub }] of batch.entries()) {
        if (i > 0) {
          if (Date.now() + spacingMs + SOURCE_REQUEST_TIMEOUT_MS > deadline) break;
          await new Promise((r) => setTimeout(r, spacingMs));
        }
        try {
          const res = await fetchOrThrow(fetch, "reddit", `https://www.reddit.com/r/${encodeURIComponent(sub)}/hot.rss?limit=15`);
          out.push(...parseRedditAtom(await res.text(), region, topic, now));
        } catch (err) {
          if (err instanceof SourceRateLimitedError && out.length > 0) break;
          if (err instanceof SourceRateLimitedError) throw err;
          failure = err; // 403/404/timeout on one subreddit: try the next
        }
      }
      if (!out.length && failure) throw failure;
      return out;
    },
  };
}

export const redditSource = createRedditSource();

/** Posts in a hot feed as signals. Tolerant: junk or a missing field yields fewer signals, never an exception. */
export function parseRedditAtom(xml: string, region: string, topic: string, now = new Date()): TrendSignalInput[] {
  const out: TrendSignalInput[] = [];
  const counts = new Map<string, number>();
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const title = decodeXml(entry.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? "").trim();
    const url = decodeXml(entry.match(/<link[^>]*\shref="([^"]+)"/)?.[1] ?? "");
    if (!title || !url || RECURRING.test(title)) continue;
    const published = Date.parse(entry.match(/<published>([^<]+)<\/published>/)?.[1] ?? "");
    if (Number.isFinite(published) && now.getTime() - published > MAX_POST_AGE_MS) continue;
    const sub = url.match(/\/r\/([^/]+)\//)?.[1];
    const seen = counts.get(sub ?? "") ?? 0;
    if (seen >= MAX_PER_SUBREDDIT) continue;
    counts.set(sub ?? "", seen + 1);
    out.push({
      source: "reddit",
      key: normaliseKey(title),
      title,
      kind: "news",
      region,
      language: "en",
      traffic: 0,
      newsItems: [{ title, url, source: sub ? `r/${sub}` : undefined }],
      imageUrl: null,
      topic,
    });
  }
  return out;
}

export function decodeXml(s: string): string {
  return s
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}
