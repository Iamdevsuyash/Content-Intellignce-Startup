/**
 * Pure analytics helpers used by the dashboard, analytics page and AI mock fallbacks.
 * Everything here is deterministic and derived from the dataset — no external calls.
 */
import type {
  ContentCategory,
  ContentFormat,
  DailyMetric,
  DashboardSummary,
  Insight,
  Platform,
  Post,
  RecommendedAction,
  Trend,
} from "@/lib/types";
import { CATEGORY_META, FORMAT_META } from "@/lib/types";

export type RangeKey = "7d" | "30d" | "90d" | "180d";
export const RANGE_DAYS: Record<RangeKey, number> = { "7d": 7, "30d": 30, "90d": 90, "180d": 180 };

export function sliceRange(metrics: DailyMetric[], range: RangeKey) {
  const days = RANGE_DAYS[range];
  const current = metrics.slice(-days);
  const previous = metrics.slice(-days * 2, -days);
  return { current, previous };
}

function sum<T>(arr: T[], f: (t: T) => number) {
  return arr.reduce((s, x) => s + f(x), 0);
}
function pct(cur: number, prev: number) {
  if (!prev) return 0;
  return Math.round(((cur - prev) / prev) * 1000) / 10;
}

export function computeSummary(metrics: DailyMetric[], posts: Post[], range: RangeKey): DashboardSummary {
  const { current, previous } = sliceRange(metrics, range);
  const reach = sum(current, (m) => m.reach);
  const prevReach = sum(previous, (m) => m.reach);
  const eng = sum(current, (m) => m.engagement);
  const prevEng = sum(previous, (m) => m.engagement);
  const er = reach ? (eng / reach) * 100 : 0;
  const prevEr = prevReach ? (prevEng / prevReach) * 100 : 0;
  const fg = sum(current, (m) => m.followerDelta);
  const prevFg = sum(previous, (m) => m.followerDelta);

  const startDate = current[0]?.date ?? "";
  const prevStart = previous[0]?.date ?? "";
  const curPosts = posts.filter((p) => p.publishedAt.slice(0, 10) >= startDate);
  const prevPosts = posts.filter((p) => p.publishedAt.slice(0, 10) >= prevStart && p.publishedAt.slice(0, 10) < startDate);
  const cs = curPosts.length ? sum(curPosts, (p) => p.performanceScore) / curPosts.length : 0;
  const pcs = prevPosts.length ? sum(prevPosts, (p) => p.performanceScore) / prevPosts.length : 0;

  return {
    totalReach: reach,
    reachDelta: pct(reach, prevReach),
    engagementRate: Math.round(er * 100) / 100,
    engagementDelta: Math.round((er - prevEr) * 100) / 100,
    followerGrowth: fg,
    followerGrowthDelta: pct(fg, prevFg),
    contentScore: Math.round(cs),
    contentScoreDelta: Math.round(cs - pcs),
    followers: metrics[metrics.length - 1]?.followers ?? 0,
    postsThisPeriod: curPosts.length,
  };
}

export interface SeriesPoint {
  date: string;
  label: string;
  reach: number;
  engagement: number;
  followers: number;
  followerDelta: number;
  impressions: number;
}

/** Bucket daily metrics into a chart-friendly series (daily for <=30d, weekly otherwise). */
export function buildSeries(metrics: DailyMetric[], range: RangeKey): SeriesPoint[] {
  const { current } = sliceRange(metrics, range);
  const weekly = RANGE_DAYS[range] > 30;
  if (!weekly) {
    return current.map((m) => ({
      date: m.date,
      label: fmtShort(m.date),
      reach: m.reach,
      engagement: m.engagement,
      followers: m.followers,
      followerDelta: m.followerDelta,
      impressions: m.impressions,
    }));
  }
  const out: SeriesPoint[] = [];
  for (let i = 0; i < current.length; i += 7) {
    const chunk = current.slice(i, i + 7);
    const last = chunk[chunk.length - 1];
    out.push({
      date: chunk[0].date,
      label: fmtShort(chunk[0].date),
      reach: sum(chunk, (m) => m.reach),
      engagement: sum(chunk, (m) => m.engagement),
      followers: last.followers,
      followerDelta: sum(chunk, (m) => m.followerDelta),
      impressions: sum(chunk, (m) => m.impressions),
    });
  }
  return out;
}

