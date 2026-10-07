/**
 * YouTube Shorts — which short videos in the niche are getting views, locally and this week.
 * Uses the YouTube Data API v3 when YOUTUBE_API_KEY is set; otherwise reads the `ytInitialData`
 * JSON embedded in public search / hashtag pages (Shorts filter). View counts, titles, hashtags
 * and thumbnails come from the same objects the YouTube web app renders.
 */
import { fetchJson, fetchText, extractHashtags, parseCount, signalId } from "../http";
import type { TrendQuery, TrendSignal, TrendSource } from "../types";

/** YouTube search filters: Shorts only, and Shorts uploaded this week. */
const SP_SHORTS = "EgIQCQ%3D%3D";
const SP_SHORTS_THIS_WEEK = "EgQIAxAJ";

interface ShortItem {
  videoId: string;
  title: string;
  views?: number;
  thumbnail?: string;
}

export function extractInitialData(html: string): unknown {
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

type Json = Record<string, unknown>;
const at = (o: unknown, ...path: (string | number)[]): unknown =>
  path.reduce<unknown>((v, k) => (v && typeof v === "object" ? (v as Json)[k as string] : undefined), o);

/** Shorts (and short videos) found anywhere in a ytInitialData tree. */
export function collectShorts(data: unknown): ShortItem[] {
  const out: ShortItem[] = [];
  const seen = new Set<string>();
  const walk = (o: unknown) => {
    if (!o || typeof o !== "object") return;
    const node = o as Json;
    const lockup = node.shortsLockupViewModel as Json | undefined;
    if (lockup) {
      const videoId = (at(lockup, "onTap", "innertubeCommand", "reelWatchEndpoint", "videoId") as string) ?? String(lockup.entityId ?? "").replace(/^shorts-shelf-item-/, "");
      const a11y = String(lockup.accessibilityText ?? "");
      const title = (at(lockup, "overlayMetadata", "primaryText", "content") as string) ?? a11y.replace(/,\s*[^,]*views?\s*[–-].*$/i, "");
      const viewsText = (at(lockup, "overlayMetadata", "secondaryText", "content") as string) ?? a11y.match(/,\s*([^,]*views?)/i)?.[1];
      if (videoId && title && !seen.has(videoId)) {
        seen.add(videoId);
        out.push({ videoId, title, views: parseCount(viewsText), thumbnail: `https://i.ytimg.com/vi/${videoId}/oar2.jpg` /* vertical; hqdefault is letterboxed */ });
      }
    }
    const video = node.videoRenderer as Json | undefined;
    if (video?.videoId && !seen.has(String(video.videoId))) {
      const videoId = String(video.videoId);
      seen.add(videoId);
      out.push({
        videoId,
        title: String(at(video, "title", "runs", 0, "text") ?? ""),
        views: parseCount((at(video, "viewCountText", "simpleText") as string) ?? (at(video, "viewCountText", "runs", 0, "text") as string)),
        thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      });
    }
    for (const k in node) if (k !== "shortsLockupViewModel" && k !== "videoRenderer") walk(node[k]);
  };
  walk(data);
  return out.filter((s) => s.title);
}

function toSignals(items: ShortItem[], locality: TrendSignal["locality"], city: string, fetchedAt: string, kind: TrendSignal["kind"] = "video"): TrendSignal[] {
  const cityRe = city ? new RegExp(`\\b${city}\\b`, "i") : null;
  return items.map((s, i) => ({
    id: signalId("youtube-shorts", s.title),
    source: "youtube-shorts",
    kind,
    title: s.title.slice(0, 200),
    url: `https://www.youtube.com/shorts/${s.videoId}`,
    imageUrl: s.thumbnail,
    imageCredit: "YouTube",
    hashtags: extractHashtags(s.title),
    // Only a video that names the city is local; a city search also returns other cities' videos.
    locality: cityRe?.test(s.title) ? { level: "city", name: city } : locality.level === "city" ? { level: "country", name: "YouTube" } : locality,
    metrics: { views: s.views, rank: i + 1 },
    format: kind === "meme" ? "meme short" : "short video",
    fetchedAt,
  }));
}

/** Shorts for a search query; exported for the meme source. */
export async function searchShorts(query: string, opts: { thisWeek?: boolean; country?: string; signal?: AbortSignal }) {
  const gl = opts.country ? `&gl=${opts.country}` : "";
  return scrape(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=${opts.thisWeek ? SP_SHORTS_THIS_WEEK : SP_SHORTS}${gl}`, opts.signal);
}

export { toSignals as shortsToSignals };

async function scrape(url: string, signal?: AbortSignal) {
  const html = await fetchText(url, { signal, headers: { cookie: "CONSENT=YES+1" } });
  return collectShorts(extractInitialData(html));
}

async function viaDataApi(q: TrendQuery, key: string): Promise<TrendSignal[]> {
  const fetchedAt = new Date().toISOString();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const lists = await Promise.all(
    q.keywords.slice(0, 2).map(async (k) => {
      const search = await fetchJson<{ items?: { id: { videoId: string } }[] }>(
        `https://www.googleapis.com/youtube/v3/search?part=id&type=video&videoDuration=short&order=viewCount&maxResults=15&regionCode=${q.location.country}&publishedAfter=${weekAgo}&q=${encodeURIComponent(k)}&key=${key}`,
        { signal: q.signal },
      );
      const ids = (search.items ?? []).map((i) => i.id.videoId).join(",");
      if (!ids) return [];
      const videos = await fetchJson<{ items?: { id: string; snippet: { title: string; tags?: string[] }; statistics: { viewCount?: string } }[] }>(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${ids}&key=${key}`,
        { signal: q.signal },
      );
      return (videos.items ?? []).map((v) => ({ videoId: v.id, title: v.snippet.title, views: Number(v.statistics.viewCount) || undefined, thumbnail: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` }));
    }),
  );
  return toSignals(lists.flat(), { level: "country", name: q.location.countryName }, q.location.city, fetchedAt);
}

