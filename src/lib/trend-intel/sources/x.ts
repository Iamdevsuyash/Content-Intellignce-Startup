/**
 * X (Twitter) trending topics. The official trends endpoint needs a paid API tier, so this reads
 * the public trend archives: trends24.in (hourly snapshots per country and major city — the
 * number of hourly lists a trend appears in is its persistence) with getdaytrends.com as a
 * fallback. City pages are used when the business's city has one.
 */
import { decodeEntities, fetchText, signalId, stripTags } from "../http";
import type { TrendQuery, TrendSignal, TrendSource } from "../types";

const slug = (s: string) => s.toLowerCase().trim().replace(/\s+/g, "-").replace(/[^a-z-]/g, "");

const COUNTRY_SLUGS: Record<string, string> = { IN: "india", US: "united-states", GB: "united-kingdom", CA: "canada", AU: "australia", AE: "united-arab-emirates" };

/**
 * trends24 lists one `<ol class=trend-card__list>` per hourly snapshot, newest first. Rank comes
 * from the newest list; persistence counts in how many snapshots the trend appears.
 */
export function parseTrends24(html: string, locality: TrendSignal["locality"], fetchedAt: string): TrendSignal[] {
  const cards = [...html.matchAll(/<ol class=["']?trend-card__list["']?>([\s\S]*?)<\/ol>/g)].map((m) =>
    [...m[1].matchAll(/<a [^>]*class=["']?trend-link["']?[^>]*>([\s\S]*?)<\/a>(?:<span class=["']?tweet-count["']?[^>]*data-count=["']?(\d*)["']?)?/g)].map((t) => ({
      name: stripTags(t[1]),
      count: t[2] ? Number(t[2]) : undefined,
    })),
  );
  if (!cards.length) return [];
  const persistence = new Map<string, number>();
  for (const card of cards) for (const t of card) persistence.set(t.name, (persistence.get(t.name) ?? 0) + 1);
  return cards[0].map((t, i) => toSignal(t.name, i + 1, persistence.get(t.name), t.count, locality, fetchedAt));
}

export function parseGetDayTrends(html: string, locality: TrendSignal["locality"], fetchedAt: string): TrendSignal[] {
  const rows = [...html.matchAll(/<td class="main"><a[^>]*href="[^"]*\/trend\/[^"]*"[^>]*>([\s\S]*?)<\/a>/g)];
  return rows.map((m, i) => toSignal(stripTags(m[1]), i + 1, undefined, undefined, locality, fetchedAt));
}

function toSignal(name: string, rank: number, hours: number | undefined, count: number | undefined, locality: TrendSignal["locality"], fetchedAt: string): TrendSignal {
  const title = decodeEntities(name);
  return {
    id: signalId("x", title),
    source: "x",
    kind: title.startsWith("#") ? "hashtag" : "topic",
    title,
    url: `https://x.com/search?q=${encodeURIComponent(title)}`,
    hashtags: title.startsWith("#") ? [title.slice(1).toLowerCase()] : [],
    locality,
    metrics: { rank, persistenceHours: hours, posts: count || undefined },
    fetchedAt,
  };
}

export const xSource: TrendSource = {
  id: "x",
  label: "X (Twitter) trends",
  platform: "X",
  async fetch(q: TrendQuery) {
    const country = COUNTRY_SLUGS[q.location.country];
    if (!country) return { signals: [], via: "unsupported-country" };
    const fetchedAt = new Date().toISOString();
    const countryLocality = { level: "country" as const, name: q.location.countryName };
    const cityLocality = { level: "city" as const, name: q.location.city };

    const [city, national] = await Promise.allSettled([
      q.location.city ? fetchText(`https://trends24.in/${country}/${slug(q.location.city)}/`, { signal: q.signal, attempts: 1 }) : Promise.reject(new Error("no city")),
      fetchText(`https://trends24.in/${country}/`, { signal: q.signal }),
    ]);

    const signals: TrendSignal[] = [];
    // trends24 serves the country page for unknown cities; only trust it when the title names the city.
    if (city.status === "fulfilled" && new RegExp(`<title>${q.location.city}`, "i").test(city.value)) {
      signals.push(...parseTrends24(city.value, cityLocality, fetchedAt).slice(0, q.limit));
    }
    if (national.status === "fulfilled") signals.push(...parseTrends24(national.value, countryLocality, fetchedAt).slice(0, q.limit));
    if (signals.length) return { signals: dedupe(signals), via: "trends24" };

    const html = await fetchText(`https://getdaytrends.com/${country}/`, { signal: q.signal });
    return { signals: parseGetDayTrends(html, countryLocality, fetchedAt).slice(0, q.limit), via: "getdaytrends" };
  },
};

function dedupe(signals: TrendSignal[]) {
  const seen = new Set<string>();
  return signals.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}
