/**
 * Business co-worker: an always-on assistant for the business owner (not for customers).
 *
 *  - `buildCoworkerBrief` runs right after a business registers (and on demand): domain trends,
 *    pre-packed products worth stocking, competitive moves, a weekly plan, content ideas and
 *    customer-tip ideas. Inputs: business profile, curated industry playbook, workspace trends,
 *    and fresh web results when a search provider is configured.
 *  - `coworkerChat` answers questions with the brief, the account context and (optionally)
 *    a web search for the question, returning the sources it used.
 *
 * Model calls go through `runAITask`/`runAIText` (provider-agnostic, mock fallback).
 */
import "server-only";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { runAITask, runAIText } from "@/lib/ai/client";
import { loadWorkspaceContext, summarizeBusiness, summarizeContext, type WorkspaceContext } from "@/lib/ai/context";
import { getRepository } from "@/lib/data";
import { cityOf, industryPhrase } from "@/lib/pipeline/text";
import type { CoworkerBrief, WebSource, Workspace } from "@/lib/types";
import { webSearchEnabled, webSearchMany } from "@/lib/web/search";
import { COMMON_MOVES, isRegulatedHealth, playbookFor } from "./playbooks";
import { coworkerBriefContentSchema, type CoworkerBriefContent, type CoworkerChatInput } from "./schemas";

const COWORKER_PERSONA = `You are NexoraLabsAI Co-worker, a practical business partner for small and local businesses in India (clinics, shops, gyms, salons, restaurants). You think like an experienced operator: revenue, repeat customers, reviews, stock, staff time and local competition. You are specific to this business and city, you never invent statistics or prices, and you say when something should be checked locally. For clinics you respect medical ethics and advertising rules, and Indian data protection (DPDP Act 2023): consent before messaging patients.`;

/** Web queries for the brief; few and specific to keep cost and noise low. */
export function briefQueries(w: Workspace): string[] {
  const field = industryPhrase(w.industry);
  const city = cityOf(w.location);
  const year = new Date().getFullYear();
  return [`${field} industry trends India ${year}`, `${field} business ${city} customer demand ${year}`, `best selling products ${field} clinic shop India`];
}

function formatSources(sources: WebSource[]) {
  return sources.map((s, i) => `[${i}] ${s.title} — ${s.snippet} (${s.url})`).join("\n");
}

function playbookText(w: Workspace) {
  const pb = playbookFor(w.industry);
  return [
    `INDUSTRY TRENDS: ${pb.trends.map((t) => `${t.title}: ${t.why}`).join(" | ")}`,
    `PRODUCTS OFTEN STOCKED: ${pb.products.map((p) => `${p.name} (${p.why})`).join(" | ")}`,
    `COMPETITIVE BASICS: ${[...pb.moves, ...COMMON_MOVES].map((m) => `${m.area}: ${m.action}`).join(" | ")}`,
    `CUSTOMER TIP TOPICS: ${pb.customerTipTopics.join(" | ")}`,
  ].join("\n");
}

/** Brief from the playbook and the workspace alone — used offline and as the LLM fallback. */
export function mockBrief(ctx: WorkspaceContext): CoworkerBriefContent {
  const w = ctx.workspace;
  const pb = playbookFor(w.industry);
  const city = cityOf(w.location);
  const topTrends = [...ctx.trends].sort((a, b) => b.opportunityScore - a.opportunityScore).slice(0, 2);
  const trends = [
    ...pb.trends.slice(0, 4).map((t) => ({ ...t, sourceIndex: null })),
    ...topTrends.map((t) => ({ title: t.name, why: `${t.label} on social (${t.growthRate}% growth, competition ${t.competition}/100).`, action: t.contentIdeas[0] ?? "Create one post on it this week.", horizon: "now" as const, sourceIndex: null })),
  ].slice(0, 6);
  const moves = [...pb.moves, ...COMMON_MOVES].sort((a, b) => ["high", "medium", "low"].indexOf(a.priority) - ["high", "medium", "low"].indexOf(b.priority)).slice(0, 8);
  const ideas = [...pb.customerTipTopics.slice(0, 2), ...pb.trends.slice(0, 3).map((t) => t.title), ...topTrends.map((t) => t.contentIdeas[0]).filter(Boolean)].slice(0, 6);
  return coworkerBriefContentSchema.parse({
    summary: `${w.name} competes for ${industryPhrase(w.industry)} customers in ${city}. The fastest wins are being easy to find and answer (Google profile, reviews, WhatsApp within minutes) and staying in touch with existing customers${pb.prescriptions ? " and patients through follow-ups and care tips" : ""}. Start with the high-priority moves below this week.`,
    trends,
    products: pb.products.slice(0, 6),
    moves,
    weeklyPlan: [
      { day: "Mon", task: `Update Google Business Profile with 5 new photos and this week's hours.` },
      { day: "Tue", task: `Create a post on "${ideas[0]}" in the Generator.` },
      { day: "Wed", task: `Ask yesterday's happy customers for a Google review on WhatsApp.` },
      { day: "Thu", task: `Check stock of ${pb.products[0]?.name ?? "your best seller"} and reorder before the weekend.` },
      { day: "Fri", task: pb.prescriptions ? "Send consented patients their follow-up reminders and one care tip." : "Message last month's customers with a useful tip or offer." },
      { day: "Sat", task: `Post about "${ideas[1] ?? ideas[0]}" and reply to all comments and DMs.` },
    ],
    contentIdeas: ideas.length >= 3 ? ideas : [...ideas, "Meet the team", "Behind the scenes", "Answering your top question"].slice(0, 4),
    customerTipIdeas: pb.customerTipTopics.slice(0, 6),
  });
}

