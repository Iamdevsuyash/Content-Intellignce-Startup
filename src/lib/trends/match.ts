import "server-only";
import { compliantIdeas } from "@/lib/compliance";
import { loadWorkspaceContext, matchTrends, type TrendCandidate } from "@/lib/ai";
import { getRepository, type Repository } from "@/lib/data";
import { trendLabel, trendOpportunity } from "@/lib/scoring/trend-metrics";
import type { LiveTrendInput, Platform, TrendHinglish, TrendSignal, TrendType, Workspace, WorkspaceLocation } from "@/lib/types";
import { FEATURES } from "@/lib/features";
import { devanagariShare } from "@/lib/workspace/language";
import { mergeEvents, solemnNames } from "./events";
import { keySimilarity, tokens } from "./normalise";
import { regionsForWorkspace, showsTrendsInHinglish } from "./regions";
import { isObviouslyUnsafe } from "./safety";
import { daysUntil, scoreSignal, SEASONAL_LEAD_DAYS, type SignalScore } from "./score";

/** Candidates sent to the model per workspace, and how many of each kind, so national headlines cannot crowd out industry and local signals. */
export const MAX_CANDIDATES = 40;
export const MAX_PER_KIND: Record<TrendSignal["kind"], number> = { topic: 12, news: 14, demand: 10, seasonal: 10, local: 4 };
/** Matches below this relevance are dropped. */
export const MIN_RELEVANCE = 50;
/** Live trends kept per workspace. */
export const MAX_LIVE_TRENDS = 12;
/** Topics and news stay visible this long after a match run (the next run replaces them). */
export const LIVE_TREND_TTL_HOURS = 72;
/** Weather and air quality change daily. */
const LOCAL_TREND_TTL_HOURS = 24;
/** Sources whose signals are dated events, kept until the day passes rather than by when they were last fetched. */
const EVENT_SOURCES = ["calendar", "festivals"] as const;

const HOUR = 3_600_000;

interface ScoredSignal {
  signal: TrendSignal;
  score: SignalScore;
  /** Other sources carrying the same trend (it was found on several platforms). */
  alsoOn: string[];
}

