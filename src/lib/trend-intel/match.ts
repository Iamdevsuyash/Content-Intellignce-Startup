/**
 * Business-fit matching: from the ranked, safe candidates, choose the trends this business can
 * credibly ride and say how — angle, hook, local connection, format and visual idea.
 *
 * The LLM (provider-agnostic `runAITask`) does the judgement; ids are short keys (T1…) so the
 * model cannot invent trends, and anything it returns is validated and mapped back in code.
 * Without a model the deterministic mock ranks by relevance × popularity with templated angles.
 */
import { z } from "zod";
import { runAITask, type AITaskResult } from "@/lib/ai/client";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { summarizeBusiness } from "@/lib/ai/context";
import type { Workspace } from "@/lib/types";
import { cityOf, industryPhrase } from "@/lib/pipeline/text";
import { playbookIdeas } from "./playbook";
import { industryBridges } from "./rank";
import { TREND_POST_FORMATS, type RankedTrend, type ResolvedLocation, type TrendMatch } from "./types";
import { businessKeywords, seedHashtagsFor } from "./vocabulary";

const MAX_MATCHES = 6;

const tag = z
  .string()
  .transform((t) => t.trim().replace(/^#+/, "").replace(/\s+/g, ""))
  .pipe(z.string().min(2).max(40));

export const matchResponseSchema = z.object({
  summary: z.string().trim().min(1).max(600),
  matches: z
    .array(
      z.object({
        key: z.string().trim(),
        fitScore: z.coerce.number().min(0).max(100),
        angle: z.string().trim().min(5).max(300),
        hook: z.string().trim().min(3).max(160),
        localConnection: z.string().trim().min(3).max(300),
        format: z.preprocess((v) => (typeof v === "string" ? v.toLowerCase().trim() : v), z.enum(TREND_POST_FORMATS).catch("image")),
        formatNotes: z.string().trim().max(300).optional(),
        visualIdea: z.string().trim().min(5).max(400),
        hashtags: z.array(tag).max(15).catch([]),
        risk: z.preprocess((v) => (typeof v === "string" ? v.toLowerCase().trim() : v), z.enum(["low", "medium", "high"]).catch("medium")),
      }),
    )
    .max(10),
});
export type MatchResponse = z.infer<typeof matchResponseSchema>;

export interface MatchResult {
  summary: string;
  matches: TrendMatch[];
}

function describeCandidate(t: RankedTrend, key: string): string {
  const parts = [
    `${key}: "${t.title}"`,
    `[${t.kind}; ${t.sources.join("+")}; ${t.locality.level}: ${t.locality.name}; popularity ${t.score}/100; keyword relevance ${t.relevance}/100${t.format ? `; format: ${t.format}` : ""}${t.sensitivity === "solemn" ? "; SOLEMN OCCASION: respectful greeting or remembrance only, no offers, no promotional tone" : ""}]`,
    t.summary ? `— ${t.summary.slice(0, 180)}` : "",
    t.hashtags.length ? `#${t.hashtags.slice(0, 6).join(" #")}` : "",
  ];
  return parts.filter(Boolean).join(" ");
}

export async function matchTrendsToBusiness(
  workspace: Workspace,
  location: ResolvedLocation,
  candidates: RankedTrend[],
  opts: { overrides?: AIRequestOverrides } = {},
): Promise<AITaskResult<MatchResult>> {
  const keyed = candidates.map((t, i) => ({ key: `T${i + 1}`, trend: t }));
  const byKey = new Map(keyed.map((k) => [k.key, k.trend]));
  const health = /healthcare/.test(workspace.industry);

  const result = await runAITask<MatchResponse>({
    task: "trends.match",
    schema: matchResponseSchema,
    overrides: opts.overrides,
    temperature: 0.5,
    maxTokens: 2500,
    messages: [
      {
        role: "system",
        content:
          "You are a social media strategist for local businesses in India. You decide which live trends a specific business can join without looking forced, and how to make the post feel local. You never exploit tragedies, politics, religion or crime, and you never invent facts.",
      },
      {
        role: "user",
        content: [
          `Pick up to ${MAX_MATCHES} trends below that ${workspace.name} can turn into a post this week, best first. Skip trends with no honest connection to the business — fewer, better matches beat a full list.`,
          `LOCAL AUDIENCE: ${location.city}${location.region ? `, ${location.region}` : ""}, ${location.countryName}. Prefer city and state trends; use national/global ones only with a local twist (local language words, landmarks, habits, weather).`,
          `Themes this industry can credibly connect to: ${industryBridges(workspace.industry).join("; ")}.`,
          "",
          "For each pick return:",
          "- key: the trend key (T1…). Only keys from the list.",
          "- fitScore 0–100: how naturally the business fits (not how popular the trend is).",
          "- angle: the business's specific take on the trend in one sentence.",
          "- hook: the first line / on-image headline idea, ≤ 70 characters, no hashtags.",
          `- localConnection: why people in ${location.city} will care.`,
          `- format: one of ${TREND_POST_FORMATS.join(", ")}. Use "meme" only for meme/template trends and only if the brand tone allows humour.`,
          "- formatNotes: the structure to reuse (e.g. meme panel layout, POV video beat, carousel outline).",
          "- visualIdea: an ORIGINAL photo-style image for the post: subject, setting, mood. Never copy the meme picture, never celebrities, logos or text in the image.",
          "- hashtags: 5–10 without #, mixing the trend's tags, local tags and niche tags.",
          "- risk: low/medium/high brand risk.",
          health
            ? "- Healthcare rules: no cure claims, no fear-mongering, no before/after promises, no medicine names or doses; educational and reassuring."
            : "- No prices, offers or claims that are not in the business profile.",
          "",
          'Return JSON only: {"summary":"one or two sentences on the best opportunity this week","matches":[{"key":"T1","fitScore":80,"angle":"","hook":"","localConnection":"","format":"image","formatNotes":"","visualIdea":"","hashtags":[],"risk":"low"}]}',
          "",
          `BUSINESS:\n${summarizeBusiness(workspace)}`,
          "",
          `LIVE TRENDS (scraped now):\n${keyed.map((k) => describeCandidate(k.trend, k.key)).join("\n")}`,
        ].join("\n"),
      },
    ],
    mock: () => mockMatch(workspace, location, keyed),
  });

  const matches = result.data.matches
    .filter((m) => byKey.has(m.key))
    .filter((m, i, arr) => arr.findIndex((x) => x.key === m.key) === i)
    .map((m) => toMatch(m, byKey.get(m.key)!))
    .sort((a, b) => b.fitScore - a.fitScore)
    .slice(0, MAX_MATCHES);

  // A model that returned nothing usable should not leave the business empty-handed.
  if (!matches.length && candidates.length) {
    const fallback = mockMatch(workspace, location, keyed);
    return {
      data: { summary: fallback.summary, matches: fallback.matches.map((m) => toMatch(m, byKey.get(m.key)!)) },
      meta: { ...result.meta, fallbackReason: result.meta.fallbackReason ?? "model returned no valid matches" },
    };
  }
  return { data: { summary: result.data.summary, matches }, meta: result.meta };
}

function toMatch(m: MatchResponse["matches"][number], t: RankedTrend): TrendMatch {
  const hashtags = [...new Set([...m.hashtags.map((h) => h.toLowerCase()), ...t.hashtags])].slice(0, 12);
  return {
    trendId: t.id,
    title: t.title,
    fitScore: Math.round(m.fitScore),
    angle: m.angle,
    hook: m.hook,
    localConnection: m.localConnection,
    format: m.format,
    formatNotes: m.formatNotes || t.format,
    visualIdea: m.visualIdea,
    hashtags,
    risk: m.risk,
    sources: t.sources,
    url: t.url,
    imageUrl: t.imageUrl,
    imageCredit: t.imageCredit,
  };
}

/* ---------------------------------- deterministic mock ---------------------------------- */

const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** Rules-based matching from the trend playbook: works with no model at all. */
export function mockMatch(workspace: Workspace, location: ResolvedLocation, keyed: { key: string; trend: RankedTrend }[]): MatchResponse {
  const city = cityOf(workspace.location) || location.city;
  const keyOf = new Map(keyed.map((k) => [k.trend.id, k.key]));
  const ideas = playbookIdeas(
    keyed.map((k) => k.trend),
    workspace,
    city,
    businessKeywords(workspace),
    MAX_MATCHES,
  );
  const localTags = [slug(city), `${slug(city)}${slug(industryPhrase(workspace.industry))}`, slug(workspace.name)];
  const matches = ideas.map(({ trend: t, idea }) => ({
    key: keyOf.get(t.id)!,
    fitScore: Math.round(Math.min(98, idea.fit * 0.8 + t.relevance * 0.1 + (t.locality.level === "city" ? 10 : 0))),
    angle: idea.angle,
    hook: idea.hook,
    localConnection: idea.localConnection,
    format: idea.format,
    formatNotes: idea.formatNotes,
    visualIdea: idea.visualIdea,
    hashtags: [...t.hashtags.slice(0, 4), ...seedHashtagsFor(workspace).slice(0, 3), ...localTags].filter((h) => h.length >= 2 && h.length <= 40),
    risk: (idea.opportunity === "meme" ? "medium" : "low") as "low" | "medium",
  }));
  return matchResponseSchema.parse({
    summary: matches.length
      ? `${matches.length} live trends fit ${workspace.name}; start with "${ideas[0].idea.hook}" (${ideas[0].idea.opportunity.replace("-", " ")}).`
      : `No live trend fits ${workspace.name} closely today; evergreen ${industryPhrase(workspace.industry)} content is the safer choice.`,
    matches,
  });
}

/* ================================================================================================
 * Matching v2 (served with rank v2): sub-scores the code turns into the fit score, diversity,
 * no repeats of what the workspace already dismissed or posted, solemn occasions, language.
 * ============================================================================================== */

const score15 = z.coerce.number().min(1).max(5).catch(3);

export const subScoresSchema = z.object({
  relevance: score15,
  localConnection: score15,
  timeliness: score15,
  brandSafety: score15,
  /** 1 = a quick image post, 5 = a produced video. */
  effort: score15,
  reason: z.string().trim().max(300).catch(""),
});
export type SubScores = z.infer<typeof subScoresSchema>;

export const matchResponseSchemaV2 = z.object({
  summary: z.string().trim().min(1).max(600),
  matches: z
    .array(
      z.object({
        key: z.string().trim(),
        scores: subScoresSchema,
        angle: z.string().trim().min(5).max(300),
        hook: z.string().trim().min(3).max(160),
        localConnection: z.string().trim().min(3).max(300),
        format: z.preprocess((v) => (typeof v === "string" ? v.toLowerCase().trim() : v), z.enum(TREND_POST_FORMATS).catch("image")),
        formatNotes: z.string().trim().max(300).optional(),
        visualIdea: z.string().trim().min(5).max(400),
        hashtags: z.array(tag).max(15).catch([]),
        risk: z.preprocess((v) => (typeof v === "string" ? v.toLowerCase().trim() : v), z.enum(["low", "medium", "high"]).catch("medium")),
      }),
    )
    .max(10),
});
export type MatchResponseV2 = z.infer<typeof matchResponseSchemaV2>;

const clamp15 = (n: number) => Math.max(1, Math.min(5, n));

/**
 * Fit 0–100, computed in code from the model's sub-scores so it cannot be inflated by the model:
 * 0.35 relevance + 0.25 local connection + 0.20 timeliness + 0.20 brand safety, then up to −20 %
 * for effort (1 = free, 5 = −20 %).
 */
export function computeFit(s: Pick<SubScores, "relevance" | "localConnection" | "timeliness" | "brandSafety" | "effort">): number {
  const base = 0.35 * (clamp15(s.relevance) / 5) + 0.25 * (clamp15(s.localConnection) / 5) + 0.2 * (clamp15(s.timeliness) / 5) + 0.2 * (clamp15(s.brandSafety) / 5);
  return Math.round(100 * base * (1 - 0.05 * (clamp15(s.effort) - 1)));
}

/** Drops candidates whose cluster this workspace dismissed or already turned into a post recently. Pure. */
export function excludeRecent(candidates: RankedTrend[], recentKeys: ReadonlySet<string>, keyOf: (title: string) => string): RankedTrend[] {
  return recentKeys.size ? candidates.filter((t) => !recentKeys.has(keyOf(t.title))) : candidates;
}

export interface DiversityOptions {
  max?: number;
  maxPerKind?: number;
}

/**
 * Picks up to `max` matches (best fit first) with at most `maxPerKind` of each trend kind, and at
 * least one city-level trend when any exists. `matches` must be sorted by fit, descending.
 */
export function diversify(matches: TrendMatch[], trendOf: (m: TrendMatch) => RankedTrend | undefined, opts: DiversityOptions = {}): TrendMatch[] {
  const max = opts.max ?? MAX_MATCHES;
  const perKind = opts.maxPerKind ?? 2;
  const kindOf = (m: TrendMatch) => trendOf(m)?.kind ?? "topic";
  const isCity = (m: TrendMatch) => trendOf(m)?.locality.level === "city";
  const counts = new Map<string, number>();
  const picked: TrendMatch[] = [];
  for (const m of matches) {
    if (picked.length >= max) break;
    const k = kindOf(m);
    if ((counts.get(k) ?? 0) >= perKind) continue;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    picked.push(m);
  }
  if (picked.length && !picked.some(isCity)) {
    const city = matches.find((m) => isCity(m) && !picked.includes(m));
    if (city) {
      // Replace the weakest pick of a kind we have more than one of; else the weakest overall.
      const replaceable = [...picked].reverse().find((m) => (counts.get(kindOf(m)) ?? 0) > 1) ?? picked[picked.length - 1];
      picked[picked.indexOf(replaceable)] = city;
      picked.sort((a, b) => b.fitScore - a.fitScore);
    }
  }
  return picked;
}

/** What to tell the model about the customers' languages. Pure. */
export function languageGuidance(location: Pick<ResolvedLocation, "languages" | "city">): string {
  const names: Record<string, string> = { en: "English", hi: "Hindi", mr: "Marathi", bn: "Bengali", ta: "Tamil", te: "Telugu", kn: "Kannada", ml: "Malayalam", gu: "Gujarati", pa: "Punjabi", or: "Odia", as: "Assamese", ur: "Urdu" };
  const langs = (location.languages ?? ["hi", "en"]).map((l) => names[l] ?? l);
  return `Customers in ${location.city} read ${langs.join(", ")}. Write the hook in the language most natural for them; Hinglish (romanised Hindi) is fine; keep brand names, people's names and place names unchanged. The angle and notes stay in English.`;
}

/** Deterministic v2 matching from the playbook, with sub-scores derived from the trend. */
export function mockMatchV2(workspace: Workspace, location: ResolvedLocation, keyed: { key: string; trend: RankedTrend }[]): MatchResponseV2 {
  const city = cityOf(workspace.location) || location.city;
  const keyOf = new Map(keyed.map((k) => [k.trend.id, k.key]));
  const ideas = playbookIdeas(keyed.map((k) => k.trend), workspace, city, businessKeywords(workspace), MAX_MATCHES + 4);
  const localTags = [slug(city), `${slug(city)}${slug(industryPhrase(workspace.industry))}`, slug(workspace.name)];
  const effortOf = { image: 1, story: 2, carousel: 2, meme: 2, reel: 4 } as const;
  const localOf = { city: 5, region: 4, country: 3, global: 2 } as const;
  const matches = ideas.map(({ trend: t, idea }) => ({
    key: keyOf.get(t.id)!,
    scores: {
      relevance: clamp15(Math.round(idea.fit / 20)),
      localConnection: localOf[t.locality.level],
      timeliness: clamp15(Math.round(t.momentum / 20)),
      brandSafety: idea.opportunity === "meme" ? 3 : 5,
      effort: effortOf[idea.format],
      reason: `${idea.opportunity.replace("-", " ")} idea from the playbook (${t.sources.join(", ")}).`,
    },
    angle: idea.angle,
    hook: idea.hook,
    localConnection: idea.localConnection,
    format: idea.format,
    formatNotes: idea.formatNotes,
    visualIdea: idea.visualIdea,
    hashtags: [...t.hashtags.slice(0, 4), ...seedHashtagsFor(workspace).slice(0, 3), ...localTags].filter((h) => h.length >= 2 && h.length <= 40),
    risk: (idea.opportunity === "meme" ? "medium" : "low") as "low" | "medium",
  }));
  return matchResponseSchemaV2.parse({
    summary: matches.length ? `${Math.min(matches.length, MAX_MATCHES)} live trends fit ${workspace.name}; start with "${ideas[0].idea.hook}" (${ideas[0].idea.opportunity.replace("-", " ")}).` : `No live trend fits ${workspace.name} closely today; evergreen ${industryPhrase(workspace.industry)} content is the safer choice.`,
    matches,
  });
}

function toMatchV2(m: MatchResponseV2["matches"][number], t: RankedTrend): TrendMatch {
  const { reason, ...scores } = m.scores;
  const base = toMatch({ ...m, fitScore: computeFit(scores) }, t);
  return { ...base, fitScore: computeFit(scores), scores, scoreReason: reason || undefined, ...(t.sensitivity === "solemn" ? { tone: "solemn" as const, risk: base.risk === "low" ? ("medium" as const) : base.risk } : {}) };
}

export interface MatchV2Options {
  overrides?: AIRequestOverrides;
  /** Cluster keys this workspace dismissed or posted in the last 14 days. */
  recentKeys?: ReadonlySet<string>;
  keyOf?: (title: string) => string;
}

export async function matchTrendsToBusinessV2(workspace: Workspace, location: ResolvedLocation, candidatesIn: RankedTrend[], opts: MatchV2Options = {}): Promise<AITaskResult<MatchResult>> {
  const candidates = excludeRecent(candidatesIn, opts.recentKeys ?? new Set(), opts.keyOf ?? ((t) => t));
  const keyed = candidates.map((t, i) => ({ key: `T${i + 1}`, trend: t }));
  const byKey = new Map(keyed.map((k) => [k.key, k.trend]));
  const health = /healthcare/.test(workspace.industry);
  const anySolemn = candidates.some((t) => t.sensitivity === "solemn");

  const result = await runAITask<MatchResponseV2>({
    task: "trends.match",
    schema: matchResponseSchemaV2,
    overrides: opts.overrides,
    temperature: 0.4,
    maxTokens: 3000,
    messages: [
      {
        role: "system",
        content:
          "You are a social media strategist for local businesses in India. You decide which live trends a specific business can join without looking forced, and how to make the post feel local. You never exploit tragedies, politics, religion or crime, and you never invent facts. You rate honestly: most trends deserve 1-3 on relevance.",
      },
      {
        role: "user",
        content: [
          `Pick up to ${MAX_MATCHES} trends below that ${workspace.name} can turn into a post this week. Skip trends with no honest connection to the business: fewer, better matches beat a full list. Mix kinds (no more than 2 of the same kind) and include at least one city-level trend if any is a real fit.`,
          `LOCAL AUDIENCE: ${location.city}${location.region ? `, ${location.region}` : ""}, ${location.countryName}${location.locality ? ` (area: ${location.locality})` : ""}. ${languageGuidance(location)}`,
          `Themes this industry can credibly connect to: ${industryBridges(workspace.industry).join("; ")}.`,
          "",
          "For each pick return:",
          "- key: the trend key (T1…). Only keys from the list.",
          "- scores: integers 1-5 for relevance (does the trend fit this business), localConnection (will people nearby care), timeliness (is it peaking now), brandSafety (5 = nothing risky), effort (1 = a quick image, 5 = a produced video) and a one-line reason.",
          "- angle: the business's specific take on the trend in one sentence.",
          "- hook: the first line / on-image headline idea, 70 characters or fewer, no hashtags.",
          `- localConnection: why people in ${location.city} will care.`,
          `- format: one of ${TREND_POST_FORMATS.join(", ")}. Use "meme" only for meme/template trends and only if the brand tone allows humour.`,
          "- formatNotes: the structure to reuse (meme panel layout, POV video beat, carousel outline).",
          "- visualIdea: an ORIGINAL photo-style image: subject, setting, mood. Never copy the meme picture, never celebrities, logos or text in the image.",
          "- hashtags: 5-10 without #, mixing the trend's tags, local tags and niche tags.",
          "- risk: low/medium/high brand risk.",
          anySolemn ? "- Topics marked SOLEMN OCCASION get a respectful message only: no offers, no discounts, no promotional tone, no humour." : "",
          health
            ? "- Healthcare rules: no cure claims, no fear-mongering, no before/after promises, no medicine names or doses; educational and reassuring."
            : "- No prices, offers or claims that are not in the business profile.",
          "",
          'Return JSON only: {"summary":"one or two sentences on the best opportunity this week","matches":[{"key":"T1","scores":{"relevance":4,"localConnection":5,"timeliness":3,"brandSafety":5,"effort":1,"reason":""},"angle":"","hook":"","localConnection":"","format":"image","formatNotes":"","visualIdea":"","hashtags":[],"risk":"low"}]}',
          "",
          `BUSINESS:\n${summarizeBusiness(workspace)}`,
          "",
          `LIVE TRENDS (scraped now):\n${keyed.map((k) => describeCandidate(k.trend, k.key)).join("\n")}`,
        ]
          .filter((l) => l !== "")
          .join("\n"),
      },
    ],
    mock: () => mockMatchV2(workspace, location, keyed),
  });

  const trendById = new Map(candidates.map((t) => [t.id, t]));
  const ranked = result.data.matches
    .filter((m) => byKey.has(m.key))
    .filter((m, i, arr) => arr.findIndex((x) => x.key === m.key) === i)
    .map((m) => toMatchV2(m, byKey.get(m.key)!))
    .sort((a, b) => b.fitScore - a.fitScore);
  const matches = diversify(ranked, (m) => trendById.get(m.trendId));

  if (!matches.length && candidates.length) {
    const fallback = mockMatchV2(workspace, location, keyed);
    const fb = fallback.matches.map((m) => toMatchV2(m, byKey.get(m.key)!)).sort((a, b) => b.fitScore - a.fitScore);
    return { data: { summary: fallback.summary, matches: diversify(fb, (m) => trendById.get(m.trendId)) }, meta: { ...result.meta, fallbackReason: result.meta.fallbackReason ?? "model returned no valid matches" } };
  }
  return { data: { summary: result.data.summary, matches }, meta: result.meta };
}
