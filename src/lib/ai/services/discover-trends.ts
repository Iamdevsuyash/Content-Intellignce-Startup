import { compliancePromptLines } from "@/lib/compliance";
import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { systemPersona, summarizeContext, type WorkspaceContext } from "../context";
import { trendDiscoverySchema, type TrendDiscovery } from "../schemas";
import type { ContentFormat, Trend } from "@/lib/types";

/** Recommend concrete content ideas for the supplied trends (defaults to the top opportunities). */
export async function discoverTrends(ctx: WorkspaceContext, trendIds?: string[], overrides?: AIRequestOverrides) {
  const selected = (trendIds?.length ? ctx.trends.filter((t) => trendIds.includes(t.id)) : [...ctx.trends].sort((a, b) => b.opportunityScore - a.opportunityScore).slice(0, 5));
  return runAITask<TrendDiscovery>({
    task: "discoverTrends",
    schema: trendDiscoverySchema,
    overrides,
    temperature: 0.8,
    messages: [
      { role: "system", content: systemPersona(ctx.workspace) },
      {
        role: "user",
        content: `For each trend below, propose 3 content ideas tailored to this brand. Return JSON {headline, recommendations:[{trendId, ideas:[{title, hook, format:"reel|carousel|image|story|video|text", whyNow}]}]}.\n\nTRENDS:\n${selected.map((t) => `- ${t.id}: ${t.name} (${t.type}, ${t.label}, opportunity ${t.opportunityScore}, growth ${t.growthRate}%, competition ${t.competition}). ${t.description}`).join("\n")}\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}${ideaRules(ctx)}`,
      },
    ],
    mock: () => ({
      headline: `${selected[0]?.name ?? "Top trend"} is your best opening this week — ${selected.filter((t) => t.label === "Early Opportunity").length} early opportunities with low competition.`,
      recommendations: selected.map((t) => ({ trendId: t.id, ideas: mockIdeasFor(t, ctx) })),
    }),
  });
}

/** Advertising-rule lines for idea prompts of regulated businesses (clinics); empty otherwise. */
export function ideaRules(ctx: WorkspaceContext): string {
  const lines = compliancePromptLines(ctx.workspace.details.compliance.ruleset);
  return lines.length ? `\n\n${lines.join("\n")}\nPropose only educational or factual ideas.` : "";
}

export function mockIdeasFor(t: Trend, ctx: WorkspaceContext) {
  const brand = ctx.workspace.name.split(" ")[0];
  const city = ctx.workspace.location.split(",")[0];
  const formatFor = (i: number): ContentFormat => (t.type === "format" ? "reel" : i === 1 ? "carousel" : t.platforms.includes("youtube") && i === 2 ? "video" : "reel");
  const hooks = [
    `"${t.contentIdeas[0]}" — dentist's honest take`,
    `Nobody in ${city} is talking about this: ${t.name.toLowerCase()}`,
    `We tried ${t.name.toLowerCase()} at ${brand}. Here's what happened.`,
  ];
  return t.contentIdeas.slice(0, 3).map((idea, i) => ({
    title: idea,
    hook: hooks[i] ?? hooks[0],
    format: formatFor(i),
    whyNow: i === 0
      ? `${t.growthRate}% weekly growth with ${t.competition < 40 ? "low" : "moderate"} competition — the window is open now${t.peakWindow ? ` (peaks ${t.peakWindow})` : ""}.`
      : i === 1
        ? `Carousel/save-friendly angle: your educational posts have the highest save rate, and this topic is search-driven.`
        : `Story-led format builds trust; competitors are covering the topic but not with a first-person test.`,
  }));
}