/** Trend score added per other source carrying the same trend, up to two. */
export const CORROBORATION_BONUS = 5;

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
export async function runTrendMatch(opts: { now?: Date; workspaceIds?: string[]; /** Force the Hinglish copy on or off; by default each business gets it when its customers speak Hindi (or the `hinglishIdeas` flag is on). */ hinglish?: boolean } = {}): Promise<{ workspaces: MatchWorkspaceReport[] }> {
  const now = opts.now ?? new Date();
  const repo = await getRepository();
  const all = await repo.listAllWorkspaces();
  const workspaces = opts.workspaceIds ? all.filter((w) => opts.workspaceIds!.includes(w.id)) : all;
  const pool = await loadSignalPool(repo, now);
  const areas = new Map((await repo.listWorkspaceLocations()).map((l) => [l.workspaceId, l]));
  const solemn = solemnNames(mergeEvents(await repo.listLocalEvents()));

  const reports: MatchWorkspaceReport[] = [];
  for (const workspace of workspaces) {
    try {
      reports.push(await matchWorkspace(workspace, pool, now, areas.get(workspace.id) ?? null, solemn, opts.hinglish));
    } catch (err) {
      reports.push({ workspaceId: workspace.id, candidates: 0, kept: 0, mock: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  console.info("[sitare/trends] match", JSON.stringify(reports));
  return { workspaces: reports };
}

/**
 * Re-match one workspace now, so a change that affects its trends (the post language, the service
 * area or its customer languages) shows on Content Ideas without waiting for the daily run. Never
 * throws: a failure is logged and the daily run catches up. Call it after the response (`after()`).
 */
export async function rematchWorkspaceTrends(workspaceId: string): Promise<void> {
  try {
    await runTrendMatch({ workspaceIds: [workspaceId] });
  } catch (err) {
    console.error("[sitare/trends] rematch failed", workspaceId, err);
  }
}

/** Signals fresh enough to offer, plus every upcoming dated event. */
export async function loadSignalPool(repo: Repository, now: Date): Promise<TrendSignal[]> {
  const signals = await repo.listTrendSignals({ seenSince: new Date(now.getTime() - LIVE_TREND_TTL_HOURS * HOUR) });
  const events = (await Promise.all(EVENT_SOURCES.map((source) => repo.listTrendSignals({ source })))).flat();
  const upcoming = events.filter((s) => s.eventDate && daysUntil(s.eventDate, now) >= 0);
  return [...signals.filter((s) => !(EVENT_SOURCES as readonly string[]).includes(s.source)), ...upcoming];
}

async function matchWorkspace(workspace: Workspace, pool: TrendSignal[], now: Date, area: WorkspaceLocation | null, solemn: ReadonlySet<string>, hinglish?: boolean): Promise<MatchWorkspaceReport> {
  const repo = await getRepository();
  const candidates = selectCandidates(workspace, pool, now, area);
  if (!candidates.length) {
    await repo.replaceLiveTrends(workspace.id, []);
    return { workspaceId: workspace.id, candidates: 0, kept: 0, mock: false };
  }

  const ctx = await loadWorkspaceContext(workspace.id);
  // A Hinglish copy for businesses whose customers speak Hindi; for every business with the flag on.
  hinglish ??= FEATURES.hinglishIdeas || showsTrendsInHinglish(workspace, area);
  const prompt: TrendCandidate[] = candidates.map(({ signal, alsoOn }, i) => ({
    id: `s${i + 1}`,
    title: signal.title,
    kind: signal.kind,
    detail: candidateDetail(signal, solemn) + (alsoOn.length ? `; also on ${alsoOn.join(", ")}` : ""),
    headlines: signal.newsItems.map((n) => n.title),
  }));
  const { data, meta } = await matchTrends(ctx, prompt, undefined, { hinglish });

  const ruleset = workspace.details.compliance.ruleset;
  const trends: LiveTrendInput[] = [];
  for (const m of data.matches) {
    const c = candidates[Number(m.id.replace(/^s/, "")) - 1];
    const contentIdeas = compliantIdeas(m.contentIdeas, ruleset).slice(0, 3);
    if (!c || !m.safe || m.relevance < MIN_RELEVANCE || !contentIdeas.length) continue;
    const trend = toLiveTrend(workspace, c, { ...m, contentIdeas }, now);
    const inHinglish = hinglishFor(m, contentIdeas, ruleset);
    trends.push(inHinglish ? { ...trend, hinglish: inHinglish } : trend);
  }
  trends.sort((a, b) => b.opportunityScore - a.opportunityScore);
  const kept = trends.slice(0, MAX_LIVE_TRENDS);
  await repo.replaceLiveTrends(workspace.id, kept);
  return { workspaceId: workspace.id, candidates: candidates.length, kept: kept.length, mock: meta.mock };
}

/**
 * The Hinglish wording of a match, with its ideas in the same order as the English ones that were
 * kept. All or nothing: if the model left an idea out, wrote Devanagari, or an idea breaks the
 * advertising rules, the trend is shown in English only.
 */
export function hinglishFor(
  m: { contentIdeas: string[]; hinglish?: { name: string; angle: string; contentIdeas: string[] } },
  keptIdeas: string[],
  ruleset: Workspace["details"]["compliance"]["ruleset"],
): TrendHinglish | undefined {
  const h = m.hinglish;
  if (!h || !h.name.trim() || !h.angle.trim()) return undefined;
  const ideas = keptIdeas.map((idea) => h.contentIdeas[m.contentIdeas.indexOf(idea)]?.trim() ?? "");
  if (ideas.some((idea) => !idea)) return undefined;
  if (compliantIdeas(ideas, ruleset).length !== ideas.length) return undefined;
  if ([h.name, h.angle, ...ideas].some((text) => devanagariShare(text) > 0)) return undefined;
  return { name: h.name.trim(), description: h.angle.trim(), contentIdeas: ideas };
}

/**
 * Signals in the workspace's regions (country, state, city), still fresh, not obviously unsafe,
 * de-duplicated across sources and regions, best first. News is only for the industry whose query
 * found it.
 */
export function selectCandidates(workspace: Workspace, pool: TrendSignal[], now: Date, area?: WorkspaceLocation | null): ScoredSignal[] {
  const regions = regionsForWorkspace(workspace, area);
  const scored: ScoredSignal[] = pool
    .filter((s) => regions.includes(s.region))
    .filter((s) => (s.kind !== "news" && s.kind !== "demand") || s.topic === workspace.industry)
    .filter((s) => s.kind !== "seasonal" || (s.eventDate != null && daysUntil(s.eventDate, now) <= SEASONAL_LEAD_DAYS + 9))
    .filter((s) => !isObviouslyUnsafe(s.title, ...s.newsItems.map((n) => n.title)))
    .map((signal) => ({ signal, score: scoreSignal(signal, now), alsoOn: [] }))
    .filter((c) => c.score.trendScore >= 20);
  for (const c of scored) {
    c.alsoOn = [...new Set(scored.filter((o) => o.signal.source !== c.signal.source && sameTrend(o.signal, c.signal)).map((o) => o.signal.source))].sort();
    c.score = { ...c.score, trendScore: Math.min(100, c.score.trendScore + Math.min(c.alsoOn.length, 2) * CORROBORATION_BONUS) };
  }
  scored.sort((a, b) => b.score.trendScore - a.score.trendScore);

  const picked: ScoredSignal[] = [];
  const perKind: Record<string, number> = {};
  for (const c of scored) {
    if (picked.length >= MAX_CANDIDATES) break;
    if (picked.some((p) => sameTrend(p.signal, c.signal))) continue;
    if ((perKind[c.signal.kind] ?? 0) >= MAX_PER_KIND[c.signal.kind]) continue;
    perKind[c.signal.kind] = (perKind[c.signal.kind] ?? 0) + 1;
    picked.push(c);
  }
  return picked;
}

/** The same trend from two sources or regions: similar keys, or the same festival a day apart. */
function sameTrend(a: TrendSignal, b: TrendSignal): boolean {
  return keySimilarity(a.key, b.key) >= 0.6 || sameEvent(a, b);
}

/** The same festival from two calendars, whose dates may differ by a day. */
function sameEvent(a: TrendSignal, b: TrendSignal): boolean {
  if (a.kind !== "seasonal" || b.kind !== "seasonal" || !a.eventDate || !b.eventDate) return false;
  if (Math.abs(Date.parse(a.eventDate) - Date.parse(b.eventDate)) > 86_400_000) return false;
  const words = new Set(tokens(a.title));
  return tokens(b.title).some((t) => words.has(t));
}

/** What the model is told about a signal besides its title: where it comes from and how strong it is. */
export function candidateDetail(signal: TrendSignal, solemn: ReadonlySet<string> = new Set()): string {
  if (signal.kind === "seasonal") {
    const title = signal.title.toLowerCase();
    const isSolemn = [...solemn].some((n) => title.includes(n));
    return isSolemn ? `on ${signal.eventDate}; a solemn occasion: only a respectful message, no offers or promotion` : `on ${signal.eventDate}`;
  }
  if (signal.kind === "local") return "weather or air quality in the business's city right now";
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
  const type: TrendType = signal.kind === "seasonal" || signal.kind === "local" ? "seasonal" : signal.kind === "news" || signal.kind === "demand" ? "industry" : "topic";
  const platforms = (m.platforms.filter((p) => workspace.platforms.includes(p as Platform)) as Platform[]).slice(0, 3);
  const expiresAt =
    signal.kind === "seasonal" && signal.eventDate
      ? new Date(Date.parse(`${signal.eventDate}T00:00:00Z`) + 24 * HOUR)
      : new Date(now.getTime() + (signal.kind === "local" ? LOCAL_TREND_TTL_HOURS : LIVE_TREND_TTL_HOURS) * HOUR);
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
