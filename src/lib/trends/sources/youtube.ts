import type { TrendSignalInput } from "@/lib/types";
import { normaliseKey } from "../normalise";
import { isCountryRegion } from "../regions";
import { fetchOrThrow, type TrendSource } from "./types";

interface YoutubeVideo {
  id?: string;
  snippet?: {
    title?: string;
    channelTitle?: string;
    defaultLanguage?: string;
    defaultAudioLanguage?: string;
    thumbnails?: Record<string, { url?: string } | undefined>;
  };
  statistics?: { viewCount?: string };
}

/**
 * YouTube Data API v3 "most popular" chart — official, free with an API key (1 quota unit per
 * call, 10,000 units/day by default). One request per country region. Needs YOUTUBE_API_KEY,
 * which is not the YOUTUBE_CLIENT_ID/SECRET OAuth pair used for publishing. The key travels in
 * the query string, so errors (which name only the source and status) must never include the URL.
 */
export const youtubeSource: TrendSource = {
  id: "youtube",
  minIntervalHours: 3,
  enabled: () => Boolean(process.env.YOUTUBE_API_KEY) && process.env.TRENDS_YOUTUBE_DISABLED !== "true",
  supports: isCountryRegion,
  async fetch({ region, fetch }) {
    const params = new URLSearchParams({
      part: "snippet,statistics",
      chart: "mostPopular",
      regionCode: region,
      maxResults: "25",
      key: process.env.YOUTUBE_API_KEY ?? "",
    });
    const res = await fetchOrThrow(fetch, "youtube", `https://www.googleapis.com/youtube/v3/videos?${params}`);
    return parseYoutubeMostPopular(await res.text(), region);
  },
};

export function parseYoutubeMostPopular(body: string, region: string): TrendSignalInput[] {
  let videos: YoutubeVideo[] = [];
  try {
    const parsed = JSON.parse(body) as { items?: unknown };
    videos = Array.isArray(parsed.items) ? (parsed.items as YoutubeVideo[]) : [];
  } catch {
    return [];
  }
  const out: TrendSignalInput[] = [];
  for (const v of videos) {
    const title = v?.snippet?.title?.trim();
    if (!title) continue;
    const views = Number(v.statistics?.viewCount);
    const thumb = v.snippet?.thumbnails?.medium ?? v.snippet?.thumbnails?.high;
    out.push({
      source: "youtube",
      key: normaliseKey(title),
      title,
      kind: "topic",
      region,
      language: (v.snippet?.defaultAudioLanguage ?? v.snippet?.defaultLanguage ?? "en").split("-")[0].toLowerCase() || "en",
      traffic: Number.isFinite(views) && views > 0 ? Math.round(views) : 0,
      newsItems: v.id ? [{ title, url: `https://www.youtube.com/watch?v=${v.id}`, source: v.snippet?.channelTitle }] : [],
      imageUrl: thumb?.url || null,
    });
  }
  return out;
}
