/**
 * Nightly job: turns a month of source health, trend agreement and user feedback into a new
 * weights version (`SourceReliability` rows). Scans read the latest version; with no data the
 * weights equal the static priors exactly (see `reliability.ts`).
 *
 * All numbers come from `reliability.ts` (pure). This file only gathers inputs and stores outputs.
 */
import "server-only";
import { getRepository } from "@/lib/data";
import { getLearningStore, type FeedbackRow, type ObservationRow, type ReliabilityRow } from "./learning-store";
import { rbo as rboOf, computeWeights, corroborationRate, leadLag, okRateEwma, scopeKeys, type FeedbackInput, type RewardEvent, type SourceEvidence } from "./reliability";
import { utcDay } from "./health";
import { clusterKeyOf } from "./observe";
import { ALL_SOURCE_IDS, priorWeights } from "./registry";
import { getTrendStore } from "./store";

const DAY = 86_400_000;
export const HEALTH_WINDOW_DAYS = 30;
export const FEEDBACK_WINDOW_DAYS = 90;
export const AGREEMENT_WINDOW_DAYS = 7;
export const OBSERVATION_WINDOW_DAYS = 14;

export interface WeightsJobResult {
  version: string;
  rows: number;
  scopes: string[];
  evidence: Record<string, SourceEvidence & { leadLagHours?: number }>;
  feedbackEvents: number;
}

const weightsVersionFor = (now: number) => `w-${utcDay(now)}`;

/** Ordered cluster keys per (source, geoKey, day) from observations, for self-consistency (RBO). */
function dailyLists(observations: ObservationRow[]): Map<string, Map<string, string[]>> {
  const grouped = new Map<string, Map<string, { key: string; rank: number }[]>>();
  for (const o of observations) {
    const k = `${o.source}|${o.geoKey}`;
    const day = o.observedAt.slice(0, 10);
    const byDay = grouped.get(k) ?? new Map();
    byDay.set(day, [...(byDay.get(day) ?? []), { key: clusterKeyOf(o.title), rank: o.sourceRank ?? 9999 }]);
    grouped.set(k, byDay);
  }
  const out = new Map<string, Map<string, string[]>>();
  for (const [k, byDay] of grouped) {
    const days = new Map<string, string[]>();
    for (const [day, items] of byDay) days.set(day, [...new Map(items.sort((a, b) => a.rank - b.rank).map((i) => [i.key, i.key])).keys()]);
    out.set(k, days);
  }
  return out;
}

/** Mean RBO between the two most recent days with data, over a source's geographies. */
function selfConsistency(source: string, lists: Map<string, Map<string, string[]>>): number | undefined {
  const scores: number[] = [];
  for (const [k, byDay] of lists) {
    if (!k.startsWith(`${source}|`)) continue;
    const days = [...byDay.keys()].sort();
    if (days.length < 2) continue;
    scores.push(rboOf(byDay.get(days[days.length - 1])!, byDay.get(days[days.length - 2])!));
  }
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : undefined;
}

