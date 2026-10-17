/**
 * Ranking: turns raw signals from many sources into one list of trends, scored for "is this
 * getting attention near this business right now?". Pure functions, no I/O.
 *
 *   momentum   per-source percentile of volume (views, searches, posts) blended with list rank
 *   × weight   how strong a virality signal the source is
 *   × locality city 1.0 · region 0.9 · country 0.75 · global 0.55
 *   × recency  items older than a week fade
 *   + corroboration  the same trend on several platforms is worth more
 *
 * Safety is decided here too: tragedies, crime, politics, communal and adult topics are marked
 * unsafe and never offered for content, however popular they are.
 */
import { normaliseTitle } from "./text";
import type { LocalityLevel, RankedTrend, SignalKind, TrendSignal, TrendSourceId } from "./types";
import { INDUSTRY_VOCABULARY } from "./vocabulary";
import type { Industry } from "@/lib/types";

export const SOURCE_WEIGHT: Record<TrendSourceId, number> = {
  "google-trends": 1,
  x: 0.9,
  "youtube-shorts": 0.9,
  "local-conditions": 0.9,
  calendar: 0.85,
  instagram: 0.8,
  memes: 0.8,
  reddit: 0.75,
  "google-suggest": 0.7,
  "google-news": 0.7,
  linkedin: 0.6,
};

export const LOCALITY_WEIGHT: Record<LocalityLevel, number> = { city: 1, region: 0.9, country: 0.75, global: 0.55 };
const LOCALITY_ORDER: LocalityLevel[] = ["city", "region", "country", "global"];

/* ---------------------------------- safety ---------------------------------- */

const UNSAFE: { re: RegExp; reason: string; /** Plain religion words may pass when the text names a known festival. */ allowlistable?: boolean }[] = [
  { re: /\b(death|dead|dies|died|killed|kills|murder|suicide|funeral|body found|mourns?|condolence|rip|passed away|shraddhanjali)\b|मौत|निधन|हत्या/i, reason: "death or tragedy" },
  { re: /\b(rape|assault|molest|abuse|harass|kidnap|acid attack|crime|arrest(ed)?|fir|police case|loot|robbery|scam|fraud|wrong[- ]surgery|negligence|probe|inquiry)\b|बलात्कार|गिरफ्तार/i, reason: "crime or legal case" },
  { re: /\b(accident|crash|collapse|blast|explosion|flood|earthquake|cyclone|landslide|stampede|drown(ed)?|derail(ed)?|injured|injuries|food poisoning|poisoned|hospitali[sz]ed|caught fire|massive fire|fire (broke out|breaks out|tragedy|kills?|killed)|(building|factory|forest|mall|hospital|house|godown|market) fire)\b|हादसा/i, reason: "accident or disaster" },
  { re: /\b(war|terror|terrorist|(?<!heart |panic |asthma )attack|militant|missile|bomb|army|ceasefire|conflict|9\/11)\b/i, reason: "violence or war" },
  { re: /\b(bjp|janata|political party|congress|aap|samajwadi|bsp|tmc|election|vote|voting|minister|mla|mp|modi|rahul gandhi|yogi|akhilesh|kejriwal|rally|protest|bandh|politic\w*|govt|government|parliament|lok sabha|rajya sabha|seva sankalp|dearness allowance)\b|भाजपा|कांग्रेस|चुनाव|मुख्यमंत्री|प्रधानमंत्री/i, reason: "politics" },
  { re: /\b(communal|caste\w*|temple row|riot|demolish\w*|demolition|bulldozer)\b/i, reason: "religion, caste or communal" },
  { re: /\b(hindu|muslim|islam|mosque|masjid|religious)\b/i, reason: "religion, caste or communal", allowlistable: true },
  { re: /\b(nsfw|porn|sex|nude|onlyfans|18\+|adult content|xxx|escort|erotic|bet(ting)?|gambl\w*|casino|satta|lottery|drugs?|steroids?|cocaine|heroin|opioids?|ganja|marijuana|weed|alcohol|liquor)\b/i, reason: "adult, gambling or substances" },
  { re: /\b(miracle (cure|treatment|remedy)|cures? (cancer|diabetes|aids|hiv|covid)|cure for (cancer|diabetes|aids|hiv)|vaccines? (cause|causes|hoax|kill)|anti-?vaxx?)\b/i, reason: "health misinformation" },
];