export const youtubeShortsSource: TrendSource = {
  id: "youtube-shorts",
  label: "YouTube Shorts",
  platform: "YouTube",
  async fetch(q: TrendQuery) {
    const key = process.env.YOUTUBE_API_KEY;
    if (key) return { signals: (await viaDataApi(q, key)).slice(0, q.limit), via: "data-api" };

    const fetchedAt = new Date().toISOString();
    const country = { level: "country" as const, name: q.location.countryName };
    const city = q.location.city;
    const [primary, secondary] = q.keywords;
    const jobs: Promise<TrendSignal[]>[] = [
      // Local: what in the niche is watched in this city.
      scrape(`https://www.youtube.com/results?search_query=${encodeURIComponent(`${primary} ${city}`)}&sp=${SP_SHORTS}`, q.signal).then((s) => toSignals(s, { level: "city", name: city }, city, fetchedAt)),
      // Momentum: niche Shorts uploaded this week, nationally.
      scrape(`https://www.youtube.com/results?search_query=${encodeURIComponent(primary)}&sp=${SP_SHORTS_THIS_WEEK}`, q.signal).then((s) => toSignals(s, country, city, fetchedAt)),
      // Evergreen formats under the niche's biggest hashtag.
      scrape(`https://www.youtube.com/hashtag/${encodeURIComponent(q.seedHashtags[0] ?? primary)}/shorts`, q.signal).then((s) => toSignals(s, { level: "global", name: "YouTube" }, city, fetchedAt)),
    ];
    if (secondary) jobs.push(scrape(`https://www.youtube.com/results?search_query=${encodeURIComponent(secondary)}&sp=${SP_SHORTS_THIS_WEEK}`, q.signal).then((s) => toSignals(s, country, city, fetchedAt)));

    const settled = await Promise.allSettled(jobs);
    if (settled.every((s) => s.status === "rejected")) throw (settled[0] as PromiseRejectedResult).reason;
    const seen = new Set<string>();
    const signals = settled
      .flatMap((s) => (s.status === "fulfilled" ? s.value.slice(0, q.limit) : []))
      .filter((s) => (seen.has(s.url!) ? false : (seen.add(s.url!), true)));
    return { signals, via: "public-web" };
  },
};
