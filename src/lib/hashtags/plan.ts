import type { WorkspaceContext } from "@/lib/ai/context";
import { INDUSTRY_TERMS } from "@/lib/trends/topics";
import type { GenerationInput } from "@/lib/types";
import { isUsableTag, normaliseTag } from "./normalise";
import { scrapeHashtagPool } from "./pool";
import { GENERIC_WORDS, INSTAGRAM_HASHTAG_LIMIT, selectHashtags } from "./select";
import type { HashtagCandidate } from "./types";

/** The scrapers are a nicety: past this the post goes out with the tags we already have. */
const SCRAPE_BUDGET_MS = 8_000;
/** The post schema asks for at least this many. */
const MIN_TAGS = 3;

export interface PlanHashtagsArgs {
  ctx: Pick<WorkspaceContext, "workspace">;
  input: Pick<GenerationInput, "topic" | "platform" | "notes" | "trend">;
  /** The copy the script stage wrote; its own hashtags are candidates too. */
  script: { headline: string; supportingLine?: string; cta: string; caption: string; hashtags: string[] };
  /** Offline or test run: no network. */
  offline?: boolean;
  fetch?: typeof fetch;
}

/** Candidates from what we already know, no network: the LLM's tags, the post's own words, the city. */
export function deriveCandidates({ ctx, input, script }: Pick<PlanHashtagsArgs, "ctx" | "input" | "script">, city: string): HashtagCandidate[] {
  const industry = (INDUSTRY_TERMS[ctx.workspace.industry] ?? []).map(normaliseTag);
  const topicWords = input.topic.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const compounds = topicWords.slice(1).map((w, i) => [topicWords[i], w]).filter((pair) => !pair.some((w) => GENERIC_WORDS.has(w))).map((pair) => pair.join(""));
  const derived = [...topicWords, ...compounds, ...industry, city, ...(industry[0] ? [`${city}${industry[0]}`, `${city}${industry[1] ?? industry[0]}`] : [])];
  return [
    ...script.hashtags.map((tag) => ({ tag, source: "model" as const })),
    ...derived.map((tag) => ({ tag, source: "post" as const })),
    ...(input.trend?.hashtags ?? []).map((tag) => ({ tag, source: "trend_brief" as const })),
  ]
    .map((c, rank) => ({ ...c, tag: normaliseTag(c.tag), tier: "unknown" as const, rank }))
    .filter((c) => isUsableTag(c.tag));
}

/**
 * The final hashtags for a post. Instagram caps a post at five: the business's own tag plus the four best
 * scored of what was scraped (industry + trending), derived from the post, and written by the model. Other
 * platforms keep the script's tags. Never throws and never returns fewer than the post schema needs.
 */
export async function planPostHashtags(args: PlanHashtagsArgs): Promise<string[]> {
  const { ctx, input, script } = args;
  if (input.platform !== "instagram") return script.hashtags;
  const { workspace } = ctx;
  const city = normaliseTag(workspace.location.split(",")[0] ?? "");
  const industryWords = [...(INDUSTRY_TERMS[workspace.industry] ?? []), ...workspace.brand.services];

  let scraped: HashtagCandidate[] = [];
  if (!args.offline && process.env.HASHTAGS_SCRAPE_DISABLED !== "true") {
    const timeout = new Promise<HashtagCandidate[]>((resolve) => setTimeout(() => resolve([]), SCRAPE_BUDGET_MS).unref?.());
    scraped = await Promise.race([scrapeHashtagPool({ keywords: (INDUSTRY_TERMS[workspace.industry] ?? []).slice(0, 2), region: "IN", fetch: args.fetch }).catch(() => []), timeout]);
  }

  const selection = selectHashtags({
    businessName: workspace.name,
    postText: [input.topic, input.notes, script.headline, script.supportingLine, script.cta, script.caption].filter(Boolean).join(" "),
    industryWords,
    city,
    candidates: [...scraped, ...deriveCandidates(args, city)],
    trendTags: input.trend?.hashtags,
    solemn: input.trend?.solemn,
    limit: INSTAGRAM_HASHTAG_LIMIT,
  });

  const tags = [...selection.tags];
  for (const t of script.hashtags.map(normaliseTag)) {
    if (tags.length >= MIN_TAGS) break;
    if (isUsableTag(t) && !tags.includes(t)) tags.push(t);
  }
  return tags;
}