/**
 * `festivalAllowlist` (lowercase event names/aliases, see `events.ts`): a festival is not "religion"
 * for safety purposes. Only the plain religion words are exempt, and only when the text names a
 * listed festival; riots, communal conflict, demolition, caste, violence, crime and politics still
 * block, so "Diwali riot" stays unsafe.
 */
export function safetyCheck(text: string, festivalAllowlist: readonly string[] = []): RankedTrend["safety"] {
  const lower = text.toLowerCase();
  const festival = festivalAllowlist.length > 0 && festivalAllowlist.some((f) => lower.includes(f));
  for (const rule of UNSAFE) {
    if (rule.allowlistable && festival) continue;
    if (rule.re.test(text)) return { safe: false, reason: rule.reason };
  }
  return { safe: true };
}

/* ---------------------------------- relevance ---------------------------------- */

const KIND_BASE: Partial<Record<SignalKind, number>> = { condition: 55, meme: 30, video: 10 };

/** Deterministic 0–100 relevance of a trend to the business vocabulary. */
export function keywordRelevance(text: string, keywords: string[], kind: SignalKind, industry: Industry): number {
  const hay = ` ${normaliseTitle(text)} `;
  const hits = keywords.filter((k) => k.length > 2 && hay.includes(` ${normaliseTitle(k)}`)).length;
  // Conditions matter most to health, food and beauty businesses.
  const conditionBoost = kind === "condition" && /healthcare|beauty|restaurant|fitness/.test(industry) ? 20 : 0;
  return Math.min(100, (KIND_BASE[kind] ?? 0) + conditionBoost + hits * 30);
}

/* ---------------------------------- momentum ---------------------------------- */

function volumeOf(s: TrendSignal): number | undefined {
  const m = s.metrics;
  return m.views ?? m.searches ?? m.posts;
}

/** Per-source momentum in 0–100 from volume percentile and list position. */
export function momentumBySource(signals: TrendSignal[]): Map<string, number> {
  const out = new Map<string, number>();
  const bySource = new Map<TrendSourceId, TrendSignal[]>();
  for (const s of signals) bySource.set(s.source, [...(bySource.get(s.source) ?? []), s]);

  for (const list of bySource.values()) {
    const vols = list.map(volumeOf).filter((v): v is number => v !== undefined && v > 0).map((v) => Math.log10(v + 1)).sort((a, b) => a - b);
    const n = list.length;
    for (const s of list) {
      if (s.metrics.intensity !== undefined) {
        out.set(s.id, s.metrics.intensity);
        continue;
      }
      const rank = s.metrics.rank ?? n;
      const rankScore = n > 1 ? 100 * (1 - (Math.min(rank, n) - 1) / n) : 70;
      const vol = volumeOf(s);
      let score = rankScore;
      if (vol !== undefined && vol > 0 && vols.length > 1) {
        const lv = Math.log10(vol + 1);
        // Mid-rank for ties, so equal volumes do not all score as the minimum.
        const below = vols.filter((v) => v < lv).length;
        const equal = vols.filter((v) => v === lv).length;
        const pct = (below + (equal - 1) / 2) / (vols.length - 1);
        score = 0.65 * (100 * pct) + 0.35 * rankScore;
      }
      if (s.metrics.persistenceHours) score = Math.min(100, score + Math.min(20, s.metrics.persistenceHours * 1.5));
      out.set(s.id, Math.round(score));
    }
  }
  return out;
}

function recencyFactor(s: TrendSignal, now: number): number {
  if (!s.publishedAt) return 1;
  const ageDays = (now - Date.parse(s.publishedAt)) / 86_400_000;
  if (!(ageDays > 7)) return 1;
  return Math.max(0.5, 1 - (ageDays - 7) / 30);
}

/* ---------------------------------- clustering ---------------------------------- */

const STOP = new Set(["the", "a", "an", "of", "in", "on", "for", "to", "and", "is", "are", "with", "at", "by", "from", "this", "that", "your", "you", "my", "how", "what", "why", "new", "today", "news", "latest", "video", "shorts", "short", "viral", "trending", "reels", "reel"]);

export function tokens(title: string): Set<string> {
  return new Set(normaliseTitle(title).split(" ").filter((t) => t.length > 1 && !STOP.has(t)));
}