export async function runWeightsJob(now = Date.now()): Promise<WeightsJobResult> {
  const trendStore = await getTrendStore();
  const learning = await getLearningStore();
  const repo = await getRepository();
  const sources = ALL_SOURCE_IDS as string[];
  const priors = priorWeights() as Record<string, number>;

  // 1. Health: EWMA of daily ok-rate, newest item age of the latest day.
  const health = await trendStore.listHealth(utcDay(now - HEALTH_WINDOW_DAYS * DAY));
  const evidence: Record<string, SourceEvidence> = {};
  for (const source of sources) {
    const perDay = new Map<string, { ok: number; attempts: number; age?: number }>();
    for (const r of health.filter((h) => h.source === source)) {
      const d = perDay.get(r.day) ?? { ok: 0, attempts: 0 };
      d.ok += r.ok;
      d.attempts += r.attempts;
      if (r.newestItemAgeH !== null) d.age = Math.min(d.age ?? Infinity, r.newestItemAgeH);
      perDay.set(r.day, d);
    }
    const days = [...perDay.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (days.length) evidence[source] = { okRateEwma: okRateEwma(days.map(([, d]) => d)), newestAgeH: days[days.length - 1][1].age };
  }

  // 2. Agreement and corroboration from the clusters workspaces saw this week.
  const clusters = await learning.listAllClusters(now - AGREEMENT_WINDOW_DAYS * DAY);
  const sets: Record<string, Set<string>> = {};
  for (const c of clusters) for (const s of c.sources) (sets[s] ??= new Set()).add(c.clusterKey);
  for (const source of Object.keys(sets)) (evidence[source] ??= {}).corroborationRate = corroborationRate(source, sets);

  // 3. Self-consistency (RBO between consecutive days) and lead-lag against Google Trends.
  const observations = await learning.listObservations({ sinceMs: now - OBSERVATION_WINDOW_DAYS * DAY });
  const lists = dailyLists(observations);
  const firstSeen: Record<string, Record<string, number>> = {};
  for (const o of observations) {
    const key = clusterKeyOf(o.title);
    const t = Date.parse(o.observedAt);
    const m = (firstSeen[o.source] ??= {});
    m[key] = Math.min(m[key] ?? Infinity, t);
  }
  const leadLagBy: Record<string, number | undefined> = {};
  for (const source of sources) {
    const rbo = selfConsistency(source, lists);
    if (rbo !== undefined) (evidence[source] ??= {}).agreementRbo = rbo;
    const ll = leadLag(firstSeen, source);
    leadLagBy[source] = ll.medianHours;
    if (ll.medianHours !== undefined) (evidence[source] ??= {}).leadLagHours = ll.medianHours;
  }

  // 4. Feedback by scope (industry, state, industry × state).
  const feedback = await learning.listFeedback({ sinceMs: now - FEEDBACK_WINDOW_DAYS * DAY });
  const links = new Map((await learning.listPostLinks(now - FEEDBACK_WINDOW_DAYS * DAY)).map((l) => [l.generationId, l]));
  const scopeOf = new Map<string, { industry?: string; state?: string }>();
  const scopeFor = async (workspaceId: string) => {
    const cached = scopeOf.get(workspaceId);
    if (cached) return cached;
    const [ws, loc] = await Promise.all([repo.getWorkspace(workspaceId).catch(() => null), trendStore.getPrimaryLocation(workspaceId).catch(() => null)]);
    const v = { industry: ws?.industry, state: loc?.stateCode };
    scopeOf.set(workspaceId, v);
    return v;
  };
  const byScope: Record<string, FeedbackInput[]> = { global: [] };
  for (const f of feedback as FeedbackRow[]) {
    const input: FeedbackInput = { event: f.event as RewardEvent, contributingSources: f.contributingSources, engagementRatio: f.generationId ? links.get(f.generationId)?.engagementRatio : undefined };
    byScope.global.push(input);
    const { industry, state } = await scopeFor(f.workspaceId);
    const k = scopeKeys(industry ?? "", state ?? "");
    if (industry) (byScope[k.industry] ??= []).push(input);
    if (state) (byScope[k.state] ??= []).push(input);
    if (industry && state) (byScope[k.industryState] ??= []).push(input);
  }

  // 5. Previous weights, for the daily limit; then compute and store a new version.
  const previous: Record<string, Record<string, number>> = {};
  for (const r of await learning.listReliability()) (previous[r.scope] ??= {})[r.source] = r.weight;
  const result = computeWeights({ sources, priors, evidence, feedbackByScope: byScope, previous });

  const version = weightsVersionFor(now);
  const computedAt = new Date(now).toISOString();
  const rows: ReliabilityRow[] = [];
  for (const [scope, list] of Object.entries(result)) {
    for (const r of list) {
      const ev = evidence[r.source] ?? {};
      rows.push({
        weightsVersion: version,
        source: r.source,
        scope,
        geoKey: "",
        okRateEwma: ev.okRateEwma,
        healthScore: r.healthScore,
        agreementRbo: ev.agreementRbo,
        corroborationRate: ev.corroborationRate,
        leadLagHours: leadLagBy[r.source],
        uniqueContribution: r.unique,
        alpha: r.alpha,
        beta: r.beta,
        n: Math.round(r.n * 1000) / 1000,
        priorWeight: r.prior,
        weight: r.weight,
        computedAt,
      });
    }
  }
  await learning.putReliability(rows);
  return { version, rows: rows.length, scopes: Object.keys(result), evidence, feedbackEvents: feedback.length };
}
