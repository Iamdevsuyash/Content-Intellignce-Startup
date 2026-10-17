/**
 * Which source weights a scan ranks with. Until adaptive weights exist (see `reliability.ts`) this
 * is the static prior, which equals the v1 `SOURCE_WEIGHT` exactly.
 */
import "server-only";
import { priorWeights } from "./registry";
import type { TrendSourceId } from "./types";

/** Version id of the static prior weights (what scans use when no adaptive version exists). */
export const STATIC_WEIGHTS_VERSION = "static-v1";

export interface RankWeights {
  version: string;
  weights: Record<TrendSourceId, number>;
}

export async function loadRankWeights(): Promise<RankWeights> {
  return { version: STATIC_WEIGHTS_VERSION, weights: priorWeights() };
}
