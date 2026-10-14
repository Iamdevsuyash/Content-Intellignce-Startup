/**
 * Calibrates the performance predictor against what happened. Pure functions, no I/O.
 *
 * The editorial weights in `performance-score.ts` stay the prior: they are never refitted. What is
 * learned per workspace is a small correction applied to the finished score, from posts that have
 * both the prediction stored when they were published (`Publication.predictedScore`, always the raw
 * heuristic score, so the fit never feeds on its own output) and real insights:
 *
 *     adjusted = pivot + slope * (raw - pivot) + bias
 *
 * `bias` moves the whole scale up or down (the heuristic is systematically too generous or too harsh
 * for this account); `slope` stretches or compresses it around the account's average prediction.
 * Both are least-squares estimates over recency-weighted pairs, then shrunk toward "no change" by
 * how much evidence there is, and clamped. Below `MIN_CALIBRATION_POSTS` nothing is applied at all.
 */
import type { Post, Publication } from "@/lib/types";

/** Fewer published posts with outcomes than this and the score is left exactly as the heuristic made it. */
export const MIN_CALIBRATION_POSTS = 8;
/** How many posts' worth of "no information" the fit starts from: the shrinkage is n_eff / (n_eff + this). */
export const CALIBRATION_PRIOR_POSTS = 10;
/** A post's weight halves every this many days, so the fit follows the account as it changes. */
export const CALIBRATION_HALF_LIFE_DAYS = 60;
/** Numbers of a very young post are still growing; it is not judged until it is this old. */
export const CALIBRATION_MATURE_DAYS = 3;
export const MAX_CALIBRATION_BIAS = 15;
export const MIN_CALIBRATION_SLOPE = 0.7;
export const MAX_CALIBRATION_SLOPE = 1.3;
/** Predictions that barely differ say nothing about slope; below this spread it stays at 1. */
const MIN_PREDICTION_SPREAD = 5;
const DAY_MS = 24 * 3600_000;

/** One post: what Sitare predicted, what happened, and when it went out. */
export interface CalibrationPair {
  predicted: number;
  actual: number;
  /** ISO time the post was published. */
  at: string;
}

export interface Calibration {
  /** False when nothing is adjusted: `reason` says why. */
  applied: boolean;
  reason?: string;
  /** Posts with both a prediction and an outcome that the fit looked at. */
  samples: number;
  minSamples: number;
  /** Recency-weighted number of posts the evidence is worth (<= samples). */
  effectiveSamples: number;
  /** 0–1: how much of the fitted correction is used (the rest stays at "no change"). */
  shrinkage: number;
  /** The average predicted score of those posts; the slope turns around it. */
  pivot: number;
  slope: number;
  bias: number;
  /** Mean absolute gap between prediction and outcome over those posts, before and after (in-sample). */
  errorBefore: number | null;
  errorAfter: number | null;
}

