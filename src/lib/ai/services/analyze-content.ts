import { byCategory, byFormat, computeSummary, deriveActions, deriveInsights } from "@/lib/analytics/aggregate";
import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { systemPersona, summarizeContext, type WorkspaceContext } from "../context";
import { contentAnalysisSchema, postAnalysisSchema, type ContentAnalysis, type PostAnalysis } from "../schemas";
import { CATEGORY_META, FORMAT_META, type Post } from "@/lib/types";

/** Account-wide analysis: insights, recommended actions and an overall content score. */
export async function analyzeContent(ctx: WorkspaceContext, overrides?: AIRequestOverrides) {
  const summary = computeSummary(ctx.metrics, ctx.posts, "30d");
  return runAITask<ContentAnalysis>({
    task: "analyzeContent",
    schema: contentAnalysisSchema,
    overrides,
    temperature: 0.4,
    messages: [
      { role: "system", content: systemPersona(ctx.workspace) },
      {
        role: "user",
        content: `Analyse this account and return JSON with keys: summary (2 sentences), insights (5 items: {id,title,body,impact:"high|medium|low",metric,delta:number,category:"performance|timing|format|audience|trend|competitor"}), actions (5 items: {id,title,description,effort:"low|medium|high",expectedLift,href one of "/generator","/trends","/analytics","/calendar","/competitors","/predict"}), contentScore (0-100), strengths (3), weaknesses (3). Titles must contain a concrete number derived from the data, e.g. "Educational reels perform 42% better than promotional content".\n\n${summarizeContext(ctx)}`,
      },
    ],
    mock: () => {
      const cats = byCategory(ctx.posts);
      const formats = byFormat(ctx.posts);
      const best = cats[0];
      const worst = cats[cats.length - 1];
      const bestFormat = formats[0];
      return {
        summary: `${ctx.workspace.name} is growing steadily: ${summary.followerGrowth.toLocaleString()} new followers and ${summary.engagementRate}% engagement over the last 30 days. Growth is driven by ${best?.label.toLowerCase()} ${bestFormat?.label.toLowerCase()}s, while ${worst?.label.toLowerCase()} posts drag down average reach.`,
        insights: deriveInsights(ctx.posts, ctx.metrics, ctx.trends),
        actions: deriveActions(ctx.posts, ctx.trends),
        contentScore: summary.contentScore,
        strengths: [
          `${best?.label} content averages ${best?.avgReach.toLocaleString()} reach — your strongest pillar`,
          `${bestFormat?.label}s deliver ${bestFormat?.avgEngagementRate}% engagement, above the 3–5% healthcare benchmark`,
          "High save rates on how-to and myth-busting posts signal durable audience value",
        ],
        weaknesses: [
          `${worst?.label} posts average only ${worst?.avgReach.toLocaleString()} reach (${worst?.posts} posts)`,
          "Posting cadence is inconsistent week to week; the algorithm rewards rhythm",
          "Under-using YouTube long-form for high-intent topics like implant and aligner cost",
        ],
      };
    },
  });
}

/** Explain a single post: why it worked, what to improve, how to repurpose. */
export async function analyzePost(ctx: WorkspaceContext, post: Post, overrides?: AIRequestOverrides) {
  const avgReach = ctx.posts.reduce((s, p) => s + p.reach, 0) / Math.max(ctx.posts.length, 1);
  const rel = Math.round(((post.reach - avgReach) / avgReach) * 100);
  return runAITask<PostAnalysis>({
    task: "analyzePost",
    schema: postAnalysisSchema,
    overrides,
    temperature: 0.5,
    messages: [
      { role: "system", content: systemPersona(ctx.workspace) },
      {
        role: "user",
        content: `Analyse this post and return JSON {verdict, whyItWorked:[3], whatToImprove:[3], repurposeIdeas:[3], score:0-100}.\nPOST: "${post.title}" on ${post.platform} (${post.format}, ${post.category}). Reach ${post.reach} (${rel >= 0 ? "+" : ""}${rel}% vs account avg), likes ${post.likes}, comments ${post.comments}, shares ${post.shares}, saves ${post.saves}, ER ${post.engagementRate}%, posted ${post.hour}:00. Caption: ${post.caption}\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
      },
    ],
    mock: () => ({
      verdict:
        rel >= 25
          ? `Strong performer — ${rel}% above your average reach, driven by a ${post.hookStrength >= 80 ? "high-curiosity hook" : "relevant topic"} in a ${FORMAT_META[post.format].label.toLowerCase()} format.`
          : rel >= -10
            ? `On-par performance. The ${CATEGORY_META[post.category].label.toLowerCase()} angle resonated but the hook left reach on the table.`
            : `Under-performed by ${Math.abs(rel)}%. ${post.category === "promotional" ? "Promotional framing limits organic distribution." : "The hook and format did not match how your audience consumes this topic."}`,
      whyItWorked: [
        post.hookStrength >= 75 ? `Hook strength ${post.hookStrength}/100 — opens with curiosity or authority` : `Topic relevance is high for ${ctx.workspace.industry}`,
        post.saves / Math.max(post.reach, 1) > 0.01 ? `Save rate ${((post.saves / Math.max(post.reach, 1)) * 100).toFixed(1)}% signals reference value` : `Posted at ${post.hour}:00, near your evening peak window`,
        `${FORMAT_META[post.format].label} format is ${post.format === "reel" ? "the highest-reach format on your account" : "well-suited to step-by-step explanation"}`,
      ],
      whatToImprove: [
        post.hookStrength < 80 ? "Tighten the first line: lead with a number or a question" : "Add on-screen text for the first 2 seconds to boost retention",
        post.comments / Math.max(post.reach, 1) < 0.004 ? "End with a question to lift comments (currently below 0.4% of reach)" : "Pin a top comment with a follow-up resource",
        post.hashtags.length < 6 ? "Use 6–10 niche hashtags mixing local (#varanasi) and topical tags" : "Trim broad hashtags; keep local + topical",
      ],
      repurposeIdeas: [
        `Turn into a 5-slide carousel: "${post.title}" — one takeaway per slide`,
        `Record a 45s YouTube Short expanding the most-asked question in the comments`,
        `Create a story poll: "Did you know this?" linking back to the post`,
      ],
      score: post.performanceScore,
    }),
  });
}