function similar(a: Set<string>, b: Set<string>): boolean {
  if (!a.size || !b.size) return false;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  // Short titles ("#Diwali" vs "Diwali 2026 date") match on containment; long ones on Jaccard.
  // A single tag inside a long video title is not the same trend.
  const small = a.size <= b.size ? a : b;
  const big = a.size <= b.size ? b : a;
  return inter / union >= 0.5 || (small.size <= 2 && big.size <= 4 && inter === small.size && [...small].some((t) => t.length >= 4));
}

export interface RankOptions {
  keywords: string[];
  industry: Industry;
  /** The clock. Required: `rank.ts` is pure and never reads the time itself. */
  now: number;
  /** Festival names/aliases that are exempt from the plain-religion safety rule. */
  festivalAllowlist?: readonly string[];
}

const unmergeable = (k: SignalKind) => k === "condition" || k === "event";

/**
 * v1 clustering: titles are merged on token overlap (Jaccard, or containment for short titles).
 * Conditions (weather/air) and calendar events are distinct by construction and never merged.
 */
export function clusterByOverlap(signals: TrendSignal[]): TrendSignal[][] {
  const clusters: { tokens: Set<string>; members: TrendSignal[] }[] = [];
  for (const s of signals) {
    const t = tokens(s.title);
    const hit = unmergeable(s.kind) ? undefined : clusters.find((c) => !unmergeable(c.members[0].kind) && similar(c.tokens, t));
    if (hit) {
      hit.members.push(s);
      for (const x of t) hit.tokens.add(x);
    } else clusters.push({ tokens: t, members: [s] });
  }
  return clusters.map((c) => c.members);
}

/** Cluster, score and sort. Returns every cluster; callers decide how many to show. */
export function rankSignals(signals: TrendSignal[], opts: RankOptions): RankedTrend[] {
  const now = opts.now;
  const momentum = momentumBySource(signals);
  const clusters = clusterByOverlap(signals).map((members) => ({ members }));

  return clusters
    .map((c): RankedTrend => {
      const scored = c.members.map((s) => ({
        s,
        value: (momentum.get(s.id) ?? 50) * SOURCE_WEIGHT[s.source] * LOCALITY_WEIGHT[s.locality.level] * recencyFactor(s, now),
      }));
      scored.sort((a, b) => b.value - a.value);
      const lead = scored[0].s;
      const sources = [...new Set(c.members.map((m) => m.source))];
      const corroboration = Math.min(25, (sources.length - 1) * 10);
      const locality = [...c.members].sort((a, b) => LOCALITY_ORDER.indexOf(a.locality.level) - LOCALITY_ORDER.indexOf(b.locality.level))[0].locality;
      const hashtags = [...new Set(c.members.flatMap((m) => m.hashtags))].slice(0, 12);
      const text = [lead.title, ...c.members.map((m) => m.summary ?? ""), hashtags.join(" ")].join(" ");
      const withImage = c.members.find((m) => m.imageUrl);
      return {
        id: lead.id,
        title: lead.title,
        kind: lead.kind,
        score: Math.round(Math.min(100, scored[0].value + corroboration)),
        momentum: momentum.get(lead.id) ?? 50,
        locality,
        sources,
        hashtags,
        summary: lead.summary,
        url: lead.url,
        imageUrl: withImage?.imageUrl,
        imageCredit: withImage?.imageCredit,
        format: c.members.find((m) => m.format)?.format,
        safety: safetyCheck(text, opts.festivalAllowlist),
        sensitivity: c.members.some((m) => m.sensitivity === "solemn") ? "solemn" : c.members.find((m) => m.sensitivity)?.sensitivity,
        affinity: c.members.reduce<number | undefined>((best, m) => (m.affinity !== undefined && (best === undefined || m.affinity > best) ? m.affinity : best), undefined),
        relevance: keywordRelevance(text, opts.keywords, lead.kind, opts.industry),
        signals: c.members,
      };
    })
    .sort((a, b) => b.score - a.score);
}

/**
 * Candidates for business matching: safe trends, balanced across sources so one noisy platform
 * cannot crowd out the rest, ordered by a blend of popularity and relevance.
 */
export function selectCandidates(trends: RankedTrend[], max = 30, perSource = 6): RankedTrend[] {
  const blend = (t: RankedTrend) => 0.55 * t.score + 0.45 * t.relevance;
  const safe = trends.filter((t) => t.safety.safe).sort((a, b) => blend(b) - blend(a));
  const counts = new Map<TrendSourceId, number>();
  const picked: RankedTrend[] = [];
  for (const t of safe) {
    const src = t.sources[0];
    if ((counts.get(src) ?? 0) >= perSource) continue;
    counts.set(src, (counts.get(src) ?? 0) + 1);
    picked.push(t);
    if (picked.length >= max) break;
  }
  return picked;
}

