import type { AIRequestOverrides } from "../config";
import { runAIText } from "../client";
import { systemPersona, summarizeContext, type WorkspaceContext } from "../context";
import type { ChatInput } from "../schemas";
import { byCategory, byFormat, byHour, computeSummary, fmtNum, topPosts } from "@/lib/analytics/aggregate";
import { CATEGORY_META } from "@/lib/types";

export const STRATEGIST_SUGGESTIONS = [
  "What should I post this week?",
  "Why are my reels not performing?",
  "Give me 5 content ideas for this month",
  "What trends should I use right now?",
  "How can I improve engagement?",
  "What are my competitors doing better?",
];

export async function strategistChat(ctx: WorkspaceContext, input: ChatInput, overrides?: AIRequestOverrides) {
  const history = input.messages.slice(-12);
  return runAIText({
    task: "strategistChat",
    overrides,
    temperature: 0.7,
    maxTokens: 1200,
    messages: [
      { role: "system", content: `${systemPersona(ctx.workspace)}\n\nAnswer in Markdown: a short direct answer first, then bullets or a numbered plan. Cite the account's numbers. Keep under 220 words unless asked for a plan.\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}` },
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ],
    mock: () => mockReply(ctx, history[history.length - 1]?.content ?? ""),
  });
}

function mockReply(ctx: WorkspaceContext, question: string): string {
  const q = question.toLowerCase();
  const s = computeSummary(ctx.metrics, ctx.posts, "30d");
  const cats = byCategory(ctx.posts);
  const formats = byFormat(ctx.posts);
  const hours = byHour(ctx.posts).filter((h) => h.posts > 0).sort((a, b) => b.avgEngagementRate - a.avgEngagementRate).slice(0, 3);
  const top = topPosts(ctx.posts, 3);
  const trends = [...ctx.trends].sort((a, b) => b.opportunityScore - a.opportunityScore);
  const best = cats[0];
  const worst = cats[cats.length - 1];
  const reel = formats.find((f) => f.key === "reel");
  const image = formats.find((f) => f.key === "image");
  const hourList = hours.map((h) => h.label).join(", ");

  if (/what should i post|this week|plan for the week|weekly/.test(q)) {
    return `**This week, lead with ${best.label.toLowerCase()} reels — they average ${fmtNum(best.avgReach)} reach on your account.**\n\nSuggested 5-post plan:\n1. **Mon ${hours[0]?.label ?? "7pm"}** — Reel: *${trends[0].contentIdeas[0]}* (rides "${trends[0].name}", ${trends[0].growthRate}% weekly growth)\n2. **Tue** — Carousel: *Braces vs aligners: total cost over 18 months* (high save intent)\n3. **Wed ${hours[1]?.label ?? "8pm"}** — Reel: *3 signs your gums need attention*\n4. **Fri** — Before/After reel: *Smile of the Week* (closes your biggest gap vs competitors)\n5. **Sun** — Story-led testimonial: *Overcoming dental anxiety*\n\nKeep promotional posts to a CTA line — they average only ${fmtNum(worst.avgReach)} reach. Want me to add these to your calendar?`;
  }
  if (/reel|not performing|why.*(drop|down|low)|not growing/.test(q)) {
    return `**Your reels are fine — your *promotional* reels are the problem.**\n\nWhat the data says:\n- Reels average **${fmtNum(reel?.avgReach ?? 0)} reach** vs ${fmtNum(image?.avgReach ?? 0)} for images, so the format works.\n- ${worst.label} posts average **${fmtNum(worst.avgReach)}** — ${Math.round(((best.avgReach - worst.avgReach) / worst.avgReach) * 100)}% below ${best.label.toLowerCase()} content.\n- Your top 3 posts (${top.map((p) => `"${p.title}"`).join(", ")}) all open with a number, a question or "dentist explains".\n- Posts outside ${hourList} under-index on engagement.\n\nFixes for the next 2 weeks:\n1. Rewrite every hook as a number/question in the first 3 words.\n2. Move offers into the CTA of an educational reel.\n3. Post only at ${hourList}.\n4. Add on-screen captions for the first 2 seconds — most viewers watch muted.`;
  }
  if (/idea|ideas|content for|what to post about/.test(q)) {
    return `**5 ideas ranked by predicted performance:**\n\n1. **${trends[0].contentIdeas[0]}** — Reel · rides "${trends[0].name}" (opportunity ${trends[0].opportunityScore}/100)\n2. **${trends[1].contentIdeas[0]}** — Reel · "${trends[1].name}" is ${trends[1].label.toLowerCase()}\n3. **Honest cost guide: implants in Varanasi** — YouTube · unowned high-intent search\n4. **Smile of the Week: aligner reveal** — Reel · before/after is competitors' top format and you post it least\n5. **${trends[2].contentIdeas[1]}** — Carousel · save-friendly, low competition (${trends[2].competition}/100)\n\nOpen the AI Generator and I'll script any of these with hook, scenes and caption.`;
  }
  if (/trend/.test(q)) {
    return `**Use these 3 trends now — they combine growth with low competition:**\n\n- **${trends[0].name}** (${trends[0].label}) — opportunity ${trends[0].opportunityScore}, growth ${trends[0].growthRate}%/wk. Try: *${trends[0].contentIdeas[0]}*\n- **${trends[1].name}** (${trends[1].label}) — opportunity ${trends[1].opportunityScore}. Try: *${trends[1].contentIdeas[0]}*\n- **${trends[2].name}** (${trends[2].label})${trends[2].peakWindow ? ` — peaks ${trends[2].peakWindow}, plan 2 weeks ahead` : ""}. Try: *${trends[2].contentIdeas[0]}*\n\nSkip saturated ones like "${[...ctx.trends].sort((a, b) => b.competition - a.competition)[0].name}" unless you add a local Varanasi angle.`;
  }
  if (/engagement|comments|likes|saves/.test(q)) {
    return `**Engagement is ${s.engagementRate}% (${s.engagementDelta >= 0 ? "+" : ""}${s.engagementDelta} pts vs previous 30 days). Here's how to push it past 6%:**\n\n1. **End every post with a question.** Posts with <0.4% comment rate are the ones without one.\n2. **Double down on saves.** ${CATEGORY_META[top[0].category].label} content like "${top[0].title}" earned ${fmtNum(top[0].saves)} saves — build a weekly series.\n3. **Post at ${hourList}.** Your evening window earns up to ${hours[0]?.avgEngagementRate}% ER.\n4. **Reply to every comment within 1 hour** on the day of posting; early replies compound distribution.\n5. **Cut promotional posts to 1 in 5.** They currently pull the average down.`;
  }
  if (/competitor|compet/.test(q)) {
    const c0 = ctx.competitors[0];
    return `**Competitors win on volume and speed, not quality.**\n\n- **${c0.name}** posts ${c0.postsPerWeek}×/week (you: ~${(s.postsThisPeriod / 4).toFixed(1)}×) and puts ${c0.categoryMix["before-after"] ?? 0}% into before/after content.\n- Your engagement rate (${s.engagementRate}%) beats ${ctx.competitors.filter((c) => c.avgEngagementRate < s.engagementRate).length} of ${ctx.competitors.length} competitors.\n- Nobody owns **honest pricing content** on YouTube — that's your open lane.\n\nMove: add a weekly *Smile of the Week* reel and a monthly *cost guide* video. See the Competitors page for the full gap analysis.`;
  }
  return `**Quick read of ${ctx.workspace.name}:** ${fmtNum(s.totalReach)} reach and ${s.engagementRate}% engagement in the last 30 days, with ${s.followerGrowth} new followers.\n\nYour biggest levers right now:\n- **${best.label} ${reel ? "reels" : "posts"}** are your best-performing content (${fmtNum(best.avgReach)} avg reach)\n- **"${trends[0].name}"** is the top trend opportunity (${trends[0].opportunityScore}/100)\n- **Posting at ${hourList}** lifts engagement\n\nAsk me things like *"What should I post this week?"*, *"Why are my reels not performing?"* or *"What trends should I use?"*`;
}
