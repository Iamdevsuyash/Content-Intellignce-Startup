import "server-only";
import { loadWorkspaceContext, matchTrends, type TrendCandidate } from "@/lib/ai";
import { getRepository } from "@/lib/data";
import { trendLabel, trendOpportunity } from "@/lib/scoring/trend-metrics";
import type { LiveTrendInput, Platform, TrendSignal, TrendType, Workspace } from "@/lib/types";
import { keySimilarity } from "./normalise";
import { regionsForWorkspace } from "./regions";
import { isObviouslyUnsafe } from "./safety";
import { daysUntil, scoreSignal, SEASONAL_LEAD_DAYS, type SignalScore } from "./score";

/** Candidates sent to the model per workspace, and how many of each kind, so national headlines cannot crowd out industry and local signals. */
export const MAX_CANDIDATES = 40;
export const MAX_PER_KIND: Record<TrendSignal["kind"], number> = { topic: 12, news: 14, demand: 10, seasonal: 10 };
/** Matches below this relevance are dropped. */
export const MIN_RELEVANCE = 50;
/** Live trends kept per workspace. */
export const MAX_LIVE_TRENDS = 12;
/** Topics and news stay visible this long after a match run (the next run replaces them). */
export const LIVE_TREND_TTL_HOURS = 72;

const HOUR = 3_600_000;

interface ScoredSignal {
  signal: TrendSignal;
  score: SignalScore;
}

export interface MatchWorkspaceReport {
  workspaceId: string;
  candidates: number;
  kept: number;
  mock: boolean;
  error?: string;
}

/**
 * For each workspace: pick the freshest signals for its regions and industry, drop obviously
 * unsafe ones, ask the model for relevance, safety and ideas in one call, and store the keepers
 * as the workspace's live Trend rows (replacing the previous set).
 */