/* ================================================================================================
 * Rank v2 — pure. Baseline-normalised popularity, weighted reciprocal-rank fusion across sources,
 * optional embedding clustering, and exploration slots. Weights and baselines come in as
 * arguments; nothing here reads the clock, the network or the database.
 * ============================================================================================== */

/** Floor for the MAD (log10 units) so a flat history does not make every new value look extreme. */
export const MAD_FLOOR = 0.05;
export const RRF_DEFAULT_K = 60;
/** Observations needed before a (source, geography) baseline is trusted. */
export const BASELINE_MIN_N = 200;

/** Median and median absolute deviation of log10(volume + 1) over a window of observations. */
export interface Baseline {
  median: number;
  mad: number;
  n: number;
}

/** Standard normal CDF (Abramowitz and Stegun 7.1.26, error below 1.5e-7). */
export function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return 0.5 * (1 + (z >= 0 ? erf : -erf));
}

/** Robust z-score of a log-volume against a baseline: (x − median) / (1.4826 · MAD). */
export function robustZ(rawLog: number, median: number, mad: number): number {
  return (rawLog - median) / (1.4826 * Math.max(mad, MAD_FLOOR));
}

/** 0–100 popularity of a raw volume against a baseline: 100 · Φ(z). Monotonic in `raw`. */
export function popularityFromBaseline(raw: number, baseline: Pick<Baseline, "median" | "mad">): number {
  return 100 * normalCdf(robustZ(Math.log10(Math.max(raw, 0) + 1), baseline.median, baseline.mad));
}

