/**
 * Source reliability and consistency report (admin page `/admin/trends/sources`, CLI
 * `npm run trends:report`). `buildSourceReport` is a pure function of the stored data;
 * `loadSourceReport` gathers that data.
 *
 * Per source and geography: health (ok / empty / error / 429 rates, latency p50 and p95, item
 * count against its 7-day median, newest item age) and self-consistency (RBO between consecutive
 * days). Per source: cross-source agreement, lead-lag against Google Trends, unique contribution,
 * the feedback funnel, current weight against its prior with history, and weekly score drift (PSI).
 * Alerts only suggest; nothing is disabled automatically.
 */
import { agreementMatrix, corroborationRate, freshnessFactor, leadLag, okRateEwma, rbo, uniqueContribution, type FeedbackInput, type RewardEvent } from "./reliability";
import type { ClusterRow, FeedbackRow, ObservationRow, ReliabilityRow } from "./learning-store";
import type { HealthRow } from "./store";
import { clusterKeyOf } from "./observe";

const DAY = 86_400_000;
export const DRIFT_PSI_THRESHOLD = 0.25;
export const ITEM_DROP_RATIO = 0.5;
export const LOW_HEALTH = 0.3;
export const LOW_HEALTH_DAYS = 3;

export interface ReportInput {
  now: number;
  health: HealthRow[];
  observations: ObservationRow[];
  clusters: ClusterRow[];
  feedback: FeedbackRow[];
  reliability: ReliabilityRow[];
  priors: Record<string, number>;
}

export interface GeoRow {
  source: string;
  geoKey: string;
  days: number;
  attempts: number;
  okRate: number;
  emptyRate: number;
  errorRate: number;
  rate429: number;
  p50Ms: number;
  p95Ms: number;
  itemCount: number;
  itemCountMedian7d?: number;
  itemCountRatio?: number;
  newestAgeH?: number;
  selfConsistency?: number;
}

export interface Funnel {
  shown: number;
  accepted: number;
  generated: number;
  published: number;
}

export interface SourceSummary {
  source: string;
  healthScore?: number;
  corroborationRate?: number;
  leadLagHours?: number;
  leadLagN: number;
  uniqueContribution: number;
  funnel: Funnel;
  prior: number;
  weight?: number;
  weightHistory: { version: string; weight: number; computedAt: string }[];
  /** Weekly drift of the source's volume distribution (PSI), when both weeks have enough data. */
  psi?: number;
  drifting: boolean;
}

export type AlertKind = "item-drop" | "low-health" | "drift";
export interface ReportAlert {
  kind: AlertKind;
  source: string;
  geoKey?: string;
  message: string;
  /** Suggested action. Never applied automatically. */
  suggestion?: string;
}

export interface SourceReport {
  generatedAt: string;
  geoRows: GeoRow[];
  sources: SourceSummary[];
  agreement: { sources: string[]; matrix: number[][] };
  alerts: ReportAlert[];
}

/* ---------------------------------- pure helpers ---------------------------------- */

