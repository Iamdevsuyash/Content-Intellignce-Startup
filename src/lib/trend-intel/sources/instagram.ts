/**
 * Instagram hashtags and top posts, tried in order:
 *  1. Graph API Hashtag Search (official; IG_ACCESS_TOKEN + IG_USER_ID of a business account,
 *     30 unique hashtags / 7 days) → top media with likes, comments and captions.
 *  2. The public web endpoint the Instagram site uses (often blocked for servers; one quick try).
 *  3. best-hashtags.com — Instagram post counts for related hashtags, for the niche and the city.
 * The route that answered is reported as `via`, so the UI shows how fresh the data is.
 */
import { decodeEntities, extractHashtags, fetchJson, fetchText, signalId, stripTags } from "../http";
import type { TrendQuery, TrendSignal, TrendSource } from "../types";

const GRAPH = "https://graph.facebook.com/v21.0";

interface GraphMedia {
  caption?: string;
  like_count?: number;
  comments_count?: number;
  media_type?: string;
  permalink?: string;
  timestamp?: string;
  media_url?: string;
}

async function viaGraphApi(q: TrendQuery, token: string, userId: string): Promise<TrendSignal[]> {
  const fetchedAt = new Date().toISOString();
  const tags = q.seedHashtags.slice(0, 3);
  const lists = await Promise.all(
    tags.map(async (tag) => {
      const search = await fetchJson<{ data?: { id: string }[] }>(`${GRAPH}/ig_hashtag_search?user_id=${userId}&q=${encodeURIComponent(tag)}&access_token=${token}`, { signal: q.signal, ttlMs: 24 * 3600_000 });
      const id = search.data?.[0]?.id;
      if (!id) return [];
      const media = await fetchJson<{ data?: GraphMedia[] }>(
        `${GRAPH}/${id}/top_media?user_id=${userId}&fields=caption,like_count,comments_count,media_type,permalink,timestamp,media_url&limit=25&access_token=${token}`,
        { signal: q.signal },
      );
      return (media.data ?? []).map((m, i) => postSignal(m.caption ?? `#${tag}`, m, tag, i, fetchedAt));
    }),
  );
  return lists.flat();
}

function postSignal(caption: string, m: GraphMedia, tag: string, i: number, fetchedAt: string): TrendSignal {
  const title = caption.split("\n")[0].slice(0, 160) || `#${tag}`;
  return {
    id: signalId("instagram", title),
    source: "instagram",
    kind: m.media_type === "VIDEO" ? "video" : "topic",
    title,
    summary: caption.slice(0, 300),
    url: m.permalink,
    imageUrl: m.media_type === "VIDEO" ? undefined : m.media_url,
    imageCredit: "Instagram",
    hashtags: extractHashtags(caption).slice(0, 15),
    locality: { level: "global", name: "Instagram" },
    metrics: { posts: m.like_count, comments: m.comments_count, rank: i + 1 },
    format: m.media_type === "VIDEO" ? "reel" : m.media_type === "CAROUSEL_ALBUM" ? "carousel" : "image",
    publishedAt: m.timestamp,
    fetchedAt,
  };
}

/** The web app's tag endpoint. Returns null when blocked (login wall, 4xx, network). */
async function viaPublicWeb(q: TrendQuery): Promise<TrendSignal[] | null> {
  const fetchedAt = new Date().toISOString();
  const tag = q.seedHashtags[0];
  if (!tag) return null;
  try {
    const json = await fetchJson<{ data?: { media_count?: number; top?: { sections?: { layout_content?: { medias?: { media: { caption?: { text?: string }; like_count?: number; comment_count?: number; code?: string; media_type?: number } }[] } }[] } } }>(
      `https://i.instagram.com/api/v1/tags/web_info/?tag_name=${encodeURIComponent(tag)}`,
      { signal: q.signal, attempts: 1, timeoutMs: 6_000, headers: { "x-ig-app-id": "936619743392459" } },
    );
    const medias = (json.data?.top?.sections ?? []).flatMap((s) => s.layout_content?.medias ?? []).map((m) => m.media);
    if (!medias.length) return null;
    return medias.map((m, i) =>
      postSignal(m.caption?.text ?? `#${tag}`, { like_count: m.like_count, comments_count: m.comment_count, permalink: m.code ? `https://www.instagram.com/p/${m.code}/` : undefined, media_type: m.media_type === 2 ? "VIDEO" : "IMAGE" }, tag, i, fetchedAt),
    );
  } catch {
    return null;
  }
}