function medianOf(sorted: number[]): number {
  if (!sorted.length) return 0;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Baseline from raw volumes (zeros and missing values are ignored). */
export function computeBaseline(volumes: number[]): Baseline {
  const logs = volumes.filter((v) => Number.isFinite(v) && v > 0).map((v) => Math.log10(v + 1)).sort((a, b) => a - b);
  const median = medianOf(logs);
  const mad = medianOf(logs.map((x) => Math.abs(x - median)).sort((a, b) => a - b));
  return { median, mad, n: logs.length };
}

export type BaselineScope = "city" | "state" | "country";

/** First baseline with enough observations, most local first; null means "use the within-scan percentile". */
export function chooseBaseline(candidates: Partial<Record<BaselineScope, Baseline | null>>, minN = BASELINE_MIN_N): { scope: BaselineScope; baseline: Baseline } | null {
  for (const scope of ["city", "state", "country"] as const) {
    const b = candidates[scope];
    if (b && b.n >= minN) return { scope, baseline: b };
  }
  return null;
}

/** Mid-rank percentile (0–100) of a volume among the volumes of the same source in this scan. */
export function withinScanPercentile(raw: number, scanVolumes: number[]): number {
  const logs = scanVolumes.filter((v) => v > 0).map((v) => Math.log10(v + 1));
  if (logs.length < 2) return 50;
  const x = Math.log10(raw + 1);
  const below = logs.filter((v) => v < x).length;
  const equal = logs.filter((v) => v === x).length;
  return (100 * (below + (equal - 1) / 2)) / (logs.length - 1);
}

/** Popularity 0–100 per signal: against its baseline when it has one, else within this scan, else its momentum. */
export function popularityBySignal(signals: TrendSignal[], baselines: Partial<Record<TrendSourceId, Baseline | null>> = {}, momentum: Map<string, number> = momentumBySource(signals)): Map<string, number> {
  const volumesBySource = new Map<TrendSourceId, number[]>();
  for (const s of signals) {
    const v = volumeOf(s);
    if (v !== undefined && v > 0) volumesBySource.set(s.source, [...(volumesBySource.get(s.source) ?? []), v]);
  }
  const out = new Map<string, number>();
  for (const s of signals) {
    const v = volumeOf(s);
    const base = baselines[s.source];
    if (v !== undefined && v > 0) {
      out.set(s.id, base && base.n >= BASELINE_MIN_N ? popularityFromBaseline(v, base) : (volumesBySource.get(s.source)?.length ?? 0) > 1 ? withinScanPercentile(v, volumesBySource.get(s.source)!) : (momentum.get(s.id) ?? 50));
    } else out.set(s.id, momentum.get(s.id) ?? 50);
  }
  return out;
}

/* ---------------------------------- embedding clustering ---------------------------------- */

export type ClusterMode = "overlap" | "embedding";

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const YEAR = /\b(19|20)\d{2}\b/g;
const NAMED = /(?<=\s)[\p{Lu}][\p{L}]{2,}/gu;

/**
 * Two titles about different named things or different years must not merge, however close their
 * embeddings are ("India vs Australia" / "England vs New Zealand", "Diwali 2025" / "Diwali 2026").
 */
export function defaultEntityGuard(a: TrendSignal, b: TrendSignal): boolean {
  const years = (t: string) => new Set(t.match(YEAR) ?? []);
  const ya = years(a.title);
  const yb = years(b.title);
  if (ya.size && yb.size && ![...ya].some((y) => yb.has(y))) return false;
  const names = (t: string) => new Set((t.match(NAMED) ?? []).map((x) => x.toLowerCase()));
  const na = names(a.title);
  const nb = names(b.title);
  if (na.size && nb.size && ![...na].some((n) => nb.has(n))) return false;
  return true;
}

/**
 * Embedding clustering: greedy, each signal joins the first cluster whose centroid is within
 * `threshold` cosine similarity and whose members all pass `entityGuard`. `embeddings[i]` belongs
 * to `signals[i]`. Conditions and events never merge.
 */
export function clusterByEmbedding(signals: TrendSignal[], embeddings: number[][], threshold = 0.82, entityGuard: (a: TrendSignal, b: TrendSignal) => boolean = defaultEntityGuard): TrendSignal[][] {
  const clusters: { sum: number[]; members: TrendSignal[] }[] = [];
  signals.forEach((s, i) => {
    const e = embeddings[i];
    const hit = unmergeable(s.kind) || !e ? undefined : clusters.find((c) => !unmergeable(c.members[0].kind) && cosine(e, c.sum) >= threshold && c.members.every((m) => entityGuard(s, m)));
    if (hit) {
      hit.members.push(s);
      hit.sum = hit.sum.map((v, j) => v + (e?.[j] ?? 0));
    } else clusters.push({ sum: e ? [...e] : [], members: [s] });
  });
  return clusters.map((c) => c.members);
}

export interface ClusterOptions {
  mode?: ClusterMode;
  embeddings?: number[][];
  threshold?: number;
  entityGuard?: (a: TrendSignal, b: TrendSignal) => boolean;
}

/** Chooses the clustering by flag; falls back to overlap when embeddings are missing or misaligned. */
export function clusterSignals(signals: TrendSignal[], opts: ClusterOptions = {}): TrendSignal[][] {
  if (opts.mode === "embedding" && opts.embeddings && opts.embeddings.length === signals.length) return clusterByEmbedding(signals, opts.embeddings, opts.threshold, opts.entityGuard);
  return clusterByOverlap(signals);
}

/* ---------------------------------- fusion and scoring ---------------------------------- */

/**
 * Weighted reciprocal rank fusion: score(c) = Σ_s w_s / (k + rank_s(c)), ranks 1-based, best first.
 * A source with no list (it failed or returned nothing) simply contributes nothing.
 */
export function weightedRRF(rankedListsBySource: Record<string, string[]>, weights: Record<string, number>, k = RRF_DEFAULT_K): Map<string, number> {
  const out = new Map<string, number>();
  for (const [source, list] of Object.entries(rankedListsBySource)) {
    const w = Math.max(0, weights[source] ?? 1);
    if (!list.length || w === 0) continue;
    list.forEach((id, i) => out.set(id, (out.get(id) ?? 0) + w / (k + i + 1)));
  }
  return out;
}

export function recencyFactorFromAge(ageDays: number | undefined): number {
  if (ageDays === undefined || !(ageDays > 7)) return 1;
  return Math.max(0.5, 1 - (ageDays - 7) / 30);
}

/** finalScore = fused / fusedMax · locality · recency · (0.7 + 0.3 · popularity / 100), as 0–100. */
export function finalScore(args: { fused: number; fusedMax: number; locality: LocalityLevel; ageDays?: number; popularity: number }): number {
  const rel = args.fusedMax > 0 ? args.fused / args.fusedMax : 0;
  return Math.round(Math.min(100, 100 * rel * LOCALITY_WEIGHT[args.locality] * recencyFactorFromAge(args.ageDays) * (0.7 + (0.3 * args.popularity) / 100)));
}

export interface RankV2Options extends RankOptions {
  /** Source weights (prior or adaptive). Missing sources count as 1. */
  weights: Partial<Record<TrendSourceId, number>>;
  /** Baselines per source, already chosen for the business's geography. */
  baselines?: Partial<Record<TrendSourceId, Baseline | null>>;
  cluster?: ClusterOptions;
  rrfK?: number;
}

/** Cluster, fuse and score with v2. Same output shape as `rankSignals`, plus `fused` and `popularity`. */
export function rankSignalsV2(signals: TrendSignal[], opts: RankV2Options): RankedTrend[] {
  const momentum = momentumBySource(signals);
  const popularity = popularityBySignal(signals, opts.baselines, momentum);
  const clusters = clusterSignals(signals, opts.cluster);
  const weight = (s: TrendSourceId) => opts.weights[s] ?? 1;

  // Per source: clusters ordered by that source's best momentum for them.
  const bySource = new Map<TrendSourceId, { id: string; m: number }[]>();
  clusters.forEach((members, ci) => {
    const best = new Map<TrendSourceId, number>();
    for (const s of members) best.set(s.source, Math.max(best.get(s.source) ?? -1, momentum.get(s.id) ?? 50));
    for (const [source, m] of best) bySource.set(source, [...(bySource.get(source) ?? []), { id: String(ci), m }]);
  });
  const lists: Record<string, string[]> = {};
  for (const [source, items] of bySource) lists[source] = items.sort((a, b) => b.m - a.m || Number(a.id) - Number(b.id)).map((x) => x.id);
  const fused = weightedRRF(lists, opts.weights as Record<string, number>, opts.rrfK ?? RRF_DEFAULT_K);
  const fusedMax = Math.max(0, ...fused.values());

  return clusters
    .map((members, ci): RankedTrend => {
      const lead = [...members].sort((a, b) => (momentum.get(b.id) ?? 50) * weight(b.source) - (momentum.get(a.id) ?? 50) * weight(a.source))[0];
      const locality = [...members].sort((a, b) => LOCALITY_ORDER.indexOf(a.locality.level) - LOCALITY_ORDER.indexOf(b.locality.level))[0].locality;
      const ages = members.filter((m) => m.publishedAt).map((m) => (opts.now - Date.parse(m.publishedAt!)) / 86_400_000);
      const pop = Math.max(...members.map((m) => popularity.get(m.id) ?? 50));
      const f = fused.get(String(ci)) ?? 0;
      const base = assemble(members, lead, opts, momentum.get(lead.id) ?? 50);
      return { ...base, locality, score: finalScore({ fused: f, fusedMax, locality: locality.level, ageDays: ages.length ? Math.min(...ages) : undefined, popularity: pop }), fused: f, popularity: Math.round(pop) };
    })
    .sort((a, b) => b.score - a.score);
}

/* ---------------------------------- candidate selection v2 ---------------------------------- */

/** mulberry32: a small seeded PRNG, so exploration is reproducible for a given seed. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface CandidateOptionsV2 {
  max?: number;
  perSource?: number;
  /** Slots reserved for the best items of the least-explored sources. */
  explorationSlots?: number;
  seed: number;
}