export function medianOf(values: number[]): number | undefined {
  if (!values.length) return undefined;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Population Stability Index of `actual` against `expected`: bins are the expected values'
 * quantiles, so each expected bin holds about the same share. < 0.1 stable, 0.1–0.25 some drift,
 * > 0.25 a significant shift. Undefined when either side has fewer than `minN` values.
 */
export function psi(expected: number[], actual: number[], bins = 10, minN = 30): number | undefined {
  if (expected.length < minN || actual.length < minN) return undefined;
  const sorted = [...expected].sort((a, b) => a - b);
  const edges: number[] = [];
  for (let i = 1; i < bins; i++) {
    const q = sorted[Math.min(sorted.length - 1, Math.floor((i / bins) * sorted.length))];
    if (!edges.length || q > edges[edges.length - 1]) edges.push(q);
  }
  const share = (values: number[]) => {
    const counts = new Array(edges.length + 1).fill(0);
    for (const v of values) counts[edges.findIndex((e) => v < e) === -1 ? edges.length : edges.findIndex((e) => v < e)]++;
    return counts.map((c) => Math.max(c / values.length, 1e-4));
  };
  const e = share(expected);
  const a = share(actual);
  return e.reduce((sum, ei, i) => sum + (a[i] - ei) * Math.log(a[i] / ei), 0);
}

/** Ordered, de-duplicated cluster keys per (source|geoKey) per UTC day, from observations. */
export function dailyLists(observations: ObservationRow[]): Map<string, Map<string, string[]>> {
  const grouped = new Map<string, Map<string, { key: string; rank: number }[]>>();
  for (const o of observations) {
    const k = `${o.source}|${o.geoKey}`;
    const day = o.observedAt.slice(0, 10);
    const byDay = grouped.get(k) ?? new Map<string, { key: string; rank: number }[]>();
    byDay.set(day, [...(byDay.get(day) ?? []), { key: clusterKeyOf(o.title), rank: o.sourceRank ?? 9999 }]);
    grouped.set(k, byDay);
  }
  const out = new Map<string, Map<string, string[]>>();
  for (const [k, byDay] of grouped) {
    const days = new Map<string, string[]>();
    for (const [day, items] of byDay) days.set(day, [...new Set(items.sort((a, b) => a.rank - b.rank).map((i) => i.key))]);
    out.set(k, days);
  }
  return out;
}

/** RBO between the two most recent days with data for one list key (`source|geoKey`). */
export function consistencyOf(listKey: string, lists: Map<string, Map<string, string[]>>): number | undefined {
  const byDay = lists.get(listKey);
  if (!byDay) return undefined;
  const days = [...byDay.keys()].sort();
  if (days.length < 2) return undefined;
  return rbo(byDay.get(days[days.length - 1])!, byDay.get(days[days.length - 2])!);
}

const weightedFunnel = (source: string, feedback: FeedbackRow[]): Funnel => {
  const f: Funnel = { shown: 0, accepted: 0, generated: 0, published: 0 };
  for (const row of feedback) {
    const share = row.contributingSources[source];
    if (!(share > 0)) continue;
    if (row.event === "shown") f.shown += share;
    else if (row.event === "accepted") f.accepted += share;
    else if (row.event === "generated") f.generated += share;
    else if (row.event === "published") f.published += share;
  }
  return { shown: round(f.shown), accepted: round(f.accepted), generated: round(f.generated), published: round(f.published) };
};

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/* ---------------------------------- the report ---------------------------------- */

export function buildSourceReport(input: ReportInput): SourceReport {
  const { now } = input;
  const today = new Date(now).toISOString().slice(0, 10);

  // --- health per source x geography --------------------------------------------------------
  const byKey = new Map<string, HealthRow[]>();
  for (const h of input.health) byKey.set(`${h.source}|${h.geoKey}`, [...(byKey.get(`${h.source}|${h.geoKey}`) ?? []), h]);
  const lists = dailyLists(input.observations);
  const geoRows: GeoRow[] = [];
  const alerts: ReportAlert[] = [];

  for (const [key, rows] of byKey) {
    const [source, geoKey] = key.split("|");
    const days = [...rows].sort((a, b) => a.day.localeCompare(b.day));
    const attempts = days.reduce((a, r) => a + r.attempts, 0);
    const sum = (f: (r: HealthRow) => number) => days.reduce((a, r) => a + f(r), 0);
    const samples = days.flatMap((r) => r.latencySamples).sort((a, b) => a - b);
    const pct = (p: number) => (samples.length ? samples[Math.min(samples.length - 1, Math.max(0, Math.ceil(p * samples.length) - 1))] : 0);
    const latest = days[days.length - 1];
    const previous = days.slice(0, -1).slice(-7).filter((r) => r.itemCount > 0).map((r) => r.itemCount);
    const med = previous.length >= 3 ? medianOf(previous) : undefined;
    geoRows.push({
      source,
      geoKey,
      days: days.length,
      attempts,
      okRate: attempts ? round(sum((r) => r.ok) / attempts) : 0,
      emptyRate: attempts ? round(sum((r) => r.empty) / attempts) : 0,
      errorRate: attempts ? round(sum((r) => r.error) / attempts) : 0,
      rate429: attempts ? round(sum((r) => r.http429) / attempts) : 0,
      p50Ms: pct(0.5),
      p95Ms: pct(0.95),
      itemCount: latest.itemCount,
      itemCountMedian7d: med,
      itemCountRatio: med ? round(latest.itemCount / med) : undefined,
      newestAgeH: latest.newestItemAgeH ?? undefined,
      selfConsistency: consistencyOf(key, lists) === undefined ? undefined : round(consistencyOf(key, lists)!),
    });

    if (med && latest.day === today && latest.itemCount < ITEM_DROP_RATIO * med) {
      alerts.push({ kind: "item-drop", source, geoKey, message: `${source} (${geoKey}) returned ${latest.itemCount} items today against a 7-day median of ${med}.`, suggestion: "Check whether the page or feed format changed; the parser may need a fix." });
    }
    // Health below 0.3 on each of the last 3 days.
    const recent = days.slice(-LOW_HEALTH_DAYS);
    if (recent.length === LOW_HEALTH_DAYS && recent.every((r) => r.attempts > 0 && (r.ok / r.attempts) * freshnessFactor(r.newestItemAgeH ?? undefined) < LOW_HEALTH)) {
      alerts.push({ kind: "low-health", source, geoKey, message: `${source} (${geoKey}) has had health below ${LOW_HEALTH} for ${LOW_HEALTH_DAYS} days.`, suggestion: `Consider disabling it: TREND_SOURCES_ENABLED=-${source}. This is a suggestion; nothing is disabled automatically.` });
    }
  }
  geoRows.sort((a, b) => a.source.localeCompare(b.source) || a.geoKey.localeCompare(b.geoKey));

  // --- agreement, corroboration, lead-lag, drift --------------------------------------------
  const sets: Record<string, Set<string>> = {};
  for (const c of input.clusters) for (const s of c.sources) (sets[s] ??= new Set()).add(c.clusterKey);
  const sourcesAll = [...new Set([...Object.keys(input.priors), ...geoRows.map((g) => g.source)])].sort();
  const matrixObj = agreementMatrix(Object.fromEntries(sourcesAll.map((s) => [s, sets[s] ?? new Set<string>()])));
  const agreement = { sources: sourcesAll, matrix: sourcesAll.map((a) => sourcesAll.map((b) => round(matrixObj[a][b]))) };

  const firstSeen: Record<string, Record<string, number>> = {};
  for (const o of input.observations) {
    const key = clusterKeyOf(o.title);
    const m = (firstSeen[o.source] ??= {});
    m[key] = Math.min(m[key] ?? Infinity, Date.parse(o.observedAt));
  }

  const volumes = (source: string, from: number, to: number) =>
    input.observations.filter((o) => o.source === source && o.rawVolume !== undefined && o.rawVolume > 0 && Date.parse(o.observedAt) >= from && Date.parse(o.observedAt) < to).map((o) => Math.log10(o.rawVolume! + 1));

  const feedbackInputs: FeedbackInput[] = input.feedback.map((f) => ({ event: f.event as RewardEvent, contributingSources: f.contributingSources }));
  const history = new Map<string, ReliabilityRow[]>();
  for (const r of input.reliability.filter((x) => x.scope === "global")) history.set(r.source, [...(history.get(r.source) ?? []), r]);

  const sources: SourceSummary[] = sourcesAll.map((source) => {
    const rows = (history.get(source) ?? []).sort((a, b) => a.computedAt.localeCompare(b.computedAt));
    const latest = rows[rows.length - 1];
    const ll = leadLag(firstSeen, source);
    const drift = psi(volumes(source, now - 14 * DAY, now - 7 * DAY), volumes(source, now - 7 * DAY, now + 1));
    const days = input.health.filter((h) => h.source === source);
    const perDay = new Map<string, { ok: number; attempts: number; age?: number }>();
    for (const h of days) {
      const d = perDay.get(h.day) ?? { ok: 0, attempts: 0 };
      d.ok += h.ok;
      d.attempts += h.attempts;
      if (h.newestItemAgeH !== null) d.age = Math.min(d.age ?? Infinity, h.newestItemAgeH);
      perDay.set(h.day, d);
    }
    const ordered = [...perDay.entries()].sort(([a], [b]) => a.localeCompare(b));
    const ew = okRateEwma(ordered.map(([, d]) => d));
    const health = ew === undefined ? undefined : round(Math.min(1, ew) * freshnessFactor(ordered[ordered.length - 1]?.[1].age));
    const alertDrift = drift !== undefined && drift > DRIFT_PSI_THRESHOLD;
    if (alertDrift) alerts.push({ kind: "drift", source, message: `${source} volumes shifted week on week (PSI ${round(drift)}, threshold ${DRIFT_PSI_THRESHOLD}).`, suggestion: "Its baselines will adapt; check the source for a format or audience change." });
    return {
      source,
      healthScore: health,
      corroborationRate: corroborationRate(source, sets) === undefined ? undefined : round(corroborationRate(source, sets)!),
      leadLagHours: ll.medianHours === undefined ? undefined : round(ll.medianHours, 1),
      leadLagN: ll.n,
      uniqueContribution: round(uniqueContribution(source, feedbackInputs)),
      funnel: weightedFunnel(source, input.feedback),
      prior: input.priors[source],
      weight: latest?.weight,
      weightHistory: rows.map((r) => ({ version: r.weightsVersion, weight: round(r.weight, 3), computedAt: r.computedAt })),
      psi: drift === undefined ? undefined : round(drift),
      drifting: alertDrift,
    };
  });

  return { generatedAt: new Date(now).toISOString(), geoRows, sources, agreement, alerts };
}

/* ---------------------------------- loading ---------------------------------- */

export async function loadSourceReport(now = Date.now()): Promise<SourceReport> {
  const [{ getTrendStore }, { getLearningStore }, { priorWeights }, { utcDay }] = await Promise.all([import("./store"), import("./learning-store"), import("./registry"), import("./health")]);
  const store = await getTrendStore();
  const learning = await getLearningStore();
  const [health, observations, clusters, feedback, reliability] = await Promise.all([
    store.listHealth(utcDay(now - 30 * DAY)),
    learning.listObservations({ sinceMs: now - 14 * DAY }),
    learning.listAllClusters(now - 7 * DAY),
    learning.listFeedback({ sinceMs: now - 90 * DAY }),
    learning.listReliabilityHistory(now - 60 * DAY),
  ]);
  return buildSourceReport({ now, health, observations, clusters, feedback, reliability, priors: priorWeights() as Record<string, number> });
}
