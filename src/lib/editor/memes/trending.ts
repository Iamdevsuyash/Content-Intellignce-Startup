/**
 * What is hot on Indian meme pages this week, read from public Reddit feeds (Atom, no key).
 *
 * This is a *signal*, not a source of material: only a post's title, link and rank are kept, never its
 * picture or text, and they are shown to the owner as "seen trending" with a link back. The editor
 * draws its own captions (`catalogue.ts`); a hot post only lifts the format it mentions. Reddit throttles
 * hard (429 after a short burst), so a refresh makes a handful of spaced requests, the result is cached
 * for hours, and a failure falls back to the last good result or to nothing; the editor works without it.
 *
 * Reddit allows an anonymous client roughly one request a minute, so each community is cached on its own:
 * a refresh visits the stale ones oldest first and stops at the first 429, and the next visit carries on
 * with the rest. A few visits fill all of them. Titles pass the trend engine's brand-safety filter plus a
 * meme-specific one (slurs, political slang, rude gestures) before they are kept.
 */
import { decodeXml } from "@/lib/trends/sources/reddit";
import { isObviouslyUnsafe } from "@/lib/trends/safety";
import { fetchOrThrow, SourceRateLimitedError } from "@/lib/trends/sources/types";

/** Indian meme communities, most general first. A dead or private one is skipped at run time. */
export const MEME_SUBREDDITS = ["IndianDankMemes", "indiameme", "IndianMeyMeys", "BollywoodMemes"];

export interface MemeSighting {
  title: string;
  url: string;
  /** "r/IndianDankMemes". */
  source: string;
  /** 1 = the top post of that community this week. */
  rank: number;
}

export interface MemeTrending {
  /** ISO time of the fetch that produced `sightings`. */
  fetchedAt: string;
  /** False when nothing could be read (offline, rate limited, switched off): the editor then ranks by business fit alone. */
  live: boolean;
  sightings: MemeSighting[];
}

const PER_SUBREDDIT = 25;
const REQUEST_SPACING_MS = 1_200;
export const CACHE_TTL_MS = 3 * 3_600_000;
/** After Reddit answers 429, do not ask again for this long (it allows about one request a minute). */
export const FAILURE_BACKOFF_MS = 90_000;
/** Pinned or recurring threads are not memes. */
const RECURRING = /megathread|^\W*(weekly|daily|monthly)\b|rules|^\W*(discussion|questions?) thread|mod(erator)? (post|announcement)/i;

/** What meme titles carry that the trend filter does not catch: slurs (also starred out, "BHO***KE"), rude gestures, political and culture-war slang. */
const MEME_UNSAFE = /🖕|🇵🇰|\w\*{2,}\w|\b(fuck\w*|bitch\w*|slut|chut\w*|madarchod|bhenchod|behenchod|bhosd\w*|gaand\w*|gandu|randi|lund|bsdk|harami|sanghi|bhakt|andhbhakt|libtard|commie|feminis\w*|incel|simp|woke|leftist|rightist|pakistan\w*|khalistan\w*|kashmir\w*|manipur|dalit|brahmin\w*|reservation)\b/i;

/** True when a meme title is fit to show a small business owner. */
export function memeTitleSafe(title: string): boolean {
  return !MEME_UNSAFE.test(title) && !isObviouslyUnsafe(title);
}

export function memeScrapingEnabled(): boolean {
  return process.env.EDITOR_MEMES_SCRAPE_DISABLED !== "true";
}

