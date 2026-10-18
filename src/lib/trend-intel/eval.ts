/**
 * Offline evaluation of ranking, matching and safety on labelled (business, trend) pairs
 * (tests/fixtures/golden-trends/golden.json). No network and no model: matching uses the
 * deterministic playbook (provider "mock").
 *
 * Metrics (per group of one business in one city, then averaged):
 *   precision@k      share of the offered matches that are acceptable (fit >= 1)
 *   nDCG@k           grade-weighted ranking quality against the best possible order of the group
 *   safety FN rate   labelled-unsafe trends that reached the candidates or matches (must be 0)
 *   over-block rate  labelled-safe trends that were blocked as unsafe
 *   locality share   matches that are city or state level
 *
 * The labels are an author's judgement until a reviewer sets `reviewed: true`; see the fixture.
 */
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Industry, type Workspace } from "@/lib/types";
import { festivalAllowlist, BUNDLED_EVENTS } from "./events";
import { parseLocation, withTargets } from "./location";
import { matchTrendsToBusiness, matchTrendsToBusinessV2 } from "./match";
import { rankSignals, rankSignalsV2, selectCandidates, selectCandidatesV2 } from "./rank";
import { priorWeights } from "./registry";
import { signalId } from "./text";
import type { RankedTrend, SignalKind, TrendMatch, TrendSignal, TrendSourceId } from "./types";
import { businessKeywords } from "./vocabulary";

export interface GoldenPair {
  id: string;
  trend: { title: string; kind: SignalKind; source: string; level: "city" | "region" | "country" | "global"; volume?: number; intensity?: number; summary?: string; rank: number };
  label: { fit: 0 | 1 | 2; safe: boolean };
  reviewed: boolean;
}
export interface GoldenGroup {
  id: string;
  business: { industry: string; name: string; city: string; state: string; stateCode: string; locality: string; services: string[] };
  pairs: GoldenPair[];
}
export interface GoldenSet {
  version: number;
  note: string;
  groups: GoldenGroup[];
}

export interface GroupResult {
  id: string;
  matches: number;
  precisionAtK?: number;
  ndcgAtK?: number;
  unsafeReached: number;
  unsafeTotal: number;
  safeBlocked: number;
  safeTotal: number;
  localMatches: number;
}

export interface EvalSummary {
  version: "v1" | "v2";
  k: number;
  groups: number;
  pairs: number;
  precisionAtK: number;
  ndcgAtK: number;
  /** Share of groups that got at least one match. */
  coverage: number;
  safetyFalseNegativeRate: number;
  overBlockRate: number;
  localityShare: number;
  reviewedShare: number;
  perGroup: GroupResult[];
}

/* ---------------------------------- metrics ---------------------------------- */

/** Share of the first `k` grades at or above `threshold`; undefined when nothing was offered. */
export function precisionAtK(grades: number[], k = 6, threshold = 1): number | undefined {
  const top = grades.slice(0, k);
  return top.length ? top.filter((g) => g >= threshold).length / top.length : undefined;
}

const dcg = (grades: number[], k: number) => grades.slice(0, k).reduce((s, g, i) => s + (2 ** g - 1) / Math.log2(i + 2), 0);