async function generateBriefContent(ctx: WorkspaceContext, sources: WebSource[], overrides?: AIRequestOverrides) {
  const w = ctx.workspace;
  return runAITask<CoworkerBriefContent>({
    task: "coworker.brief",
    schema: coworkerBriefContentSchema,
    overrides,
    temperature: 0.5,
    maxTokens: 2500,
    messages: [
      { role: "system", content: COWORKER_PERSONA },
      {
        role: "user",
        content: [
          `Build the first business brief for ${w.name}, a ${industryPhrase(w.industry)} business in ${w.location}, which just joined NexoraLabsAI.`,
          "Sections:",
          "- summary: 2–3 sentences on where they stand and the one move that matters most.",
          "- trends: 4–6 trends in their domain they should act on, each with why it matters here and one concrete action. Prefer trends supported by the web results; set sourceIndex to the [n] you used, else null.",
          "- products: 4–8 pre-packed products they could stock at the counter or sell online, fitting their services. Only legal, commonly sold items; for clinics only OTC/consumer products, never prescription drugs.",
          "- moves: 6–10 things they need to stay competitive locally, most important first, priority high/medium/low. Include Google profile, reviews, WhatsApp response, repeat-customer follow-up and consent where relevant.",
          "- weeklyPlan: Mon–Sat, one doable task per day.",
          "- contentIdeas: 4–6 post topics for their social media.",
          `- customerTipIdeas: 3–6 helpful tips the business could send ${isRegulatedHealth(w.industry) ? "patients (general wellness only; no diagnosis or dosage)" : "customers"}.`,
          "Return JSON only matching: {summary, trends:[{title,why,action,horizon:'now'|'next-3-months'|'seasonal',sourceIndex}], products:[{name,category,why}], moves:[{area,action,priority}], weeklyPlan:[{day,task}], contentIdeas:[], customerTipIdeas:[]}",
          "",
          `BUSINESS:\n${summarizeBusiness(w)}`,
          `\nSITARE TREND DATA: ${ctx.trends.slice(0, 6).map((t) => `${t.name} [${t.label}]`).join("; ")}`,
          `\nPLAYBOOK (curated, use as a baseline and adapt):\n${playbookText(w)}`,
          sources.length ? `\nWEB RESULTS (cite by index):\n${formatSources(sources)}` : "\nNo web results available; rely on the playbook and context.",
        ].join("\n"),
      },
    ],
    mock: () => mockBrief(ctx),
  });
}

/** Creates a brief row and fills it. Safe to call in the background; failures are stored on the row. */
export async function buildCoworkerBrief(workspaceId: string, overrides?: AIRequestOverrides): Promise<CoworkerBrief> {
  const repo = await getRepository();
  const brief = await repo.createBrief(workspaceId);
  try {
    const ctx = await loadWorkspaceContext(workspaceId);
    const sources = webSearchEnabled() ? (await webSearchMany(briefQueries(ctx.workspace), 3)).slice(0, 10) : [];
    const result = await generateBriefContent(ctx, sources, overrides);
    const content = { ...result.data, trends: result.data.trends.map((t) => ({ ...t, sourceIndex: t.sourceIndex !== null && t.sourceIndex < sources.length ? t.sourceIndex : null })) };
    return (await repo.updateBrief(workspaceId, brief.id, { status: "ready", content, sources, provider: result.meta.mock ? "playbook" : `${result.meta.provider}/${result.meta.model}`, error: null })) ?? brief;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[sitare/coworker] brief failed:", message);
    return (await repo.updateBrief(workspaceId, brief.id, { status: "failed", error: message })) ?? brief;
  }
}

