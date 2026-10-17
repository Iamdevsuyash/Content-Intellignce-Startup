import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { systemPersona, summarizeContext, type WorkspaceContext } from "../context";
import { competitorAnalysisSchema, type CompetitorAnalysis } from "../schemas";
import { byCategory } from "@/lib/analytics/aggregate";
import { CATEGORY_META, type ContentCategory } from "@/lib/types";

export async function analyzeCompetitors(ctx: WorkspaceContext, overrides?: AIRequestOverrides) {
  return runAITask<CompetitorAnalysis>({
    task: "analyzeCompetitors",
    schema: competitorAnalysisSchema,
    overrides,
    temperature: 0.5,
    messages: [
      { role: "system", content: systemPersona(ctx.workspace) },
      {
        role: "user",
        content: `Compare this brand against its competitors and produce a content gap analysis. Return JSON {summary, yourPosition, gaps:[{topic, description, opportunity:"high|medium|low", competitorsDoingIt:[names], suggestedContent}], threats:[2-3], advantages:[2-3], recommendations:[4]}.\n\nCOMPETITOR DETAIL:\n${ctx.competitors.map((c) => `- ${c.name} (${c.platform}, ${c.location}): ${c.followers} followers, ${c.postsPerWeek} posts/wk, ${c.avgEngagementRate}% ER, avg reach ${c.avgReach}, trend adoption ${c.trendAdoption}/100. Topics: ${c.topTopics.join(", ")}. Category mix: ${Object.entries(c.categoryMix).map(([k, v]) => `${k} ${v}%`).join(", ")}. Format mix: reel ${c.formatMix.reel}% carousel ${c.formatMix.carousel}% image ${c.formatMix.image}% video ${c.formatMix.video}%.`).join("\n")}\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
      },
    ],
    mock: () => mockCompetitorAnalysis(ctx),
  });
}

function mockCompetitorAnalysis(ctx: WorkspaceContext): CompetitorAnalysis {
  const comps = ctx.competitors;
  const you = ctx.workspace;
  const ourCats = byCategory(ctx.posts);
  const ourShare = (c: ContentCategory) => Math.round(((ourCats.find((x) => x.key === c)?.posts ?? 0) / Math.max(ctx.posts.length, 1)) * 100);
  const ourEr = ctx.posts.reduce((s, p) => s + p.engagementRate, 0) / Math.max(ctx.posts.length, 1);
  const rankByFollowers = [...comps.map((c) => ({ name: c.name, f: c.followers })), { name: you.name, f: you.followers }].sort((a, b) => b.f - a.f);
  const pos = rankByFollowers.findIndex((r) => r.name === you.name) + 1;
  const erRank = [...comps.map((c) => ({ name: c.name, er: c.avgEngagementRate })), { name: you.name, er: ourEr }].sort((a, b) => b.er - a.er).findIndex((r) => r.name === you.name) + 1;
  const avgCadence = comps.reduce((s, c) => s + c.postsPerWeek, 0) / comps.length;
  const ourCadence = ctx.posts.filter((p) => p.publishedAt.slice(0, 10) >= ctx.metrics[ctx.metrics.length - 29]?.date).length / 4;

  const gapFor = (cat: ContentCategory) => {
    const doing = comps.filter((c) => (c.categoryMix[cat] ?? 0) >= 18).map((c) => c.name);
    return { doing, ours: ourShare(cat) };
  };
  const beforeAfter = gapFor("before-after");
  const faq = gapFor("faq");
  const trend = gapFor("trend");

  return {
    summary: `${you.name} ranks #${pos} of ${comps.length + 1} by followers but #${erRank} by engagement rate (${ourEr.toFixed(1)}% vs competitor avg ${(comps.reduce((s, c) => s + c.avgEngagementRate, 0) / comps.length).toFixed(1)}%). You post ${ourCadence.toFixed(1)}×/week against a local average of ${avgCadence.toFixed(1)}× — the gap is volume and trend speed, not quality.`,
    yourPosition: `Quality leader, volume follower. Your educational content out-engages every competitor, but ${comps[0]?.name} and ${comps[2]?.name} out-publish you 2:1 and adopt reel trends within days.`,
    gaps: [
      {
        topic: "Before / After transformations",
        description: `Competitors dedicate ${Math.round(comps.reduce((s, c) => s + (c.categoryMix["before-after"] ?? 0), 0) / comps.length)}% of posts to smile makeovers; you are at ${beforeAfter.ours}%. These are the highest-reach posts in the local market.`,
        opportunity: "high",
        competitorsDoingIt: beforeAfter.doing,
        suggestedContent: "Weekly 'Smile of the Week' reel: 3-second before, 3-second after, patient's one-line reaction.",
      },
      {
        topic: "Cost & pricing transparency",
        description: `Only ${faq.doing.length} competitor${faq.doing.length === 1 ? "" : "s"} answer cost questions directly. Search intent for 'implant cost Varanasi' and 'aligner price' is high and unowned.`,
        opportunity: "high",
        competitorsDoingIt: faq.doing,
        suggestedContent: "YouTube series: 'Honest cost guide' — one treatment per episode with EMI options.",
      },
      {
        topic: "Trend adoption speed",
        description: `${comps.filter((c) => c.trendAdoption >= 70).map((c) => c.name).join(" and ")} adopt trending audio/formats within 3 days; your trend posts (${trend.ours}% of output) lag by 1–2 weeks.`,
        opportunity: "medium",
        competitorsDoingIt: trend.doing,
        suggestedContent: "Reserve one slot each week for a 'Dentist reacts' or trending-audio reel; script in 30 minutes using the AI Generator.",
      },
      {
        topic: "Kids & family dentistry",
        description: "Only Kashi Dental Care targets parents consistently. Your paediatric specialist is an under-used differentiator.",
        opportunity: "medium",
        competitorsDoingIt: comps.filter((c) => c.topTopics.some((t) => /kid/i.test(t))).map((c) => c.name),
        suggestedContent: "'First visit, zero tears' reel series featuring Dr. Ananya; parent FAQ carousel.",
      },
    ],
    threats: [
      `${comps[0]?.name} is growing ${Math.round(((comps[0]?.followers ?? 0) / (comps[0]?.followerHistory[0] ?? 1) - 1) * 100)}% in 6 months on the back of high-volume reels and offers.`,
      `${comps[3]?.name} owns high-intent YouTube searches (implants, root canal cost) with ${comps[3]?.avgEngagementRate}% engagement.`,
    ],
    advantages: [
      `Highest engagement rate on educational content in the ${you.location.split(",")[0]} market`,
      "Strong save rates — your posts are used as reference, which compounds reach",
      "Dedicated paediatric specialist: a story competitors cannot copy",
    ],
    recommendations: [
      "Raise cadence to 5 posts/week: 3 reels, 1 carousel, 1 story-led testimonial",
      "Launch a weekly before/after reel to close the biggest reach gap",
      "Own 'honest cost' content on YouTube before competitors do",
      "Adopt one trending format within 72 hours each week",
    ],
  };
}

export { CATEGORY_META };
