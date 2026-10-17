/**
 * Trend pipeline orchestration:
 *
 *   business profile → resolve location → query → collect (all sources, parallel)
 *   → rank (cluster, score, safety) → candidates → match (LLM business fit) → TrendScanContent
 *
 * `scanTrends` is pure orchestration (used by the API and the CLI); `runTrendScan` persists the
 * result as a TrendScan row so the UI can poll. A chosen match becomes a GenerationInput for the
 * existing content pipeline via `matchToGenerationInput`.
 */
import type { AIRequestOverrides } from "@/lib/ai/config";
import { getRepository } from "@/lib/data";
import type { GenerationInput, Platform, TrendScan, Workspace } from "@/lib/types";
import { collectSignals, type CollectOptions } from "./collect";
import { resolveWorkspaceGeo } from "./location";
import { matchTrendsToBusiness, matchTrendsToBusinessV2 } from "./match";
import { festivalAllowlist, mergeEvents } from "./events";
import { loadBaselines } from "./baselines";
import { utcDay } from "./health";
import { rankConfigFromEnv, rankSignals, rankSignalsV2, selectCandidates, selectCandidatesV2, topKOverlap, type RankConfig, type RankVersion } from "./rank";
import { getTrendStore } from "./store";
import { recentKeysFor } from "./feedback";
import { clusterKeyOf, recordClusters, recordObservations } from "./observe";
import { applySafety, classifyTrends, labelsOf, needsModelCheck, safetyLlmEnabled } from "./safety";
import { hashId } from "./text";
import { loadRankWeights, staticWeights, STATIC_WEIGHTS_VERSION, type RankWeights } from "./weights";
import type { RankedTrend, TrendMatch, TrendScanContent, TrendSignal } from "./types";
import { buildTrendQuery, businessKeywords } from "./vocabulary";

/** Most trends sent to the safety model per scan (the best by score and relevance). */
const SAFETY_REVIEW_LIMIT = 80;
/** Ranked trends kept in a scan (the UI shows them; the rest is noise). */
const KEEP_TRENDS = 60;
export { STATIC_WEIGHTS_VERSION };
/** A running scan not updated for this long is treated as dead. */
export const STALE_SCAN_MS = 4 * 60_000;

export interface ScanOptions extends CollectOptions {
  overrides?: AIRequestOverrides;
  /** Candidates sent to the matcher (default 30). */
  maxCandidates?: number;
  /** Clock for the whole scan (default: now). */
  now?: number;
  /** Override `TREND_RANK_V2` / `TREND_SHADOW_MODE` (tests, CLI). */
  rankConfig?: RankConfig;
  signal?: AbortSignal;
}

export interface DetailedScan {
  content: TrendScanContent;
  /** Every cleaned signal collected (all sources, with geography), before ranking. */
  signals: TrendSignal[];
  /** Every ranked cluster with full member signals (content.trends keeps only the top ones). */
  ranked: RankedTrend[];
  now: number;
  rankVersion: RankVersion;
  weights: RankWeights;
  /** Persistable safety label per trend id (when the model review ran). */
  safetyLabels: Record<string, string>;
}

export async function scanTrends(workspace: Workspace, opts: ScanOptions = {}): Promise<TrendScanContent> {
  return (await scanTrendsDetailed(workspace, opts)).content;
}

