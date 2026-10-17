/**
 * Which source weights a scan ranks with (v2 only; v1 always uses its static constants).
 *
 *   no reliability data yet        → the static priors, exactly
 *   a stored weights version       → the most specific scope with enough feedback
 *                                    (industry×state, industry, state), else global
 *   TREND_THOMPSON=true            → weights drawn from each source's posterior, seeded per scan
 */
import "server-only";
import { getLearningStore } from "./learning-store";
import { pickScope, scopeKeys, thompsonWeights, type SourceEvidence, type SourceWeightRow } from "./reliability";
import { seededRandom } from "./rank";
import { ALL_SOURCE_IDS, priorWeights } from "./registry";
import type { TrendSourceId } from "./types";

/** Version id of the static prior weights (what scans use when no adaptive version exists). */
export const STATIC_WEIGHTS_VERSION = "static-v1";
/** Effective feedback events a scope needs before it is preferred over its parent. */
export const MIN_SCOPE_EVENTS = 20;

export interface RankWeights {
  version: string;
  weights: Record<TrendSourceId, number>;
  scope: string;
  kind: "static" | "adaptive" | "thompson";
}

export interface LoadWeightsArgs {
  industry?: string;
  stateCode?: string;
  /** Seed for Thompson sampling (per scan). */
  seed?: number;
  env?: Record<string, string | undefined>;
}

const truthy = (v: string | undefined) => v !== undefined && /^(1|true|yes|on)$/i.test(v.trim());

export const staticWeights = (): RankWeights => ({ version: STATIC_WEIGHTS_VERSION, weights: priorWeights(), scope: "global", kind: "static" });

export async function loadRankWeights(args: LoadWeightsArgs = {}): Promise<RankWeights> {
  try {
    const rows = await (await getLearningStore()).listReliability();
    if (!rows.length) return staticWeights();

    const nByScope: Record<string, number> = {};
    for (const r of rows) nByScope[r.scope] = (nByScope[r.scope] ?? 0) + r.n;
    const keys = scopeKeys(args.industry ?? "", args.stateCode ?? "");
    const scope = pickScope(keys, nByScope, MIN_SCOPE_EVENTS);
    const scoped = rows.filter((r) => r.scope === scope);
    const use = scoped.length ? scoped : rows.filter((r) => r.scope === "global");
    if (!use.length) return staticWeights();

    const weights = priorWeights();
    for (const r of use) if (ALL_SOURCE_IDS.includes(r.source as TrendSourceId)) weights[r.source as TrendSourceId] = r.weight;
    const base = `${use[0].weightsVersion}@${scoped.length ? scope : "global"}`;

    if (truthy((args.env ?? process.env).TREND_THOMPSON) && args.seed !== undefined) {
      const swr: SourceWeightRow[] = use.map((r) => ({ source: r.source, scope: r.scope, prior: r.priorWeight, weight: r.weight, alpha: r.alpha, beta: r.beta, n: r.n, healthScore: r.healthScore, rewardIndex: 0.5, unique: r.uniqueContribution ?? 0 }));
      const evidence: Record<string, SourceEvidence> = Object.fromEntries(use.map((r) => [r.source, { okRateEwma: r.healthScore }]));
      const sampled = thompsonWeights(swr, evidence, seededRandom(args.seed));
      for (const [s, w] of Object.entries(sampled)) weights[s as TrendSourceId] = w;
      return { version: `${base}+ts`, weights, scope, kind: "thompson" };
    }
    return { version: base, weights, scope, kind: "adaptive" };
  } catch (err) {
    console.warn("[sitare/trends] adaptive weights unavailable, using the static priors:", err instanceof Error ? err.message : err);
    return staticWeights();
  }
}
