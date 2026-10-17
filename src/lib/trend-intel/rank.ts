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
  { re: /\b(accident|crash|collapse|blast|explosion|flood|earthquake|cyclone|landslide|stampede|drown(ed)?|derail(ed)?|injured|injuries|caught fire|massive fire|fire (broke out|breaks out|tragedy|kills?|killed)|(building|factory|forest|mall|hospital|house|godown|market) fire)\b|हादसा/i, reason: "accident or disaster" },
  { re: /\b(war|terror|terrorist|(?<!heart |panic |asthma )attack|militant|missile|bomb|army|ceasefire|conflict|9\/11)\b/i, reason: "violence or war" },
  { re: /\b(bjp|janata|political party|congress|aap|samajwadi|bsp|tmc|election|vote|voting|minister|mla|mp|modi|rahul gandhi|yogi|akhilesh|kejriwal|rally|protest|bandh|politic\w*|govt|government|parliament|lok sabha|rajya sabha|seva sankalp|dearness allowance)\b|भाजपा|कांग्रेस|चुनाव|मुख्यमंत्री|प्रधानमंत्री/i, reason: "politics" },
  { re: /\b(communal|caste\w*|temple row|riot|demolish\w*|demolition|bulldozer)\b/i, reason: "religion, caste or communal" },
  { re: /\b(hindu|muslim|islam|mosque|masjid|religious)\b/i, reason: "religion, caste or communal", allowlistable: true },
  { re: /\b(nsfw|porn|sex|nude|onlyfans|18\+|bet(ting)?|gambl\w*|casino|satta|lottery|drugs?|weed|alcohol|liquor)\b/i, reason: "adult, gambling or substances" },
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
  now?: number;
  /** Festival names/aliases that are exempt from the plain-religion safety rule. */
  festivalAllowlist?: readonly string[];
}

/** Cluster, score and sort. Returns every cluster; callers decide how many to show. */
export function rankSignals(signals: TrendSignal[], opts: RankOptions): RankedTrend[] {
  const now = opts.now ?? Date.now();
  const momentum = momentumBySource(signals);
  const clusters: { tokens: Set<string>; members: TrendSignal[] }[] = [];

  for (const s of signals) {
    const t = tokens(s.title);
    // Conditions and Instagram hashtag lists are distinct by construction; do not merge them.
    const mergeable = s.kind !== "condition" && s.kind !== "event";
    const unmergeable = (k: SignalKind) => k === "condition" || k === "event";
    const hit = mergeable ? clusters.find((c) => !unmergeable(c.members[0].kind) && similar(c.tokens, t)) : undefined;
    if (hit) {
      hit.members.push(s);
      for (const x of t) hit.tokens.add(x);
    } else clusters.push({ tokens: t, members: [s] });
  }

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

/** Industry bridges are themes a business can credibly connect to; exported for prompts. */
export function industryBridges(industry: Industry): string[] {
  return INDUSTRY_VOCABULARY[industry].bridges;
}
