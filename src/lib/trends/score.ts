import type { TrendSignal } from "@/lib/types";

/**
 * Turns a stored signal into the Trend metrics the rest of Sitare uses (trendScore, growthRate,
 * history, competition). Pure functions. The inputs are coarse (Google traffic buckets, news
 * presence, days to a festival), so these are engineering heuristics, not verified models — see
 * docs/research/TREND_SOURCES.md → Gaps.
 */

const HOUR = 3_600_000;

/** Freshness half-life in hours. Topics decay from when they leave the Google feed; news from when it was first seen. */
export const HALF_LIFE_HOURS = { topic: 24, news: 24, demand: 72, local: 12 } as const;

/** Seasonal content is worth planning this many days ahead of the event. */
export const SEASONAL_LEAD_DAYS = 21;

/** Share of businesses already posting on a kind of trend (no measured data yet). */
export const DEFAULT_COMPETITION = { topic: 55, news: 40, seasonal: 65, demand: 50, local: 35 } as const;

/**
 * Highest traffic index a source can reach. YouTube reports view counts (millions for a chart
 * video), which are not comparable with Google's search buckets and would outrank every search trend.
 */
export const TRAFFIC_INDEX_CAP: Partial<Record<TrendSignal["source"], number>> = { youtube: 60 };

export interface SignalScore {
  trendScore: number;
  growthRate: number;
  competition: number;
  /** 0-1; 0 means the signal is no longer worth acting on. */
  freshness: number;
  /** 12 points, oldest first, 0-100. */
  history: number[];
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

/** log-scaled search traffic: 100 → 33, 1,000 → 50, 10,000 → 67, 1,000,000 → 100. */
export function trafficIndex(traffic: number): number {
  return traffic > 0 ? Math.round(clamp((Math.log10(traffic) / 6) * 100, 0, 100)) : 0;
}

/** Days from `now` to an ISO date (negative once it has passed). */
export function daysUntil(isoDate: string, now: Date): number {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((Date.parse(`${isoDate}T00:00:00Z`) - today) / (24 * HOUR));
}

/** 1 within two days of the event, falling linearly to 0.2 at the lead time; 0 after it. */
export function seasonalRamp(days: number): number {
  if (days < 0) return 0;
  if (days <= 2) return 1;
  return clamp(1 - ((days - 2) / (SEASONAL_LEAD_DAYS - 2)) * 0.8, 0.2, 1);
}

export function scoreSignal(signal: TrendSignal, now: Date): SignalScore {
  if (signal.kind === "seasonal" && signal.eventDate) {
    const days = daysUntil(signal.eventDate, now);
    const ramp = seasonalRamp(days);
    return {
      trendScore: days < 0 ? 0 : Math.round(40 + 50 * ramp),
      growthRate: Math.round(ramp * 90),
      competition: DEFAULT_COMPETITION.seasonal,
      freshness: ramp,
      // The approach to the event, one point per day.
      history: Array.from({ length: 12 }, (_, i) => Math.round(seasonalRamp(days + 11 - i) * 100)),
    };
  }

  const hoursSinceSeen = (now.getTime() - Date.parse(signal.lastSeenAt)) / HOUR;
  const ageHours = (now.getTime() - Date.parse(signal.firstSeenAt)) / HOUR;

  if (signal.kind === "demand") {
    // Local search demand is evergreen: it decays slowly from when it was last seen, and repeat sightings raise it.
    const freshness = 0.5 ** (Math.max(hoursSinceSeen, 0) / HALF_LIFE_HOURS.demand);
    return {
      trendScore: Math.round((45 + Math.min(signal.seenCount, 5) * 3) * freshness),
      growthRate: 20,
      competition: DEFAULT_COMPETITION.demand,
      freshness,
      history: presenceHistory(signal, now, 45),
    };
  }

  if (signal.kind === "local") {
    // Weather and air: as strong as the condition (stored as traffic, 0-100), gone half a day after the last reading.
    const freshness = 0.5 ** (Math.max(hoursSinceSeen, 0) / HALF_LIFE_HOURS.local);
    return {
      trendScore: Math.round(clamp(signal.traffic, 0, 100) * freshness),
      growthRate: ageHours < 24 ? 50 : 15,
      competition: DEFAULT_COMPETITION.local,
      freshness,
      history: presenceHistory(signal, now, clamp(signal.traffic, 0, 100)),
    };
  }
  if (signal.kind === "news") {
    const freshness = 0.5 ** (Math.max(ageHours, 0) / HALF_LIFE_HOURS.news);
    return {
      trendScore: Math.round((50 + Math.min(signal.seenCount, 5) * 4) * freshness),
      growthRate: ageHours < 24 ? 60 : 10,
      competition: DEFAULT_COMPETITION.news,
      freshness,
      history: presenceHistory(signal, now, 50),
    };
  }

  const freshness = 0.5 ** (Math.max(hoursSinceSeen, 0) / HALF_LIFE_HOURS.topic);
  return {
    trendScore: Math.round((30 + Math.min(trafficIndex(signal.traffic), TRAFFIC_INDEX_CAP[signal.source] ?? 100) * 0.7) * freshness),
    growthRate: velocity(signal, now, ageHours),
    competition: DEFAULT_COMPETITION.topic,
    freshness,
    history: presenceHistory(signal, now),
  };
}

/**
 * Growth %: peak traffic in the last 6 hours vs the average of the 24 hours before that.
 * A signal younger than a day with no earlier observations counts as +100% (new).
 */
export function velocity(signal: TrendSignal, now: Date, ageHours: number): number {
  const t = now.getTime();
  const recent = signal.observations.filter((o) => t - Date.parse(o.observedAt) <= 6 * HOUR).map((o) => o.traffic);
  const before = signal.observations.filter((o) => {
    const age = t - Date.parse(o.observedAt);
    return age > 6 * HOUR && age <= 30 * HOUR;
  });
  if (!before.length) return ageHours < 24 ? 100 : 0;
  const prev = before.reduce((s, o) => s + o.traffic, 0) / before.length;
  const cur = recent.length ? Math.max(...recent) : 0;
  if (prev <= 0) return cur > 0 ? 100 : 0;
  return Math.round(clamp((cur / prev - 1) * 100, -100, 300));
}

/** 12 four-hour buckets over the last 48 hours: traffic index (or `presence` when traffic is unknown). */
function presenceHistory(signal: TrendSignal, now: Date, presence?: number): number[] {
  const t = now.getTime();
  const buckets = Array<number>(12).fill(0);
  for (const o of signal.observations) {
    const idx = 11 - Math.floor((t - Date.parse(o.observedAt)) / (4 * HOUR));
    if (idx < 0 || idx > 11) continue;
    buckets[idx] = Math.max(buckets[idx], presence ?? trafficIndex(o.traffic));
  }
  return buckets;
}