/** best-hashtags.com tables: rank, #tag, Instagram post count. */
export function parseBestHashtags(html: string): { tag: string; posts: number }[] {
  const rows = [...html.matchAll(/<td>\s*<a href="hashtag\/[^"]*">#([^<]+)<\/a>\s*<\/td>\s*<td>([\d,]+)<\/td>/g)];
  const seen = new Set<string>();
  return rows
    .map((m) => ({ tag: decodeEntities(m[1]).toLowerCase(), posts: Number(m[2].replace(/,/g, "")) }))
    .filter((r) => (seen.has(r.tag) ? false : (seen.add(r.tag), true)));
}

/** The "copy these" block: the site's 30 best tags for the seed, in order. */
export function parseBestHashtagsCopyList(html: string): string[] {
  const m = html.match(/<p1>([\s\S]*?)<\/p1>/);
  return m ? extractHashtags(stripTags(m[1])) : [];
}

async function viaBestHashtags(q: TrendQuery): Promise<TrendSignal[]> {
  const fetchedAt = new Date().toISOString();
  const citySlug = q.location.city.toLowerCase().replace(/[^a-z]/g, "");
  const pages: { tag: string; locality: TrendSignal["locality"] }[] = [
    ...q.seedHashtags.slice(0, 2).map((tag) => ({ tag, locality: { level: "global" as const, name: "Instagram" } })),
    ...(citySlug ? [{ tag: citySlug, locality: { level: "city" as const, name: q.location.city } }] : []),
  ];
  const settled = await Promise.allSettled(
    pages.map(async (p) => {
      const html = await fetchText(`https://best-hashtags.com/hashtag/${encodeURIComponent(p.tag)}/`, { signal: q.signal, ttlMs: 12 * 3600_000 });
      const counts = new Map(parseBestHashtags(html).map((r) => [r.tag, r.posts]));
      const ordered = [...new Set([...parseBestHashtagsCopyList(html), ...counts.keys()])];
      return ordered.map((tag, i) => ({
        id: signalId("instagram", `#${tag}`),
        source: "instagram" as const,
        kind: "hashtag" as const,
        title: `#${tag}`,
        summary: counts.get(tag) ? `${counts.get(tag)!.toLocaleString("en-IN")} Instagram posts; related to #${p.tag}.` : `Popular with #${p.tag}.`,
        url: `https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}/`,
        hashtags: [tag],
        locality: p.locality,
        metrics: { posts: counts.get(tag), rank: i + 1 },
        fetchedAt,
      }));
    }),
  );
  if (settled.every((s) => s.status === "rejected")) throw (settled[0] as PromiseRejectedResult).reason;
  const seen = new Set<string>();
  return settled.flatMap((s) => (s.status === "fulfilled" ? s.value : [])).filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}

export const instagramSource: TrendSource = {
  id: "instagram",
  label: "Instagram hashtags",
  platform: "Instagram",
  async fetch(q: TrendQuery) {
    const token = process.env.IG_ACCESS_TOKEN;
    const userId = process.env.IG_USER_ID;
    if (token && userId) return { signals: (await viaGraphApi(q, token, userId)).slice(0, q.limit * 2), via: "graph-api" };
    const web = await viaPublicWeb(q);
    if (web?.length) return { signals: web.slice(0, q.limit * 2), via: "public-web" };
    return { signals: (await viaBestHashtags(q)).slice(0, q.limit * 2), via: "best-hashtags" };
  },
};
