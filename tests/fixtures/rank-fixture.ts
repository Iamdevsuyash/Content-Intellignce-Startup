/**
 * A fixed set of signals used by the rank regression tests: v1 must keep producing exactly the
 * same ranking, and v2 is checked against the same input.
 */
import { signalId } from "../../src/lib/trend-intel/text";
import type { TrendSignal } from "../../src/lib/trend-intel/types";

export const FIXTURE_NOW = Date.parse("2026-10-18T10:00:00Z");
const fetchedAt = new Date(FIXTURE_NOW).toISOString();
const CITY = { level: "city" as const, name: "Pune" };
const STATE = { level: "region" as const, name: "Maharashtra" };
const COUNTRY = { level: "country" as const, name: "India" };
const GLOBAL = { level: "global" as const, name: "Instagram" };

function s(source: TrendSignal["source"], title: string, p: Partial<TrendSignal> = {}): TrendSignal {
  return { id: signalId(source, title), source, kind: "topic", title, hashtags: [], locality: COUNTRY, metrics: {}, fetchedAt, ...p };
}

export const FIXTURE_SIGNALS: TrendSignal[] = [
  s("google-trends", "diwali sale 2026", { kind: "search", locality: STATE, metrics: { searches: 200_000, rank: 1 } }),
  s("google-trends", "ind vs aus", { kind: "search", locality: STATE, metrics: { searches: 1_000_000, rank: 2 } }),
  s("google-trends", "dental camp pune", { kind: "search", locality: STATE, metrics: { searches: 5_000, rank: 3 } }),
  s("google-trends", "murder case kanpur", { kind: "search", locality: COUNTRY, metrics: { searches: 50_000, rank: 4 } }),
  s("google-news", "Diwali sale in Pune markets - Local Times", { kind: "news", locality: CITY, metrics: { rank: 1 }, publishedAt: "2026-10-17T08:00:00Z" }),
  s("google-news", "Free dental camp at Kothrud draws families", { kind: "news", locality: CITY, metrics: { rank: 2 }, publishedAt: "2026-10-10T08:00:00Z" }),
  s("google-news", "Pune metro extension old story", { kind: "news", locality: CITY, metrics: { rank: 3 }, publishedAt: "2026-09-01T08:00:00Z" }),
  s("google-suggest", "teeth whitening cost in pune", { kind: "search", locality: CITY, metrics: { rank: 1 } }),
  s("google-suggest", "dentist near kothrud pune", { kind: "search", locality: CITY, metrics: { rank: 2 } }),
  s("x", "#DiwaliSale", { kind: "hashtag", locality: CITY, metrics: { rank: 3, persistenceHours: 6 }, hashtags: ["diwalisale"] }),
  s("x", "#IndVsAus", { kind: "hashtag", locality: COUNTRY, metrics: { rank: 1, persistenceHours: 10 }, hashtags: ["indvsaus"] }),
  s("instagram", "#dentist", { kind: "hashtag", locality: GLOBAL, metrics: { posts: 90_000_000 }, hashtags: ["dentist"] }),
  s("instagram", "#punediaries", { kind: "hashtag", locality: CITY, metrics: { posts: 400_000 }, hashtags: ["punediaries"] }),
  s("local-conditions", "Poor air quality in Pune today", { kind: "condition", locality: CITY, metrics: { intensity: 69, rank: 1 } }),
  s("calendar", "Diwali", { kind: "event", locality: COUNTRY, metrics: { intensity: 72, rank: 1 }, affinity: 0.7 }),
  s("youtube-shorts", "Teeth whitening at home myth or fact", { kind: "video", locality: COUNTRY, metrics: { views: 2_700_000, rank: 1 } }),
  s("youtube-shorts", "Dentist reacts to braces", { kind: "video", locality: COUNTRY, metrics: { views: 40_000, rank: 2 } }),
];

export const FIXTURE_KEYWORDS = ["dental", "dentist", "teeth", "teeth whitening", "braces", "camp"];