/** Posts in one community's feed, in rank order. Tolerant: junk yields fewer posts, never an exception. */
export function parseMemeFeed(xml: string, subreddit: string): MemeSighting[] {
  const out: MemeSighting[] = [];
  for (const [, entry] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const title = decodeXml(entry.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? "").replace(/\s+/g, " ").trim();
    const url = decodeXml(entry.match(/<link[^>]*\shref="([^"]+)"/)?.[1] ?? "");
    if (!title || !/^https:\/\/(www\.)?reddit\.com\//.test(url) || RECURRING.test(title) || !memeTitleSafe(title)) continue;
    out.push({ title: title.slice(0, 200), url, source: `r/${subreddit}`, rank: out.length + 1 });
    if (out.length >= PER_SUBREDDIT) break;
  }
  return out;
}

async function fetchCommunity(fetchImpl: typeof fetch, sub: string): Promise<MemeSighting[]> {
  const res = await fetchOrThrow(fetchImpl, "reddit-memes", `https://www.reddit.com/r/${encodeURIComponent(sub)}/top.rss?t=week&limit=${PER_SUBREDDIT}`, { headers: { "User-Agent": "SitareMemeSignals/1.0" } });
  return parseMemeFeed(await res.text(), sub);
}

export interface FetchOptions {
  fetchImpl?: typeof fetch;
  now?: Date;
  subreddits?: string[];
  spacingMs?: number;
}

/**
 * One uncached read of the meme communities. Keeps what earlier requests returned when a later one is
 * throttled; throws only when nothing at all could be read.
 */
export async function fetchMemeTrending({ fetchImpl = fetch, now = new Date(), subreddits = MEME_SUBREDDITS, spacingMs = REQUEST_SPACING_MS }: FetchOptions = {}): Promise<MemeTrending> {
  const sightings: MemeSighting[] = [];
  let failure: unknown;
  for (const [i, sub] of subreddits.entries()) {
    if (i > 0 && spacingMs > 0) await new Promise((r) => setTimeout(r, spacingMs));
    try {
      sightings.push(...(await fetchCommunity(fetchImpl, sub)));
    } catch (err) {
      failure = err;
      if (err instanceof SourceRateLimitedError) break; // asking again only makes it worse
    }
  }
  if (!sightings.length) throw failure ?? new Error("No meme feed returned any posts.");
  return { fetchedAt: now.toISOString(), live: true, sightings };
}

const EMPTY: MemeTrending = { fetchedAt: new Date(0).toISOString(), live: false, sightings: [] };

/** A community's posts and when they were read. An empty list with a recent time marks a dead community, not retried until the TTL passes. */
interface CommunityState {
  sightings: MemeSighting[];
  at: number;
}
const MAX_AGE_MS = 24 * 3_600_000;
const communities = new Map<string, CommunityState>();
const state = { failedAt: 0, inflight: null as Promise<void> | null };

/** Forget everything cached (tests). */
export function resetMemeTrendingCache(): void {
  communities.clear();
  Object.assign(state, { failedAt: 0, inflight: null });
}

async function refresh(stale: string[], { fetchImpl = fetch, spacingMs = REQUEST_SPACING_MS }: FetchOptions, nowMs: number): Promise<void> {
  for (const [i, sub] of stale.entries()) {
    if (i > 0 && spacingMs > 0) await new Promise((r) => setTimeout(r, spacingMs));
    try {
      communities.set(sub, { sightings: await fetchCommunity(fetchImpl, sub), at: nowMs });
    } catch (err) {
      if (err instanceof SourceRateLimitedError) {
        state.failedAt = nowMs;
        return; // the next visit carries on with the rest
      }
      communities.set(sub, { sightings: communities.get(sub)?.sightings ?? [], at: nowMs }); // dead or erroring: keep old posts, wait out the TTL
    }
  }
}

/**
 * The current signal, merged from every community read in the last day. Stale communities are refreshed
 * oldest first, one request at a time, until Reddit asks us to slow down; concurrent callers share one
 * refresh. Never throws: with nothing readable it returns an empty, not-live result.
 */
export async function getMemeTrending(options: FetchOptions & { nowMs?: number } = {}): Promise<MemeTrending> {
  if (!memeScrapingEnabled()) return EMPTY;
  const nowMs = options.nowMs ?? Date.now();
  const names = options.subreddits ?? MEME_SUBREDDITS;
  const readAt = (n: string) => communities.get(n)?.at ?? -Infinity;
  const stale = names.filter((n) => nowMs - readAt(n) >= CACHE_TTL_MS).sort((a, b) => readAt(a) - readAt(b));
  if (stale.length && !state.inflight && !(state.failedAt && nowMs - state.failedAt < FAILURE_BACKOFF_MS)) {
    state.inflight = refresh(stale, options, nowMs).finally(() => {
      state.inflight = null;
    });
  }
  await state.inflight;

  const live = names.flatMap((n) => {
    const c = communities.get(n);
    return c && nowMs - c.at < MAX_AGE_MS ? [c] : [];
  });
  const sightings = live.flatMap((c) => c.sightings);
  if (!sightings.length) return EMPTY;
  return { fetchedAt: new Date(Math.max(...live.map((c) => c.at))).toISOString(), live: true, sightings };
}