export function fmtShort(date: string) {
  const d = new Date(date + "T00:00:00Z");
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

export interface Breakdown<K extends string> {
  key: K;
  label: string;
  posts: number;
  avgReach: number;
  avgEngagementRate: number;
  avgScore: number;
  totalReach: number;
}

export function breakdownBy<K extends string>(posts: Post[], keyOf: (p: Post) => K, labelOf: (k: K) => string): Breakdown<K>[] {
  const map = new Map<K, Post[]>();
  posts.forEach((p) => map.set(keyOf(p), [...(map.get(keyOf(p)) ?? []), p]));
  return [...map.entries()]
    .map(([key, list]) => ({
      key,
      label: labelOf(key),
      posts: list.length,
      avgReach: Math.round(sum(list, (p) => p.reach) / list.length),
      avgEngagementRate: Math.round((sum(list, (p) => p.engagementRate) / list.length) * 100) / 100,
      avgScore: Math.round(sum(list, (p) => p.performanceScore) / list.length),
      totalReach: sum(list, (p) => p.reach),
    }))
    .sort((a, b) => b.avgReach - a.avgReach);
}

export const byCategory = (posts: Post[]) => breakdownBy(posts, (p) => p.category, (k) => CATEGORY_META[k].label);
export const byFormat = (posts: Post[]) => breakdownBy(posts, (p) => p.format, (k) => FORMAT_META[k].label);
export const byPlatform = (posts: Post[]) => breakdownBy(posts, (p) => p.platform, (k) => k.charAt(0).toUpperCase() + k.slice(1));

export function byHour(posts: Post[]) {
  const buckets: { hour: number; label: string; avgEngagementRate: number; posts: number; avgReach: number }[] = [];
  for (let h = 0; h < 24; h++) {
    const list = posts.filter((p) => p.hour === h);
    buckets.push({
      hour: h,
      label: `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`,
      posts: list.length,
      avgEngagementRate: list.length ? Math.round((sum(list, (p) => p.engagementRate) / list.length) * 100) / 100 : 0,
      avgReach: list.length ? Math.round(sum(list, (p) => p.reach) / list.length) : 0,
    });
  }
  return buckets;
}

export function byWeekday(posts: Post[]) {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return names.map((label, d) => {
    const list = posts.filter((p) => new Date(p.publishedAt).getUTCDay() === d);
    return {
      day: d,
      label,
      posts: list.length,
      avgEngagementRate: list.length ? Math.round((sum(list, (p) => p.engagementRate) / list.length) * 100) / 100 : 0,
      avgReach: list.length ? Math.round(sum(list, (p) => p.reach) / list.length) : 0,
    };
  });
}

export function topPosts(posts: Post[], n = 5) {
  return [...posts].sort((a, b) => b.performanceScore - a.performanceScore).slice(0, n);
}

/**
 * How many posts' worth of "no information" a lift starts from: with 3 posts a category's lift counts
 * for half, with 12 for 80 %. A first real post that happens to do well must not rewrite what the
 * account is recommended.
 */
export const LIFT_PRIOR_POSTS = 3;

/** Pulls a lift toward 1.0 (average) when it rests on few posts. */
export const shrinkLift = (lift: number, posts: number) => Math.round((1 + (lift - 1) * (posts / (posts + LIFT_PRIOR_POSTS))) * 100) / 100;

/** Signals used by the heuristic predictor to personalise scoring to this account. */
export function accountSignals(posts: Post[]) {
  const avgEr = posts.length ? sum(posts, (p) => p.engagementRate) / posts.length : 1;
  const categoryLift: Partial<Record<ContentCategory, number>> = {};
  const categoryPosts: Partial<Record<ContentCategory, number>> = {};
  byCategory(posts).forEach((b) => {
    categoryLift[b.key] = avgEr ? shrinkLift(b.avgEngagementRate / avgEr, b.posts) : 1;
    categoryPosts[b.key] = b.posts;
  });
  const formatLift: Partial<Record<ContentFormat, number>> = {};
  const formatPosts: Partial<Record<ContentFormat, number>> = {};
  byFormat(posts).forEach((b) => {
    formatLift[b.key] = avgEr ? shrinkLift(b.avgEngagementRate / avgEr, b.posts) : 1;
    formatPosts[b.key] = b.posts;
  });
  const bestHours = byHour(posts)
    .filter((h) => h.posts > 0)
    .sort((a, b) => b.avgEngagementRate - a.avgEngagementRate)
    .slice(0, 4)
    .map((h) => h.hour)
    .sort((a, b) => a - b);
  return { categoryLift, formatLift, bestHours, categoryPosts, formatPosts };
}

/* ---------------------------------------------------------------------------------------------- */
/* Derived insights (used as the deterministic fallback for the AI insight service)                */
/* ---------------------------------------------------------------------------------------------- */

export function deriveInsights(posts: Post[], metrics: DailyMetric[], trends: Trend[]): Insight[] {
  const insights: Insight[] = [];
  const cats = byCategory(posts);
  const edu = cats.find((c) => c.key === "educational");
  const promo = cats.find((c) => c.key === "promotional");
  if (edu && promo && promo.avgReach) {
    const lift = Math.round(((edu.avgReach - promo.avgReach) / promo.avgReach) * 100);
    insights.push({
      id: "ins_edu_vs_promo",
      title: `Educational content performs ${lift}% better than promotional content`,
      body: `Across ${edu.posts} educational and ${promo.posts} promotional posts, educational content averages ${fmtNum(edu.avgReach)} reach vs ${fmtNum(promo.avgReach)}. Shift the mix toward 70% value-driven posts.`,
      impact: "high",
      metric: "Avg reach",
      delta: lift,
      category: "performance",
    });
  }

  const formats = byFormat(posts);
  const reel = formats.find((f) => f.key === "reel");
  const image = formats.find((f) => f.key === "image");
  if (reel && image && image.avgReach) {
    const lift = Math.round(((reel.avgReach - image.avgReach) / image.avgReach) * 100);
    insights.push({
      id: "ins_reel_vs_image",
      title: `Reels reach ${Math.round(reel.avgReach / image.avgReach)}× more people than static images`,
      body: `Reels average ${fmtNum(reel.avgReach)} reach compared to ${fmtNum(image.avgReach)} for images (+${lift}%). Convert upcoming static announcements into 15–30s reels.`,
      impact: "high",
      metric: "Avg reach",
      delta: lift,
      category: "format",
    });
  }

  const hours = byHour(posts).filter((h) => h.posts >= 2).sort((a, b) => b.avgEngagementRate - a.avgEngagementRate);
  if (hours.length >= 2) {
    const best = hours[0];
    const worst = hours[hours.length - 1];
    insights.push({
      id: "ins_timing",
      title: `Posts at ${best.label} earn ${Math.round((best.avgEngagementRate / Math.max(worst.avgEngagementRate, 0.1)) * 10) / 10}× the engagement of ${worst.label} posts`,
      body: `Your audience is most responsive in the evening. ${best.posts} posts published around ${best.label} averaged ${best.avgEngagementRate}% engagement.`,
      impact: "medium",
      metric: "Engagement rate",
      delta: Math.round((best.avgEngagementRate - worst.avgEngagementRate) * 10) / 10,
      category: "timing",
    });
  }

  const saves = [...posts].sort((a, b) => b.saves / Math.max(b.reach, 1) - a.saves / Math.max(a.reach, 1));
  if (saves.length) {
    const top = saves[0];
    insights.push({
      id: "ins_saves",
      title: `"${top.title}" has your highest save rate`,
      body: `${fmtNum(top.saves)} saves on ${fmtNum(top.reach)} reach. Save-heavy content signals long-term value to the algorithm — create a series in this ${CATEGORY_META[top.category].label.toLowerCase()} format.`,
      impact: "medium",
      metric: "Save rate",
      delta: Math.round((top.saves / Math.max(top.reach, 1)) * 1000) / 10,
      category: "audience",
    });
  }

  const recent = metrics.slice(-30);
  const prior = metrics.slice(-60, -30);
  const rGrowth = pct(sum(recent, (m) => m.followerDelta), sum(prior, (m) => m.followerDelta));
  insights.push({
    id: "ins_growth",
    title: rGrowth >= 0 ? `Follower growth accelerated ${rGrowth}% in the last 30 days` : `Follower growth slowed ${Math.abs(rGrowth)}% in the last 30 days`,
    body: rGrowth >= 0 ? "Growth correlates with the high-hook reels published in this window. Keep a cadence of at least 3 reels per week." : "Posting cadence dropped and fewer high-hook reels were published. Aim for 3 reels a week to recover momentum.",
    impact: rGrowth >= 0 ? "low" : "high",
    metric: "Follower growth",
    delta: rGrowth,
    category: "performance",
  });

  const hot = [...trends].sort((a, b) => b.opportunityScore - a.opportunityScore)[0];
  if (hot) {
    insights.push({
      id: "ins_trend",
      title: `"${hot.name}" is your top trend opportunity right now`,
      body: `Opportunity score ${hot.opportunityScore}/100 with ${hot.growthRate}% weekly growth and ${hot.competition < 40 ? "low" : "moderate"} competition. ${hot.contentIdeas[0]}.`,
      impact: "high",
      metric: "Opportunity",
      delta: hot.growthRate,
      category: "trend",
    });
  }

  return insights;
}

export function deriveActions(posts: Post[], trends: Trend[]): RecommendedAction[] {
  const cats = byCategory(posts);
  const promoShare = Math.round(((cats.find((c) => c.key === "promotional")?.posts ?? 0) / Math.max(posts.length, 1)) * 100);
  const hot = [...trends].sort((a, b) => b.opportunityScore - a.opportunityScore).slice(0, 2);
  const bestHours = accountSignals(posts).bestHours;
  return [
    {
      id: "act_reels",
      title: "Publish 3 educational reels this week",
      description: "Educational reels are your highest-reach format. Use the AI Generator to script hooks like '3 signs…' or 'Dentist explains…'.",
      effort: "medium",
      expectedLift: "+25–40% reach",
      href: "/generator",
    },
    {
      id: "act_trend",
      title: `Jump on "${hot[0]?.name ?? "the top trend"}" early`,
      description: hot[0]?.contentIdeas[0] ?? "Create a trend-aligned reel this week.",
      effort: "low",
      expectedLift: `+${hot[0]?.growthRate ?? 30}% discovery`,
      href: "/trends",
    },
    {
      id: "act_promo",
      title: `Cut promotional share from ${promoShare}% to under 20%`,
      description: "Promotional posts pull down average reach. Fold offers into the CTA of value-first content instead.",
      effort: "low",
      expectedLift: "+12% avg engagement",
      href: "/analytics",
    },
    {
      id: "act_timing",
      title: `Schedule posts for ${bestHours.map(fmtHour).join(", ")}`,
      description: "These are the hours where your audience engages most. Move scheduled posts into these windows in the calendar.",
      effort: "low",
      expectedLift: "+8–15% engagement",
      href: "/calendar",
    },
    {
      id: "act_series",
      title: "Launch a weekly #DentalMythMonday series",
      description: "Series content builds return viewership. Myth-busting is your second-best category by engagement.",
      effort: "medium",
      expectedLift: "+18% comments",
      href: "/calendar",
    },
  ];
}

export function fmtNum(n: number) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `${(n / 1000).toFixed(1)}K`;
  if (Math.abs(n) >= 1_000) return `${(n / 1000).toFixed(1)}K`;
  return `${Math.round(n)}`;
}

export function fmtHour(h: number) {
  const suffix = h >= 12 ? "PM" : "AM";
  const disp = h % 12 === 0 ? 12 : h % 12;
  return `${disp} ${suffix}`;
}

export function platformLabel(p: Platform) {
  return p.charAt(0).toUpperCase() + p.slice(1);
}
