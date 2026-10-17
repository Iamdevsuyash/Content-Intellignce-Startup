/**
 * Reddit — what the city, the country and the industry's communities are talking about, plus
 * meme subreddits for the meme source. Uses the official OAuth API (scores and comment counts)
 * when REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET are set, otherwise the public RSS feeds. Several
 * subreddits are combined in one multireddit request because anonymous access is rate-limited.
 */
import { decodeEntities, fetchJson, fetchText, signalId, stripTags, xmlAttr, xmlBlocks, xmlText } from "../http";
import type { LocalityLevel, TrendQuery, TrendSignal, TrendSource } from "../types";

export interface RedditFetchOptions {
  subreddits: string[];
  /** Locality per subreddit (lowercase name); others are global. */
  locality: Record<string, { level: LocalityLevel; name: string }>;
  window: "day" | "week";
  limit: number;
  kind: TrendSignal["kind"];
  signal?: AbortSignal;
}

interface RedditPost {
  title: string;
  permalink: string;
  subreddit: string;
  score: number;
  num_comments: number;
  url?: string;
  thumbnail?: string;
  post_hint?: string;
  selftext?: string;
  created_utc: number;
  over_18?: boolean;
  preview?: { images?: { source?: { url?: string } }[] };
}

const g = globalThis as unknown as { __sitareRedditToken?: { token: string; expires: number } };

async function oauthToken(signal?: AbortSignal): Promise<string | null> {
  const id = process.env.REDDIT_CLIENT_ID;
  const secret = process.env.REDDIT_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (g.__sitareRedditToken && g.__sitareRedditToken.expires > Date.now() + 60_000) return g.__sitareRedditToken.token;
  const res = await fetch("https://www.reddit.com/api/v1/access_token", {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "sitare-trends/1.0",
    },
    body: "grant_type=client_credentials",
    signal,
  });
  if (!res.ok) throw new Error(`Reddit OAuth ${res.status}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  g.__sitareRedditToken = { token: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

export function parseRedditRss(xml: string, opts: Pick<RedditFetchOptions, "locality" | "kind">, fetchedAt: string): TrendSignal[] {
  return xmlBlocks(xml, "entry").flatMap((entry, i) => {
    const title = xmlText(entry, "title");
    if (!title) return [];
    const sub = (xmlAttr(entry, "category", "term") ?? "").toLowerCase();
    const html = decodeEntities(xmlText(entry, "content") ?? "");
    const image = xmlAttr(entry, "media:thumbnail", "url") ?? html.match(/<img src="([^"]+)"/)?.[1];
    const text = stripTags(html.replace(/submitted by[\s\S]*$/, ""));
    return [toSignal({ title, sub, url: xmlAttr(entry, "link", "href"), image, text, published: xmlText(entry, "published"), rank: i + 1 }, opts, fetchedAt)];
  });
}

export function parseRedditJson(json: { data?: { children?: { data: RedditPost }[] } }, opts: Pick<RedditFetchOptions, "locality" | "kind">, fetchedAt: string): TrendSignal[] {
  return (json.data?.children ?? [])
    .map((c) => c.data)
    .filter((p) => !p.over_18)
    .map((p, i) =>
      toSignal(
        {
          title: decodeEntities(p.title),
          sub: p.subreddit.toLowerCase(),
          url: `https://www.reddit.com${p.permalink}`,
          image: p.post_hint === "image" ? p.url : decodeEntities(p.preview?.images?.[0]?.source?.url ?? "") || undefined,
          text: p.selftext?.slice(0, 300),
          published: new Date(p.created_utc * 1000).toISOString(),
          rank: i + 1,
          score: p.score,
          comments: p.num_comments,
        },
        opts,
        fetchedAt,
      ),
    );
}

function toSignal(
  p: { title: string; sub: string; url?: string; image?: string; text?: string; published?: string; rank: number; score?: number; comments?: number },
  opts: Pick<RedditFetchOptions, "locality" | "kind">,
  fetchedAt: string,
): TrendSignal {
  return {
    id: signalId("reddit", p.title),
    source: "reddit",
    kind: opts.kind,
    title: p.title.slice(0, 240),
    summary: p.text ? `r/${p.sub}: ${p.text.slice(0, 280)}` : `r/${p.sub}`,
    url: p.url,
    imageUrl: p.image && /^https:\/\/(i|preview|external-preview)\.redd\.it\//.test(p.image) ? p.image : undefined,
    imageCredit: p.image ? `r/${p.sub} on Reddit` : undefined,
    hashtags: [],
    locality: opts.locality[p.sub] ?? { level: "global", name: "Reddit" },
    metrics: { rank: p.rank, posts: p.score, comments: p.comments },
    publishedAt: p.published,
    fetchedAt,
  };
}

/** Top posts of several subreddits in one request. */
export async function fetchSubreddits(opts: RedditFetchOptions): Promise<{ signals: TrendSignal[]; via: string }> {
  const multi = opts.subreddits.join("+");
  const fetchedAt = new Date().toISOString();
  const token = await oauthToken(opts.signal).catch(() => null);
  if (token) {
    const json = await fetchJson<{ data?: { children?: { data: RedditPost }[] } }>(
      `https://oauth.reddit.com/r/${multi}/top?t=${opts.window}&limit=${opts.limit}&raw_json=1`,
      { headers: { authorization: `Bearer ${token}`, "user-agent": "sitare-trends/1.0" }, signal: opts.signal },
    );
    return { signals: parseRedditJson(json, opts, fetchedAt), via: "oauth-api" };
  }
  const xml = await fetchText(`https://www.reddit.com/r/${multi}/top/.rss?t=${opts.window}&limit=${opts.limit}`, { signal: opts.signal, attempts: 3 });
  return { signals: parseRedditRss(xml, opts, fetchedAt), via: "rss" };
}

const COUNTRY_SUBS: Record<string, string> = { IN: "india", US: "news", GB: "unitedkingdom", CA: "canada", AU: "australia" };

export function citySubreddit(city: string) {
  return city.toLowerCase().replace(/[^a-z]/g, "");
}

export const redditSource: TrendSource = {
  id: "reddit",
  label: "Reddit",
  platform: "Reddit",
  async fetch(q: TrendQuery) {
    const city = q.location.targets?.reddit[0] ?? (q.location.targets ? "" : citySubreddit(q.location.city));
    const country = COUNTRY_SUBS[q.location.country];
    const subs = [city, country, ...q.subreddits].filter(Boolean) as string[];
    const locality: RedditFetchOptions["locality"] = city ? { [city]: { level: "city", name: q.location.city } } : {};
    if (country) locality[country] = { level: "country", name: q.location.countryName };
    return fetchSubreddits({ subreddits: subs, locality, window: "week", limit: Math.min(50, q.limit * 2), kind: "topic", signal: q.signal });
  },
};