export const candidateBlendV2 = (t: RankedTrend) => 0.45 * t.relevance + 0.35 * t.score + 0.2 * (t.affinity !== undefined ? t.affinity * 100 : 50);

/**
 * v2 candidates: safe trends only; score = 0.45·relevance + 0.35·score + 0.20·industry affinity;
 * at most `perSource` per lead source and `max` in total; up to `explorationSlots` of the slots go
 * to the best remaining item of the sources picked least so far (ties broken by the seed).
 */
export function selectCandidatesV2(trends: RankedTrend[], opts: CandidateOptionsV2): RankedTrend[] {
  const max = opts.max ?? 30;
  const perSource = opts.perSource ?? 6;
  const slots = Math.min(opts.explorationSlots ?? 4, max);
  const safe = trends.filter((t) => t.safety.safe).sort((a, b) => candidateBlendV2(b) - candidateBlendV2(a) || a.id.localeCompare(b.id));
  const counts = new Map<TrendSourceId, number>();
  const picked: RankedTrend[] = [];
  const take = (t: RankedTrend) => {
    counts.set(t.sources[0], (counts.get(t.sources[0]) ?? 0) + 1);
    picked.push(t);
  };
  for (const t of safe) {
    if (picked.length >= max - slots) break;
    if ((counts.get(t.sources[0]) ?? 0) >= perSource) continue;
    take(t);
  }

  const rng = seededRandom(opts.seed);
  const tieBreak = new Map<TrendSourceId, number>();
  for (const src of [...new Set(safe.map((t) => t.sources[0]))].sort()) tieBreak.set(src, rng());
  // Exploration: round-robin over the least-picked sources, best remaining item of each.
  const explorationEnd = Math.min(max, picked.length + slots);
  let added = true;
  while (picked.length < explorationEnd && added) {
    added = false;
    const remaining = safe.filter((t) => !picked.includes(t) && (counts.get(t.sources[0]) ?? 0) < perSource);
    const sources = [...new Set(remaining.map((t) => t.sources[0]))].sort((a, b) => (counts.get(a) ?? 0) - (counts.get(b) ?? 0) || (tieBreak.get(a) ?? 0) - (tieBreak.get(b) ?? 0));
    for (const src of sources) {
      if (picked.length >= explorationEnd) break;
      const best = remaining.find((t) => t.sources[0] === src && !picked.includes(t));
      if (best) {
        take(best);
        added = true;
      }
    }
  }
  // Top up by score if exploration found nothing more to add.
  for (const t of safe) {
    if (picked.length >= max) break;
    if (picked.includes(t) || (counts.get(t.sources[0]) ?? 0) >= perSource) continue;
    take(t);
  }
  return picked;
}