/** The correction as applied to one score, for the UI and the AI context. */
export interface CalibrationApplied {
  /** Points added to the raw score (negative lowers it). */
  delta: number;
  samples: number;
  summary: string;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

function idle(samples: number, reason: string): Calibration {
  return { applied: false, reason, samples, minSamples: MIN_CALIBRATION_POSTS, effectiveSamples: 0, shrinkage: 0, pivot: 0, slope: 1, bias: 0, errorBefore: null, errorAfter: null };
}

/** The "do nothing" calibration, for a workspace with no history. */
export const NO_CALIBRATION: Calibration = idle(0, "No published posts with results yet.");

/** The score after the correction, 0–100. */
function adjust(raw: number, c: Pick<Calibration, "pivot" | "slope" | "bias">): number {
  return clamp(c.pivot + c.slope * (raw - c.pivot) + c.bias, 0, 100);
}

/**
 * Pairs a publication's stored prediction with the post its insights became. Posts younger than
 * `CALIBRATION_MATURE_DAYS` are left out, as is anything without a prediction or without numbers.
 */
export function calibrationPairs(publications: Publication[], posts: Post[], now = new Date()): CalibrationPair[] {
  const byExternalId = new Map<string, Post>();
  for (const p of posts) if (p.externalId) byExternalId.set(p.externalId, p);
  const seen = new Set<string>();
  const pairs: CalibrationPair[] = [];
  for (const pub of publications) {
    if (pub.predictedScore == null || !pub.externalId || seen.has(pub.externalId)) continue;
    const post = byExternalId.get(pub.externalId);
    if (!post || !Number.isFinite(post.performanceScore)) continue;
    const at = new Date(post.publishedAt).getTime();
    if (!Number.isFinite(at) || at > now.getTime() - CALIBRATION_MATURE_DAYS * DAY_MS) continue;
    seen.add(pub.externalId);
    pairs.push({ predicted: pub.predictedScore, actual: post.performanceScore, at: post.publishedAt });
  }
  return pairs;
}

/**
 * Fits the correction. Returns an unapplied calibration (identity) below the minimum sample, and
 * also if the fitted correction would not have reduced the error on the posts it was fitted from.
 */
export function fitCalibration(pairs: CalibrationPair[], now = new Date()): Calibration {
  const valid = pairs.filter((p) => Number.isFinite(p.predicted) && Number.isFinite(p.actual) && Number.isFinite(new Date(p.at).getTime()));
  const n = valid.length;
  if (n < MIN_CALIBRATION_POSTS) return idle(n, `Needs ${MIN_CALIBRATION_POSTS - n} more published ${MIN_CALIBRATION_POSTS - n === 1 ? "post" : "posts"} with results (${n} of ${MIN_CALIBRATION_POSTS}).`);

  const w = valid.map((p) => Math.pow(0.5, Math.max(0, now.getTime() - new Date(p.at).getTime()) / DAY_MS / CALIBRATION_HALF_LIFE_DAYS));
  const sw = w.reduce((s, v) => s + v, 0);
  const sw2 = w.reduce((s, v) => s + v * v, 0);
  const effective = sw2 > 0 ? (sw * sw) / sw2 : 0; // Kish effective sample size
  const xBar = valid.reduce((s, p, i) => s + w[i] * p.predicted, 0) / sw;
  const yBar = valid.reduce((s, p, i) => s + w[i] * p.actual, 0) / sw;
  const sxx = valid.reduce((s, p, i) => s + w[i] * (p.predicted - xBar) ** 2, 0) / sw;
  const sxy = valid.reduce((s, p, i) => s + w[i] * (p.predicted - xBar) * (p.actual - yBar), 0) / sw;

  const shrinkage = effective / (effective + CALIBRATION_PRIOR_POSTS);
  const bias = clamp(shrinkage * (yBar - xBar), -MAX_CALIBRATION_BIAS, MAX_CALIBRATION_BIAS);
  const fittedSlope = Math.sqrt(sxx) >= MIN_PREDICTION_SPREAD ? sxy / sxx : 1;
  const slope = clamp(1 + shrinkage * (fittedSlope - 1), MIN_CALIBRATION_SLOPE, MAX_CALIBRATION_SLOPE);

  const fit = { pivot: xBar, slope, bias };
  const mae = (f: (x: number) => number) => valid.reduce((s, p) => s + Math.abs(f(p.predicted) - p.actual), 0) / n;
  const errorBefore = round1(mae((x) => x));
  const errorAfter = round1(mae((x) => adjust(x, fit)));
  const base = { samples: n, minSamples: MIN_CALIBRATION_POSTS, effectiveSamples: round1(effective), shrinkage: Math.round(shrinkage * 100) / 100, pivot: round1(xBar), slope: Math.round(slope * 100) / 100, bias: round1(bias), errorBefore, errorAfter };
  if (errorAfter > errorBefore) return { ...base, applied: false, reason: "The correction would not have reduced the error on past posts.", slope: 1, bias: 0 };
  return { ...base, applied: true };
}

/** The score with the correction applied, and by how many points it moved. Unchanged when not applied. */
export function applyCalibration(raw: number, calibration?: Calibration | null): { score: number; delta: number } {
  if (!calibration?.applied) return { score: raw, delta: 0 };
  const score = Math.round(adjust(raw, calibration));
  return { score, delta: score - raw };
}

/** One plain sentence on what calibration did (or why it has not started), for the UI and the AI context. */
export function describeCalibration(calibration?: Calibration | null): string | undefined {
  if (!calibration || (calibration.samples === 0 && !calibration.applied)) return undefined;
  if (!calibration.applied) return `Predictions are not calibrated yet: ${calibration.reason ?? "not enough results"}`;
  const shift = Math.round(adjust(calibration.pivot, calibration) - calibration.pivot);
  const direction = shift === 0 ? "about the same" : `${shift > 0 ? "up" : "down"} ${Math.abs(shift)} point${Math.abs(shift) === 1 ? "" : "s"}`;
  return `Predicted scores are calibrated from ${calibration.samples} of this account's published posts (scores typically move ${direction}; the average gap to real results was ${calibration.errorBefore} points, now ${calibration.errorAfter} on those posts).`;
}

/** What the correction did to one score, or undefined when calibration is not applied. */
export function calibrationNote(calibration: Calibration | null | undefined, delta: number): CalibrationApplied | undefined {
  if (!calibration?.applied) return undefined;
  return { delta, samples: calibration.samples, summary: describeCalibration(calibration)! };
}