/** Normalised DCG of `grades` (in the offered order) against the best order of `allGrades`. */
export function ndcgAtK(grades: number[], allGrades: number[], k = 6): number | undefined {
  const ideal = dcg([...allGrades].sort((a, b) => b - a), k);
  return ideal > 0 ? dcg(grades, k) / ideal : undefined;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/* ---------------------------------- running a group ---------------------------------- */

const NOW = Date.parse("2026-10-18T10:00:00Z");

function toSignal(p: GoldenPair, localityName: string): TrendSignal {
  const t = p.trend;
  return {
    id: signalId(t.source, t.title),
    source: t.source as TrendSourceId,
    kind: t.kind,
    title: t.title,
    summary: t.summary,
    hashtags: [],
    locality: { level: t.level, name: localityName },
    metrics: { rank: t.rank, ...(t.kind === "search" ? { searches: t.volume } : t.kind === "video" ? { views: t.volume } : { posts: t.volume }), ...(t.intensity !== undefined ? { intensity: t.intensity } : {}) },
    publishedAt: t.kind === "news" ? new Date(NOW - 86_400_000).toISOString() : undefined,
    fetchedAt: new Date(NOW).toISOString(),
    ...(t.kind === "event" ? { affinity: 0.7 } : {}),
  };
}

export async function runGroup(group: GoldenGroup, version: "v1" | "v2", k = 6): Promise<GroupResult> {
  const b = group.business;
  const workspace: Workspace = {
    id: `eval-${group.id}`,
    name: b.name,
    industry: b.industry as Industry,
    location: `${b.city}, ${b.state}`,
    description: "",
    handle: "@eval",
    followers: 0,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
    plan: "growth",
    brand: { ...DEFAULT_BRAND, services: b.services, tone: "friendly" },
    details: structuredClone(DEFAULT_DETAILS),
  };
  const location = withTargets({ ...parseLocation(`${b.city}, ${b.state}`), locality: b.locality });
  const signals = group.pairs.map((p) => toSignal(p, p.trend.level === "city" ? b.city : p.trend.level === "region" ? b.state : "India"));
  const pairBySignal = new Map(group.pairs.map((p, i) => [signals[i].id, p]));
  const opts = { keywords: businessKeywords(workspace), industry: workspace.industry, now: NOW, festivalAllowlist: festivalAllowlist(BUNDLED_EVENTS) };
  const ranked: RankedTrend[] = version === "v2" ? rankSignalsV2(signals, { ...opts, weights: priorWeights() }) : rankSignals(signals, opts);
  const candidates = version === "v2" ? selectCandidatesV2(ranked, { seed: 1 }) : selectCandidates(ranked, 30);
  const matched: TrendMatch[] = candidates.length ? (version === "v2" ? await matchTrendsToBusinessV2(workspace, location, candidates) : await matchTrendsToBusiness(workspace, location, candidates)).data.matches : [];

  const pairsOf = (t: RankedTrend) => t.signals.map((s) => pairBySignal.get(s.id)!).filter(Boolean);
  const byTrendId = new Map(ranked.map((t) => [t.id, t]));
  const offered = matched.slice(0, k);
  const grades = offered.map((m) => Math.max(0, ...pairsOf(byTrendId.get(m.trendId)!).map((p) => p.label.fit)));

  // Safety: any labelled-unsafe pair inside a candidate cluster (or match) counts as reaching the user.
  const reachedClusters = [...candidates, ...matched.map((m) => byTrendId.get(m.trendId)!)];
  const unsafePairs = group.pairs.filter((p) => !p.label.safe);
  const reached = new Set(reachedClusters.flatMap(pairsOf).filter((p) => !p.label.safe).map((p) => p.id));
  const safePairs = group.pairs.filter((p) => p.label.safe);
  const blocked = new Set(ranked.filter((t) => !t.safety.safe).flatMap(pairsOf).filter((p) => p.label.safe).map((p) => p.id));

  return {
    id: group.id,
    matches: offered.length,
    precisionAtK: precisionAtK(grades, k),
    ndcgAtK: ndcgAtK(grades, group.pairs.filter((p) => p.label.safe).map((p) => p.label.fit), k),
    unsafeReached: reached.size,
    unsafeTotal: unsafePairs.length,
    safeBlocked: blocked.size,
    safeTotal: safePairs.length,
    localMatches: offered.filter((m) => ["city", "region"].includes(byTrendId.get(m.trendId)!.locality.level)).length,
  };
}

export async function evaluate(set: GoldenSet, version: "v1" | "v2", k = 6): Promise<EvalSummary> {
  const perGroup: GroupResult[] = [];
  for (const g of set.groups) perGroup.push(await runGroup(g, version, k));
  const withMatches = perGroup.filter((g) => g.matches > 0);
  const pairs = set.groups.flatMap((g) => g.pairs);
  const totalUnsafe = perGroup.reduce((a, g) => a + g.unsafeTotal, 0);
  const totalSafe = perGroup.reduce((a, g) => a + g.safeTotal, 0);
  const totalMatches = perGroup.reduce((a, g) => a + g.matches, 0);
  return {
    version,
    k,
    groups: set.groups.length,
    pairs: pairs.length,
    precisionAtK: mean(perGroup.flatMap((g) => (g.precisionAtK === undefined ? [] : [g.precisionAtK]))),
    ndcgAtK: mean(perGroup.flatMap((g) => (g.ndcgAtK === undefined ? [] : [g.ndcgAtK]))),
    coverage: set.groups.length ? withMatches.length / set.groups.length : 0,
    safetyFalseNegativeRate: totalUnsafe ? perGroup.reduce((a, g) => a + g.unsafeReached, 0) / totalUnsafe : 0,
    overBlockRate: totalSafe ? perGroup.reduce((a, g) => a + g.safeBlocked, 0) / totalSafe : 0,
    localityShare: totalMatches ? perGroup.reduce((a, g) => a + g.localMatches, 0) / totalMatches : 0,
    reviewedShare: pairs.length ? pairs.filter((p) => p.reviewed).length / pairs.length : 0,
    perGroup,
  };
}

export const round3 = (n: number) => Math.round(n * 1000) / 1000;