/** Share of the top-k of two rankings (by id) that appear in both. 1 = same set, 0 = disjoint. */
export function topKOverlap(a: string[], b: string[], k = 10): number {
  const sa = new Set(a.slice(0, k));
  const sb = new Set(b.slice(0, k));
  if (!sa.size && !sb.size) return 1;
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / new Set([...sa, ...sb]).size;
}

export type RankVersion = "v1" | "v2";
export interface RankConfig {
  /** Which ranking the user sees. */
  serve: RankVersion;
  /** Also compute the other version and store it beside the served one. */
  shadow: boolean;
}

const truthy = (v: string | undefined) => v !== undefined && /^(1|true|yes|on)$/i.test(v.trim());

/** `TREND_RANK_V2` picks v2 to serve; `TREND_SHADOW_MODE` computes and stores the other one too. */
export function rankConfigFromEnv(env: Record<string, string | undefined>): RankConfig {
  return { serve: truthy(env.TREND_RANK_V2) ? "v2" : "v1", shadow: truthy(env.TREND_SHADOW_MODE) };
}

/* ---------------------------------- shared assembly ---------------------------------- */

function assemble(members: TrendSignal[], lead: TrendSignal, opts: Pick<RankOptions, "keywords" | "industry" | "festivalAllowlist">, momentumValue: number): RankedTrend {
  const sources = [...new Set(members.map((m) => m.source))];
  const locality = [...members].sort((a, b) => LOCALITY_ORDER.indexOf(a.locality.level) - LOCALITY_ORDER.indexOf(b.locality.level))[0].locality;
  const hashtags = [...new Set(members.flatMap((m) => m.hashtags))].slice(0, 12);
  const text = [lead.title, ...members.map((m) => m.summary ?? ""), hashtags.join(" ")].join(" ");
  const withImage = members.find((m) => m.imageUrl);
  return {
    id: lead.id,
    title: lead.title,
    kind: lead.kind,
    score: 0,
    momentum: momentumValue,
    locality,
    sources,
    hashtags,
    summary: lead.summary,
    url: lead.url,
    imageUrl: withImage?.imageUrl,
    imageCredit: withImage?.imageCredit,
    format: members.find((m) => m.format)?.format,
    safety: safetyCheck(text, opts.festivalAllowlist),
    sensitivity: members.some((m) => m.sensitivity === "solemn") ? "solemn" : members.find((m) => m.sensitivity)?.sensitivity,
    affinity: members.reduce<number | undefined>((best, m) => (m.affinity !== undefined && (best === undefined || m.affinity > best) ? m.affinity : best), undefined),
    relevance: keywordRelevance(text, opts.keywords, lead.kind, opts.industry),
    signals: members,
  };
}

/** Industry bridges are themes a business can credibly connect to; exported for prompts. */
export function industryBridges(industry: Industry): string[] {
  return INDUSTRY_VOCABULARY[industry].bridges;
}
