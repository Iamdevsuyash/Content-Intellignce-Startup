/**
 * Source reliability and adaptive weights. Everything here is a pure function of its arguments
 * (no clock, no randomness except a passed-in generator, no I/O); `weights-job.ts` feeds it from
 * the database and stores the result.
 *
 * The idea: each source starts at a static prior weight. As evidence arrives — the source answers
 * reliably and freshly (health), agrees with the others (corroboration), and the trends it
 * contributes to are actually used (feedback) — its weight moves, slowly (at most ±20 % a day),
 * inside [0.2, 1.5]. With no evidence at all the weight is exactly the prior.
 */

export const EWMA_LAMBDA = 0.2;
export const MIN_WEIGHT = 0.2;
export const MAX_WEIGHT = 1.5;
export const MAX_DAILY_CHANGE = 0.2;
/** Evidence at which data and prior count equally: lambda = n0 / (n0 + n). */
export const N0 = 50;
/** Strength (pseudo-observations) of the parent scope's mean when it acts as a prior. */
export const PRIOR_STRENGTH_M = 20;
export const REWARD_CAP = 1.5;

/* ---------------------------------- smoothing and health ---------------------------------- */

/** Exponentially weighted moving average; the first observation is taken as is. */
export function ewma(prev: number | undefined, x: number, lambda = EWMA_LAMBDA): number {
  return prev === undefined ? x : lambda * x + (1 - lambda) * prev;
}

/** 1 while the newest item is at most 48 h old, then falls linearly to 0.3 at 14 days. Unknown age counts as fresh. */
export function freshnessFactor(newestAgeH: number | undefined): number {
  if (newestAgeH === undefined || newestAgeH <= 48) return 1;
  return Math.max(0.3, 1 - ((newestAgeH - 48) / (14 * 24 - 48)) * 0.7);
}

/** Health 0–1 = EWMA of the daily ok-rate × freshness; undefined when there is no ok-rate yet. */
export function healthScore(okRateEwma: number | undefined, newestAgeH?: number): number | undefined {
  if (okRateEwma === undefined) return undefined;
  return Math.max(0, Math.min(1, okRateEwma)) * freshnessFactor(newestAgeH);
}

/** Daily ok-rates in chronological order → EWMA (undefined for no days). */
export function okRateEwma(daily: { ok: number; attempts: number }[], lambda = EWMA_LAMBDA): number | undefined {
  let v: number | undefined;
  for (const d of daily) if (d.attempts > 0) v = ewma(v, d.ok / d.attempts, lambda);
  return v;
}

/* ---------------------------------- agreement between sources ---------------------------------- */

/** Rank-biased overlap of two ranked lists (truncated at the shorter list, normalised so identical lists score 1). */
export function rbo(listA: string[], listB: string[], p = 0.9): number {
  const k = Math.min(listA.length, listB.length);
  if (k === 0) return 0;
  const seenA = new Set<string>();
  const seenB = new Set<string>();
  let inter = 0;
  let sum = 0;
  for (let d = 1; d <= k; d++) {
    const a = listA[d - 1];
    const b = listB[d - 1];
    if (a === b) {
      if (!seenA.has(a) && !seenB.has(a)) inter++;
    } else {
      if (seenB.has(a)) inter++;
      if (seenA.has(b)) inter++;
    }
    seenA.add(a);
    seenB.add(b);
    sum += p ** (d - 1) * (inter / d);
  }
  return Math.min(1, ((1 - p) / (1 - p ** k)) * sum);
}