export const COWORKER_SUGGESTIONS = [
  "What new trends are coming in my field?",
  "Which pre-packed products should I stock this month?",
  "How do I beat the competition near me?",
  "Write a WhatsApp message asking for a Google review",
  "What should I send my customers this week?",
  "How can I get more repeat customers?",
];

export async function coworkerChat(ctx: WorkspaceContext, input: CoworkerChatInput, overrides?: AIRequestOverrides) {
  const repo = await getRepository();
  const brief = await repo.getLatestBrief(ctx.workspace.id);
  const parsedBrief = brief?.status === "ready" ? coworkerBriefContentSchema.safeParse(brief.content) : null;
  const history = input.messages.slice(-12);
  const question = history.at(-1)?.content ?? "";
  const wantsWeb = input.web ?? /latest|new|trend|news|price|this (week|month|year)|search|competitor|near me|2026|2027/i.test(question);
  const sources = wantsWeb && webSearchEnabled() ? await webSearchMany([`${question} ${industryPhrase(ctx.workspace.industry)} ${cityOf(ctx.workspace.location)} India`], 5) : [];

  const result = await runAIText({
    task: "coworker.chat",
    overrides,
    temperature: 0.6,
    maxTokens: 1200,
    messages: [
      {
        role: "system",
        content: [
          COWORKER_PERSONA,
          "Answer in Markdown: a direct answer first, then a short numbered plan or bullets. Under 250 words unless asked for more. When you use a web result, cite it as [n]. If the owner asks for a message to customers, write it ready to paste.",
          `\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
          `\nPLAYBOOK:\n${playbookText(ctx.workspace)}`,
          parsedBrief?.success ? `\nCURRENT BRIEF SUMMARY: ${parsedBrief.data.summary} Top moves: ${parsedBrief.data.moves.slice(0, 4).map((m) => m.area).join(", ")}.` : "",
          sources.length ? `\nWEB RESULTS:\n${formatSources(sources)}` : "",
        ].join("\n"),
      },
      ...history.map((m) => ({ role: m.role, content: m.content })),
    ],
    mock: () => mockChatReply(ctx, question),
  });
  return { ...result, sources };
}

function mockChatReply(ctx: WorkspaceContext, question: string): string {
  const w = ctx.workspace;
  const pb = playbookFor(w.industry);
  const q = question.toLowerCase();
  const city = cityOf(w.location);
  if (/product|stock|sell|inventory|pre.?pack/.test(q)) {
    return `**Products worth stocking at ${w.name}:**\n\n${pb.products.map((p, i) => `${i + 1}. **${p.name}** (${p.category}): ${p.why}`).join("\n")}\n\nStart with two or three, keep them visible at the counter, and mention them in follow-up messages. Track what sells for a month before you expand.`;
  }
  if (/review|google/.test(q)) {
    return `**Ready-to-send review request (WhatsApp):**\n\nHi! Thank you for visiting ${w.name} today 🙏 If we looked after you well, would you leave us a quick Google review? It helps other people in ${city} find us: <your review link>\n\nSend it the same day and reply to every review within 48 hours.`;
  }
  if (/compet|beat|near me|win/.test(q)) {
    const moves = [...pb.moves, ...COMMON_MOVES].filter((m) => m.priority === "high").slice(0, 5);
    return `**To win against competitors in ${city}, be the easiest to find, trust and reach:**\n\n${moves.map((m, i) => `${i + 1}. **${m.area}**: ${m.action}`).join("\n")}`;
  }
  if (/customer|patient|send|tip|repeat|follow/.test(q)) {
    return `**This week, send your consented ${pb.prescriptions ? "patients" : "customers"} one useful message:**\n\n${pb.customerTipTopics.slice(0, 4).map((t) => `- ${t}`).join("\n")}\n\nDraft and send it from **Customers**. NexoraLabsAI writes it, you review it, and it goes to each person's private link or WhatsApp.`;
  }
  return `**Trends to act on in ${industryPhrase(w.industry)}:**\n\n${pb.trends.slice(0, 4).map((t, i) => `${i + 1}. **${t.title}**: ${t.why} *Do this:* ${t.action}`).join("\n")}\n\nConnect an AI provider in Settings, and a web search key on the server (see CONFIGURATION.md), for live, cited answers.`;
}
