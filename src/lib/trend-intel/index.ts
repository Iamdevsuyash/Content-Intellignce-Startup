/**
 * Sitare live trend intelligence — server-only. See docs/reference/TREND_PIPELINE.md.
 *
 *   sources/* → collect → rank → match → service (scan, persist, hand-off to the content pipeline)
 */
import "server-only";

export * from "./types";
export { scanTrends, startTrendScan, runTrendScan, failIfStaleScan, matchToGenerationInput, STALE_SCAN_MS, type ScanOptions } from "./service";
export { collectSignals, TREND_SOURCES } from "./collect";
export { rankSignals, selectCandidates, safetyCheck } from "./rank";
export { matchTrendsToBusiness } from "./match";
export { resolveLocation, parseLocation } from "./location";