export function jaccard<T>(a: Set<T>, b: Set<T>): number {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/** Pairwise Jaccard of the sets of trends each source saw. The diagonal is 1 for non-empty sources. */
export function agreementMatrix(clusterSetsBySource: Record<string, Set<string>>): Record<string, Record<string, number>> {
  const sources = Object.keys(clusterSetsBySource);
  const out: Record<string, Record<string, number>> = {};
  for (const a of sources) {
    out[a] = {};
    for (const b of sources) out[a][b] = a === b ? (clusterSetsBySource[a].size ? 1 : 0) : jaccard(clusterSetsBySource[a], clusterSetsBySource[b]);
  }
  return out;
}

/** Share of a source's trends that at least one other source also saw. Undefined for an empty source. */
export function corroborationRate(source: string, clusterSetsBySource: Record<string, Set<string>>): number | undefined {
  const mine = clusterSetsBySource[source];
  if (!mine || !mine.size) return undefined;
  const others = Object.entries(clusterSetsBySource).filter(([s]) => s !== source);
  let shared = 0;
  for (const c of mine) if (others.some(([, set]) => set.has(c))) shared++;
  return shared / mine.size;
}

/**
 * Does a source see trends before the reference (Google Trends)? Median over the trends both saw,
 * within `windowH` hours, of `firstSeen(reference) − firstSeen(source)` in hours: positive means
 * the source leads. `firstSeen[source][clusterKey]` is epoch ms.
 */
export function leadLag(firstSeen: Record<string, Record<string, number>>, source: string, reference = "google-trends", windowH = 72): { medianHours: number | undefined; n: number } {
  const mine = firstSeen[source] ?? {};
  const ref = firstSeen[reference] ?? {};
  const diffs: number[] = [];
  for (const [key, t] of Object.entries(mine)) {
    const r = ref[key];
    if (r === undefined) continue;
    const h = (r - t) / 3_600_000;
    if (Math.abs(h) <= windowH) diffs.push(h);
  }
  diffs.sort((a, b) => a - b);
  if (!diffs.length) return { medianHours: undefined, n: 0 };
  const mid = diffs.length >> 1;
  return { medianHours: diffs.length % 2 ? diffs[mid] : (diffs[mid - 1] + diffs[mid]) / 2, n: diffs.length };
}

/* ---------------------------------- rewards ---------------------------------- */

export type RewardEvent = "shown" | "dismissed" | "accepted" | "generated" | "approved" | "published";

export const EVENT_REWARD: Record<RewardEvent, number> = { shown: 0, dismissed: 0, accepted: 0.3, generated: 0.6, approved: 1, published: 1 };

/** Reward of one feedback event; +0.5 when the published post beat the workspace's median engagement (cap 1.5). */
export function rewardFor(event: RewardEvent, engagementRatio?: number): number {
  const base = EVENT_REWARD[event] ?? 0;
  const bonus = event === "published" && engagementRatio !== undefined && engagementRatio > 1 ? 0.5 : 0;
  return Math.min(REWARD_CAP, base + bonus);
}

export interface FeedbackInput {
  event: RewardEvent;
  /** `{ source: rrfShare }`; shares sum to 1. */
  contributingSources: Record<string, number>;
  /** Engagement relative to the workspace median, once the post has data. */
  engagementRatio?: number;
}

export interface WeightedReward {
  r: number;
  w: number;
}

/** Rewards attributed to one source: each event counts with weight equal to the source's share. */
export function rewardsFor(source: string, feedback: FeedbackInput[]): WeightedReward[] {
  const out: WeightedReward[] = [];
  for (const f of feedback) {
    const w = f.contributingSources[source];
    if (w && w > 0) out.push({ r: rewardFor(f.event, f.engagementRatio), w });
  }
  return out;
}

/**
 * Share of a source's positive outcomes that only it produced: Σ reward over events where the
 * source was the only contributor / Σ reward over events it contributed to. 0 when no data.
 */
export function uniqueContribution(source: string, feedback: FeedbackInput[]): number {
  let alone = 0;
  let all = 0;
  for (const f of feedback) {
    if (!(f.contributingSources[source] > 0)) continue;
    const r = rewardFor(f.event, f.engagementRatio);
    all += r;
    if (Object.values(f.contributingSources).filter((x) => x > 0).length === 1) alone += r;
  }
  return all > 0 ? alone / all : 0;
}

/* ---------------------------------- beta posteriors ---------------------------------- */

export interface Posterior {
  alpha: number;
  beta: number;
  mean: number;
  /** Effective number of attributed events (sum of shares). */
  n: number;
}

/** Beta posterior of the reward rate: α += w·r, β += w·(1 − r) with r capped at 1.5 (β never decreases). */
export function betaPosterior(alpha0: number, beta0: number, rewards: WeightedReward[]): Posterior {
  let alpha = alpha0;
  let beta = beta0;
  let n = 0;
  for (const { r, w } of rewards) {
    const rc = Math.min(Math.max(r, 0), REWARD_CAP);
    alpha += w * rc;
    beta += w * Math.max(0, 1 - rc);
    n += w;
  }
  return { alpha, beta, mean: alpha / (alpha + beta), n };
}

/** A prior with the given mean and strength m (pseudo-observations). */
export const priorFromMean = (mean: number, m = PRIOR_STRENGTH_M) => ({ alpha0: m * mean, beta0: m * (1 - mean) });

export type ScopeKey = string;
export const scopeKeys = (industry: string, state: string): { global: ScopeKey; industry: ScopeKey; state: ScopeKey; industryState: ScopeKey } => ({
  global: "global",
  industry: `industry:${industry}`,
  state: `state:${state}`,
  industryState: `industry-state:${industry}:${state}`,
});

/**
 * Hierarchical posteriors. global ← prior mean `globalMean`; industry and state each inherit from
 * global; industry×state inherits from the average of its industry and its state. Each child
 * sees its parent's posterior mean as a prior worth `m` observations, so a thin scope borrows
 * strength and a well-observed one stands on its own.
 */
export function hierarchicalPosteriors(rewardsByScope: Record<ScopeKey, WeightedReward[]>, globalMean = 0.15, m = PRIOR_STRENGTH_M): Record<ScopeKey, Posterior> {
  const out: Record<ScopeKey, Posterior> = {};
  const post = (key: ScopeKey, parentMean: number) => {
    const { alpha0, beta0 } = priorFromMean(parentMean, m);
    out[key] = betaPosterior(alpha0, beta0, rewardsByScope[key] ?? []);
    return out[key];
  };
  const g = post("global", globalMean);
  for (const key of Object.keys(rewardsByScope)) {
    if (key === "global") continue;
    if (key.startsWith("industry:") || key.startsWith("state:")) post(key, g.mean);
  }
  for (const key of Object.keys(rewardsByScope)) {
    if (!key.startsWith("industry-state:")) continue;
    const [, industry, state] = key.split(":");
    const parents = [out[`industry:${industry}`], out[`state:${state}`]].filter(Boolean);
    post(key, parents.length ? parents.reduce((a, p) => a + p.mean, 0) / parents.length : g.mean);
  }
  return out;
}

/** Reward index 0–1 where 0.5 means "as good as the reference": clamp(0.5 · mean / reference). */
export function relativeReward(mean: number, referenceMean: number): number {
  if (!(referenceMean > 0)) return 0.5;
  return Math.max(0, Math.min(1, (0.5 * mean) / referenceMean));
}

/* ---------------------------------- weights ---------------------------------- */

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/**
 * weight = [λ + (1 − λ) · (0.4 + 1.2 R) · (0.95 + 0.1 U)] · prior · health, clamped to [0.2, 1.5],
 * with λ = n0 / (n0 + n). R is the reward index (0.5 = average), U the unique contribution, H the
 * health (0–1, undefined = no evidence). With n = 0 and H unknown or 1 this is exactly `prior`.
 */
export function blendWeight(prior: number, H: number | undefined, R: number, U: number, n: number, n0 = N0): number {
  const lambda = n0 / (n0 + Math.max(0, n));
  const learned = (0.4 + 1.2 * clamp(R, 0, 1)) * (0.95 + 0.1 * clamp(U, 0, 1));
  const health = H === undefined ? 1 : clamp(H, 0.2, 1);
  return clamp((lambda + (1 - lambda) * learned) * prior * health, MIN_WEIGHT, MAX_WEIGHT);
}

/** Moves `prev` towards `next` by at most `maxFrac` of `prev` (±20 % a day). Without a previous weight, `next` is used as is. */
export function limitChange(prev: number | undefined, next: number, maxFrac = MAX_DAILY_CHANGE): number {
  if (prev === undefined || prev <= 0) return next;
  return clamp(next, prev * (1 - maxFrac), prev * (1 + maxFrac));
}

/* ---------------------------------- the whole computation ---------------------------------- */

export interface SourceEvidence {
  okRateEwma?: number;
  newestAgeH?: number;
  agreementRbo?: number;
  corroborationRate?: number;
  leadLagHours?: number;
}

export interface WeightsInput {
  sources: string[];
  priors: Record<string, number>;
  evidence: Record<string, SourceEvidence>;
  /** Feedback by scope (`global`, `industry:x`, `state:y`, `industry-state:x:y`). The global list should hold all of it. */
  feedbackByScope: Record<ScopeKey, FeedbackInput[]>;
  /** Previous weights per scope and source, for the ±20 % daily limit. */
  previous?: Record<ScopeKey, Record<string, number>>;
  m?: number;
  n0?: number;
}

export interface SourceWeightRow {
  source: string;
  scope: ScopeKey;
  prior: number;
  weight: number;
  alpha: number;
  beta: number;
  /** Effective feedback events behind this scope's estimate for the source. */
  n: number;
  healthScore?: number;
  rewardIndex: number;
  unique: number;
}

/** Computes weights for every scope present in `feedbackByScope` (plus `global`). Pure. */
export function computeWeights(input: WeightsInput): Record<ScopeKey, SourceWeightRow[]> {
  const scopes = [...new Set(["global", ...Object.keys(input.feedbackByScope)])];
  const out: Record<ScopeKey, SourceWeightRow[]> = {};

  // Posterior per (scope, source), then the reference mean per scope = average over sources.
  const posteriors: Record<ScopeKey, Record<string, Posterior>> = {};
  for (const source of input.sources) {
    const rewardsByScope: Record<ScopeKey, WeightedReward[]> = {};
    for (const scope of scopes) rewardsByScope[scope] = rewardsFor(source, input.feedbackByScope[scope] ?? []);
    const post = hierarchicalPosteriors(rewardsByScope, 0.15, input.m ?? PRIOR_STRENGTH_M);
    for (const scope of scopes) (posteriors[scope] ??= {})[source] = post[scope];
  }

  for (const scope of scopes) {
    const means = input.sources.map((s) => posteriors[scope][s].mean);
    const reference = means.length ? means.reduce((a, b) => a + b, 0) / means.length : 0;
    out[scope] = input.sources.map((source): SourceWeightRow => {
      const post = posteriors[scope][source];
      const ev = input.evidence[source] ?? {};
      const H = healthScore(ev.okRateEwma, ev.newestAgeH);
      const R = relativeReward(post.mean, reference);
      const U = uniqueContribution(source, input.feedbackByScope[scope] ?? []);
      const raw = blendWeight(input.priors[source], H, R, U, post.n, input.n0 ?? N0);
      // The first night is limited against the prior too: scans were using it until now.
      const weight = limitChange(input.previous?.[scope]?.[source] ?? input.priors[source], raw);
      return { source, scope, prior: input.priors[source], weight, alpha: post.alpha, beta: post.beta, n: post.n, healthScore: H, rewardIndex: R, unique: U };
    });
  }
  return out;
}

/** The most specific scope with at least `minN` effective events, else `global`. */
export function pickScope(candidates: { industryState: ScopeKey; state: ScopeKey; industry: ScopeKey; global: ScopeKey }, nByScope: Record<ScopeKey, number>, minN = 20): ScopeKey {
  for (const k of [candidates.industryState, candidates.industry, candidates.state]) if ((nByScope[k] ?? 0) >= minN) return k;
  return candidates.global;
}

/* ---------------------------------- Thompson sampling ---------------------------------- */

function normalSample(rng: () => number): number {
  const u = Math.max(rng(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Gamma(shape, 1) by Marsaglia and Tsang, using the passed-in generator. */
export function sampleGamma(shape: number, rng: () => number): number {
  if (shape < 1) return sampleGamma(shape + 1, rng) * Math.max(rng(), 1e-12) ** (1 / shape);
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (let i = 0; i < 1000; i++) {
    const x = normalSample(rng);
    const v = (1 + c * x) ** 3;
    if (v <= 0) continue;
    const u = rng();
    if (Math.log(Math.max(u, 1e-12)) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v;
  }
  return d;
}

export function sampleBeta(alpha: number, beta: number, rng: () => number): number {
  const x = sampleGamma(alpha, rng);
  const y = sampleGamma(beta, rng);
  return x + y > 0 ? x / (x + y) : 0.5;
}

/**
 * Ranking-time weights drawn from each source's posterior instead of its mean, so a source with
 * thin evidence is sometimes tried. Seeded per scan for reproducibility. `rows` come from
 * `computeWeights` for the business's scope.
 */
export function thompsonWeights(rows: SourceWeightRow[], evidence: Record<string, SourceEvidence>, rng: () => number, n0 = N0): Record<string, number> {
  const sampled = rows.map((r) => ({ r, mean: sampleBeta(r.alpha, r.beta, rng) }));
  const reference = sampled.length ? sampled.reduce((a, s) => a + s.mean, 0) / sampled.length : 0;
  return Object.fromEntries(
    sampled.map(({ r, mean }) => {
      const ev = evidence[r.source] ?? {};
      return [r.source, blendWeight(r.prior, healthScore(ev.okRateEwma, ev.newestAgeH), relativeReward(mean, reference), r.unique, r.n, n0)];
    }),
  );
}