/** `scanTrends` plus the raw material the persisted path logs (observations, clusters). */
export async function scanTrendsDetailed(workspace: Workspace, opts: ScanOptions = {}): Promise<DetailedScan> {
  const started = Date.now();
  const stored = await (await getTrendStore()).getPrimaryLocation(workspace.id).catch(() => null);
  const location = await resolveWorkspaceGeo(workspace, stored, opts.signal);
  const now = opts.now ?? Date.now();
  const query = { ...buildTrendQuery(workspace, location), now, signal: opts.signal };
  const { signals, reports } = await collectSignals(query, opts);

  const events = mergeEvents(await (await getTrendStore()).listLocalEvents().catch(() => []));
  const rankOpts = { keywords: businessKeywords(workspace), industry: workspace.industry, now, festivalAllowlist: festivalAllowlist(events) };
  const maxCandidates = opts.maxCandidates ?? 30;

  // v1 is the reference; v2 runs when served or in shadow mode. Both are pure functions of the same signals.
  const cfg = opts.rankConfig ?? rankConfigFromEnv(process.env);
  // Weights only matter to v2; v1 keeps its constants, so a v1-only scan records the static prior.
  const weights = cfg.serve === "v2" || cfg.shadow ? await loadRankWeights({ industry: workspace.industry, stateCode: location.regionCode, seed: scanSeed(workspace.id, now) }) : staticWeights();
  const rankV1 = () => rankSignals(signals, rankOpts);
  const rankV2 = async () => rankSignalsV2(signals, { ...rankOpts, weights: weights.weights, baselines: await loadBaselines(signals, location, now) });
  const select = (version: RankVersion, ranked: RankedTrend[]) => (version === "v2" ? selectCandidatesV2(ranked, { max: maxCandidates, seed: scanSeed(workspace.id, now) }) : selectCandidates(ranked, maxCandidates));

  let ranked = cfg.serve === "v2" ? await rankV2() : rankV1();

  // Optional model safety review of the served ranking (regex stays as the pre-block); fails closed.
  let safetyLabels: Record<string, string> = {};
  let pool = ranked;
  if (safetyLlmEnabled(process.env)) {
    const reviewed = ranked.filter((t) => t.safety.safe && needsModelCheck(t)).sort((a, b) => 0.55 * b.score + 0.45 * b.relevance - (0.55 * a.score + 0.45 * a.relevance)).slice(0, SAFETY_REVIEW_LIMIT);
    const cls = await classifyTrends(reviewed, { overrides: opts.overrides });
    ranked = applySafety(ranked, cls.verdicts);
    safetyLabels = labelsOf(cls.verdicts);
    // In model mode only reviewed trends (and weather/calendar items) may become candidates.
    pool = cls.mode === "model" ? ranked.filter((t) => cls.verdicts.has(t.id) || !needsModelCheck(t)) : ranked;
  }
  const candidates = select(cfg.serve, pool);
  const other = cfg.shadow ? (cfg.serve === "v2" ? { ranked: rankV1() } : { ranked: await rankV2() }) : null;
  const otherCandidates = other ? select(cfg.serve === "v2" ? "v1" : "v2", other.ranked) : [];

  const match = candidates.length
    ? cfg.serve === "v2"
      ? await matchTrendsToBusinessV2(workspace, location, candidates, { overrides: opts.overrides, recentKeys: await recentKeysFor(workspace.id, now), keyOf: clusterKeyOf })
      : await matchTrendsToBusiness(workspace, location, candidates, { overrides: opts.overrides })
    : { data: { summary: "No trend sources answered; try again in a few minutes.", matches: [] }, meta: { provider: "none", mock: true } };

  // Keep every matched trend even if it falls outside the top list.
  const matchedIds = new Set(match.data.matches.map((m) => m.trendId));
  const trends = ranked.filter((t, i) => i < KEEP_TRENDS || matchedIds.has(t.id)).map((t) => ({ ...t, signals: t.signals.slice(0, 5) }));

  const content: TrendScanContent = {
    location,
    reports,
    trends,
    matches: match.data.matches,
    summary: match.data.summary,
    provider: String(match.meta.provider),
    mock: Boolean(match.meta.mock),
    totalSignals: signals.length,
    durationMs: Date.now() - started,
    rankVersion: cfg.serve,
    ...(other
      ? {
          shadow: {
            rankVersion: cfg.serve === "v2" ? ("v1" as const) : ("v2" as const),
            weightsVersion: weights.version,
            trends: other.ranked.slice(0, 30).map((t) => ({ ...t, signals: [] })),
            candidateIds: otherCandidates.map((t) => t.id),
            overlapTop10: topKOverlap(ranked.map((t) => t.id), other.ranked.map((t) => t.id), 10),
          },
        }
      : {}),
  };
  return { content, signals, ranked, now, rankVersion: cfg.serve, weights, safetyLabels };
}

/** Deterministic exploration seed: the same workspace on the same day explores the same way. */
export function scanSeed(workspaceId: string, now: number): number {
  return parseInt(hashId(`${workspaceId}|${utcDay(now)}`), 36) >>> 0;
}

/** Creates a TrendScan row; run `runTrendScan` afterwards (e.g. in `after()`). */
export async function startTrendScan(workspaceId: string): Promise<TrendScan> {
  const repo = await getRepository();
  const workspace = await repo.getWorkspace(workspaceId);
  if (!workspace) throw new Error("Workspace not found");
  return repo.createTrendScan(workspaceId, workspace.location);
}

export async function runTrendScan(workspaceId: string, scanId: string, opts: ScanOptions = {}): Promise<TrendScan | null> {
  const repo = await getRepository();
  try {
    const workspace = await repo.getWorkspace(workspaceId);
    if (!workspace) throw new Error("Workspace not found");
    const { content, signals, now, rankVersion, weights, safetyLabels } = await scanTrendsDetailed(workspace, { ...opts, signal: opts.signal ?? AbortSignal.timeout(STALE_SCAN_MS - 30_000) });
    // Learning data: best effort, never fails the scan.
    await recordObservations(signals, content.reports, now);
    await recordClusters(content.trends, workspaceId, scanId, now, safetyLabels);
    return repo.updateTrendScan(workspaceId, scanId, { status: "ready", content, provider: content.provider, error: null, rankVersion, weightsVersion: weights.version, weightsSnapshot: weights.weights });
  } catch (err) {
    console.error("[sitare/trends] scan failed:", err);
    return repo.updateTrendScan(workspaceId, scanId, { status: "failed", error: err instanceof Error ? err.message : String(err) });
  }
}

export async function failIfStaleScan(scan: TrendScan): Promise<TrendScan> {
  if (scan.status !== "running" || Date.now() - Date.parse(scan.updatedAt) < STALE_SCAN_MS) return scan;
  const repo = await getRepository();
  return (await repo.updateTrendScan(scan.workspaceId, scan.id, { status: "failed", error: "The scan stopped responding. Run it again." })) ?? scan;
}

/** Turns a matched trend into a request for the content pipeline. */
export function matchToGenerationInput(match: TrendMatch, opts: { platform?: Platform; notes?: string; assetIds?: string[] } = {}): GenerationInput {
  const topic = `${match.angle}`.replace(/\s+/g, " ").trim().slice(0, 200);
  return {
    topic: topic.length >= 3 ? topic : match.title.slice(0, 200),
    platform: opts.platform ?? "instagram",
    notes: opts.notes,
    assetIds: opts.assetIds,
    trend: {
      title: match.title.slice(0, 240),
      angle: match.angle,
      hook: match.hook,
      localConnection: match.localConnection,
      format: match.format,
      formatNotes: match.formatNotes,
      visualIdea: match.visualIdea,
      hashtags: match.hashtags.slice(0, 15),
      sources: match.sources,
      url: match.url && /^https?:\/\//.test(match.url) ? match.url : undefined,
      ...(match.tone ? { tone: match.tone } : {}),
    },
  };
}
