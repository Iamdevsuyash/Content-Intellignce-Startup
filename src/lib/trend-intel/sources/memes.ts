/**
 * Memes — which jokes and meme templates people are remixing right now:
 *  - Reddit meme communities (country-specific ones first), top of the day, with images.
 *  - imgflip's most-captioned templates (public JSON), i.e. the formats people reuse.
 *  - Meme Shorts uploaded this week on YouTube (local language queries), with view counts.
 * Any one route is enough; Reddit throttles anonymous clients and imgflip is blocked on some networks.
 * The images are third-party: Sitare uses the *format* and the joke structure, and only shows
 * the picture as a reference unless the business explicitly imports it (with attribution).
 */
import { fetchJson, signalId } from "../http";
import type { TrendQuery, TrendSignal, TrendSource } from "../types";
import { fetchSubreddits } from "./reddit";
import { searchShorts, shortsToSignals } from "./youtube";

/** YouTube searches for this week's meme Shorts, per country. */
const MEME_QUERIES: Record<string, string[]> = {
  IN: ["indian meme trend", "desi meme template"],
  default: ["meme trend"],
};

const MEME_SUBS: Record<string, string[]> = {
  IN: ["IndianDankMemes", "indiameme", "SaimanSays"],
  default: ["memes", "dankmemes"],
};
const TEMPLATE_SUB = "MemeTemplatesOfficial";

interface ImgflipMeme {
  id: string;
  name: string;
  url: string;
  box_count: number;
  captions?: number;
}

export function parseImgflip(json: { success?: boolean; data?: { memes?: ImgflipMeme[] } }, fetchedAt: string): TrendSignal[] {
  return (json.data?.memes ?? []).map((m, i) => ({
    id: signalId("memes", m.name),
    source: "memes" as const,
    kind: "meme" as const,
    title: m.name,
    summary: `Popular meme template with ${m.box_count} text boxes.`,
    url: `https://imgflip.com/meme/${m.id}`,
    imageUrl: m.url,
    imageCredit: "imgflip meme template",
    hashtags: [],
    locality: { level: "global" as const, name: "Internet" },
    metrics: { rank: i + 1, posts: m.captions },
    format: `meme template, ${m.box_count} panels`,
    fetchedAt,
  }));
}

export const memesSource: TrendSource = {
  id: "memes",
  label: "Memes & templates",
  platform: "Reddit / imgflip",
  async fetch(q: TrendQuery) {
    const fetchedAt = new Date().toISOString();
    const local = MEME_SUBS[q.location.country] ?? [];
    const subs = [...local, ...MEME_SUBS.default, TEMPLATE_SUB];
    const locality: Record<string, TrendSignal["locality"]> = Object.fromEntries(local.map((s) => [s.toLowerCase(), { level: "country" as const, name: q.location.countryName }]));

    const queries = MEME_QUERIES[q.location.country] ?? MEME_QUERIES.default;
    const countryLocality = { level: "country" as const, name: q.location.countryName };
    const [reddit, imgflip, youtube] = await Promise.allSettled([
      fetchSubreddits({ subreddits: subs, locality, window: "day", limit: Math.min(50, q.limit * 2), kind: "meme", signal: q.signal }),
      fetchJson<{ success?: boolean; data?: { memes?: ImgflipMeme[] } }>("https://api.imgflip.com/get_memes", { signal: q.signal, attempts: 1, timeoutMs: 8_000, ttlMs: 6 * 3600_000 }),
      Promise.all(queries.map((query) => searchShorts(query, { thisWeek: true, country: q.location.country, signal: q.signal }))).then((lists) =>
        shortsToSignals(lists.flat(), countryLocality, q.location.city, fetchedAt, "meme"),
      ),
    ]);
    if (reddit.status === "rejected" && imgflip.status === "rejected" && youtube.status === "rejected") throw reddit.reason;

    const signals: TrendSignal[] = [];
    const via: string[] = [];
    if (reddit.status === "fulfilled") {
      via.push(`reddit-${reddit.value.via}`);
      signals.push(
        ...reddit.value.signals
          .filter((s) => s.imageUrl) // a meme without its picture is not reusable
          .map((s) => ({ ...s, id: signalId("memes", s.title), source: "memes" as const, format: s.summary?.toLowerCase().includes(TEMPLATE_SUB.toLowerCase()) ? "meme template" : "meme" })),
      );
    }
    if (imgflip.status === "fulfilled") {
      via.push("imgflip");
      signals.push(...parseImgflip(imgflip.value, fetchedAt).slice(0, q.limit));
    }
    if (youtube.status === "fulfilled") {
      via.push("youtube");
      const seen = new Set<string>();
      signals.push(
        ...youtube.value
          .filter((s) => (seen.has(s.url!) ? false : (seen.add(s.url!), true)))
          .map((s) => ({ ...s, id: signalId("memes", s.title), source: "memes" as const }))
          .slice(0, q.limit),
      );
    }
    return { signals, via: via.join("+") };
  },
};
