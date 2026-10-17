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
