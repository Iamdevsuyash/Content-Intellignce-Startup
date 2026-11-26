/**
 * Background trend fetcher. `runTrendFetch` polls free sources into global TrendSignal rows;
 * `runTrendMatch` turns them into per-workspace live Trend rows that Content Ideas reads.
 * Both are started by the cron routes under src/app/api/cron/trends. See docs/reference/ARCHITECTURE.md.
 */
export { runTrendFetch, type FetchReport } from "./ingest";
export { rematchWorkspaceTrends, runTrendMatch } from "./match";
export { trendDiagnostics, type TrendDiagnostics } from "./diagnostics";