export async function runTrendMatch(opts: { now?: Date; workspaceIds?: string[] } = {}): Promise<{ workspaces: MatchWorkspaceReport[] }> {
  const now = opts.now ?? new Date();
  const repo = await getRepository();
  const all = await repo.listAllWorkspaces();
  const workspaces = opts.workspaceIds ? all.filter((w) => opts.workspaceIds!.includes(w.id)) : all;
  const signals = await repo.listTrendSignals({ seenSince: new Date(now.getTime() - LIVE_TREND_TTL_HOURS * HOUR) });
  const upcoming = (await repo.listTrendSignals({ source: "calendar" })).filter((s) => s.eventDate && daysUntil(s.eventDate, now) >= 0);
  const pool = [...signals.filter((s) => s.source !== "calendar"), ...upcoming];

  const reports: MatchWorkspaceReport[] = [];
  for (const workspace of workspaces) {
    try {
      reports.push(await matchWorkspace(workspace, pool, now));
    } catch (err) {
      reports.push({ workspaceId: workspace.id, candidates: 0, kept: 0, mock: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  console.info("[sitare/trends] match", JSON.stringify(reports));
  return { workspaces: reports };
}

async function matchWorkspace(workspace: Workspace, pool: TrendSignal[], now: Date): Promise<MatchWorkspaceReport> {
  const repo = await getRepository();
  const candidates = selectCandidates(workspace, pool, now);
  if (!candidates.length) {
    await repo.replaceLiveTrends(workspace.id, []);
    return { workspaceId: workspace.id, candidates: 0, kept: 0, mock: false };
  }

  const ctx = await loadWorkspaceContext(workspace.id);
  const prompt: TrendCandidate[] = candidates.map(({ signal }, i) => ({
    id: `s${i + 1}`,
    title: signal.title,
    kind: signal.kind,
    detail: candidateDetail(signal),
    headlines: signal.newsItems.map((n) => n.title),
  }));
  const { data, meta } = await matchTrends(ctx, prompt);

  const trends: LiveTrendInput[] = [];
  for (const m of data.matches) {
    const c = candidates[Number(m.id.replace(/^s/, "")) - 1];
    if (!c || !m.safe || m.relevance < MIN_RELEVANCE || !m.contentIdeas.length) continue;
    trends.push(toLiveTrend(workspace, c, m, now));
  }
  trends.sort((a, b) => b.opportunityScore - a.opportunityScore);
  const kept = trends.slice(0, MAX_LIVE_TRENDS);
  await repo.replaceLiveTrends(workspace.id, kept);
  return { workspaceId: workspace.id, candidates: candidates.length, kept: kept.length, mock: meta.mock };
}

/**
 * Signals in the workspace's regions, still fresh, not obviously unsafe, de-duplicated across
 * sources and regions, best first. News is only for the industry whose query found it.
 */
export function selectCandidates(workspace: Workspace, pool: TrendSignal[], now: Date): ScoredSignal[] {
  const regions = regionsForWorkspace(workspace);
  const scored = pool
    .filter((s) => regions.includes(s.region))
    .filter((s) => (s.kind !== "news" && s.kind !== "demand") || s.topic === workspace.industry)
    .filter((s) => s.kind !== "seasonal" || (s.eventDate != null && daysUntil(s.eventDate, now) <= SEASONAL_LEAD_DAYS + 9))
    .filter((s) => !isObviouslyUnsafe(s.title, ...s.newsItems.map((n) => n.title)))
    .map((signal) => ({ signal, score: scoreSignal(signal, now) }))
    .filter((c) => c.score.trendScore >= 20)
    .sort((a, b) => b.score.trendScore - a.score.trendScore);

  const picked: ScoredSignal[] = [];
  const perKind: Record<string, number> = {};
  for (const c of scored) {
    if (picked.length >= MAX_CANDIDATES) break;
    if (picked.some((p) => keySimilarity(p.signal.key, c.signal.key) >= 0.6)) continue;
    if ((perKind[c.signal.kind] ?? 0) >= MAX_PER_KIND[c.signal.kind]) continue;
    perKind[c.signal.kind] = (perKind[c.signal.kind] ?? 0) + 1;
    picked.push(c);
  }
  return picked;
}

/** What the model is told about a signal besides its title: where it comes from and how strong it is. */
export function candidateDetail(signal: TrendSignal): string {
  if (signal.kind === "seasonal") return `on ${signal.eventDate}`;
  if (signal.kind === "demand") return `people search this locally (${signal.source}), seen ${signal.seenCount}×`;
  if (signal.traffic) return `${signal.traffic}+ ${signal.source === "youtube" ? "views" : "searches"} (${signal.source})`;
  return `${signal.source}, seen ${signal.seenCount}×`;
}

function toLiveTrend(
  workspace: Workspace,
  { signal, score }: ScoredSignal,
  m: { relevance: number; name: string; angle: string; contentIdeas: string[]; hashtags: string[]; platforms: string[] },
  now: Date,
): LiveTrendInput {
  const type: TrendType = signal.kind === "seasonal" ? "seasonal" : signal.kind === "news" || signal.kind === "demand" ? "industry" : "topic";
  const platforms = (m.platforms.filter((p) => workspace.platforms.includes(p as Platform)) as Platform[]).slice(0, 3);
  const expiresAt =
    signal.kind === "seasonal" && signal.eventDate
      ? new Date(Date.parse(`${signal.eventDate}T00:00:00Z`) + 24 * HOUR)
      : new Date(now.getTime() + LIVE_TREND_TTL_HOURS * HOUR);
  return {
    signalId: signal.id,
    expiresAt: expiresAt.toISOString(),
    name: m.name,
    type,
    description: m.angle,
    trendScore: score.trendScore,
    growthRate: score.growthRate,
    competition: score.competition,
    industryRelevance: Math.round(m.relevance),
    opportunityScore: trendOpportunity(score.trendScore, score.growthRate, score.competition, m.relevance),
    label: trendLabel(score.trendScore, score.growthRate, score.competition),
    volume: signal.traffic,
    history: score.history,
    platforms: platforms.length ? platforms : workspace.platforms.slice(0, 2),
    peakWindow: signal.kind === "seasonal" && signal.eventDate ? `On ${signal.eventDate}` : "Next 48 hours",
    contentIdeas: m.contentIdeas.slice(0, 3),
    relatedHashtags: m.hashtags.map((h) => `#${h.replace(/^#/, "").replace(/\s+/g, "")}`).filter((h) => h.length > 1),
  };
}
