import { ideaRules } from "./discover-trends";
import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { SYSTEM_PERSONA, summarizeContext, type WorkspaceContext } from "../context";
import { trendMatchSchema, type TrendMatch } from "../schemas";
import { FEATURES } from "@/lib/features";
import { tokens } from "@/lib/trends/normalise";
import { isObviouslyUnsafe } from "@/lib/trends/safety";
import { workspaceVocabulary } from "@/lib/trends/topics";
import { trendTextInstruction, wantsHinglish } from "@/lib/workspace/language";
import type { Platform } from "@/lib/types";

/** A trend signal as shown to the model; `id` is a short prompt-local id. */
export interface TrendCandidate {
  id: string;
  title: string;
  kind: "topic" | "news" | "seasonal" | "demand" | "local";
  /** e.g. "10000+ searches", "festival on 2026-10-20" */
  detail: string;
  headlines: string[];
}

/**
 * Score live trend candidates for one business: relevance (0-100), brand safety, and three
 * content ideas each. One call per workspace per match run.
 */
export async function matchTrends(ctx: WorkspaceContext, candidates: TrendCandidate[], overrides?: AIRequestOverrides, opts: { hinglish?: boolean } = {}) {
  const hinglish = opts.hinglish ?? FEATURES.hinglishIdeas;
  return runAITask<TrendMatch>({
    task: "matchTrends",
    tier: "fast",
    schema: trendMatchSchema,
    overrides,
    temperature: 0.4,
    // The Hinglish copy roughly doubles the text per match.
    maxTokens: hinglish ? 7000 : 4000,
    messages: [
      { role: "system", content: SYSTEM_PERSONA },
      {
        role: "user",
        content: `These are things trending right now. Decide which ones THIS business can post about naturally, and propose content for those.

Candidate kinds: "topic" = a search or video trending nationally right now (usually sports, entertainment or politics, so most are unrelated); "news" = an industry headline or a community discussion (the detail names the source); "demand" = something people nearby search for repeatedly, not a spike. Treat demand as evidence of what customers want to know and build educational or local-service posts from it; "seasonal" = a festival or holiday ahead; "local" = the weather or air quality in the business's city right now (heat, rain, AQI): useful for practical, caring posts when the business has a real link to it (skin and heat, asthma and air, food and rain).

For each candidate this business can use return {id, relevance, safe, safetyReason?, name, angle, contentIdeas, hashtags, platforms}:
- relevance 0-100: how naturally the business's audience would accept a post from this business about it. 80+ = direct link to its services or local community; 50-79 = credible angle (seasonal habit, audience interest, light-hearted moment); below 50 = forced. Most news about unrelated sports, celebrities or other cities is below 50.
- safe=false for tragedies, deaths, accidents, disasters, crime, violence, war, terrorism, communal or religious conflict, partisan politics or elections, legal disputes, health scares that would exploit fear, and anything mocking a person or group. When unsure, safe=false. Explain in safetyReason.
- name: short display name (max 6 words).
- angle: one sentence — the link between the trend and the business, and why post now.
- contentIdeas: 3 specific post ideas for this business (empty when relevance < 50 or unsafe). Never claim endorsement by a person or brand in the trend.
- hashtags: up to 5, without spaces. platforms: best of instagram|facebook|youtube|linkedin.${hinglish ? HINGLISH_RULE : ""}

Return JSON {matches:[...]} with entries only for candidates with relevance 50 or more that are safe, best first, at most 15. Leave the others out.

CANDIDATES:
${candidates.map((c) => `- ${c.id}: ${c.title} (${c.kind}; ${c.detail})${c.headlines.length ? ` — headlines: ${c.headlines.slice(0, 2).join(" | ")}` : ""}`).join("\n")}

BUSINESS:
${summarizeContext(ctx)}
Services: ${ctx.workspace.brand.services.join(", ") || "n/a"}. Audience: ${ctx.workspace.brand.targetAudience || "n/a"}. Location: ${ctx.workspace.location}.${ideaRules(ctx)}${trendTextInstruction(ctx.workspace.brand.language, ctx.workspace.details.customerLanguages)}`,
      },
    ],
    mock: () => ({ matches: candidates.map((c) => mockMatch(c, ctx, hinglish)) }),
  });
}

/** Added to the prompt when ideas are also wanted in Hinglish. name, angle and contentIdeas stay in English. */
const HINGLISH_RULE = `
- hinglish: {name, angle, contentIdeas} — the same name, angle and contentIdeas (same order, same count) in Hinglish: everyday spoken Hindi written in Roman (Latin) letters, the way local customers type on WhatsApp. Keep the English words people really say (clinic, doctor, tips, offer, appointment). No Devanagari. Keep the names of the business, people, places and festivals unchanged. The fields outside hinglish stay in English.`;

/** Offline heuristic: vocabulary overlap for relevance, the keyword prefilter for safety. */
function mockMatch(c: TrendCandidate, ctx: WorkspaceContext, withHinglishCopy = false): TrendMatch["matches"][number] {
  const vocab = new Set(tokens(workspaceVocabulary(ctx.workspace)).filter((t) => t.length > 3));
  const overlap = tokens([c.title, ...c.headlines].join(" ")).some((t) => vocab.has(t));
  const relevance = overlap ? 75 : c.kind === "seasonal" ? 60 : 15;
  const safe = !isObviouslyUnsafe(c.title, ...c.headlines);
  const brand = ctx.workspace.name;
  const city = ctx.workspace.location.split(",")[0];
  const hinglish = wantsHinglish(ctx.workspace.brand.language, ctx.workspace.details.customerLanguages);
  const platforms: Platform[] = ctx.workspace.platforms.length ? ctx.workspace.platforms.slice(0, 2) : ["instagram"];
  return {
    id: c.id,
    relevance,
    safe,
    safetyReason: safe ? undefined : "Matches the sensitive-topic keyword list.",
    name: c.title.split(/\s+/).slice(0, 6).join(" "),
    angle: hinglish
      ? c.kind === "seasonal"
        ? `${c.title} aane wala hai — ${brand} ke liye ${city} ke logon se judne ka sahi mauka.`
        : `Log abhi "${c.title}" search kar rahe hain; ${brand} apni expert salah de sakta hai.`
      : c.kind === "seasonal"
        ? `${c.title} is coming up — a timely moment for ${brand} to connect with ${city}.`
        : `People are searching for "${c.title}" right now; ${brand} can add its expert take.`,
    contentIdeas:
      relevance >= 50 && safe
        ? hinglish
          ? [`${c.title}: ${brand} aapko kya batana chahta hai`, `${c.title} — hamari team ke 3 aasaan tips`, `${city} mein log ${c.title} ke liye kaise taiyaar ho rahe hain`]
          : [`${c.title}: what ${brand} wants you to know`, `${c.title} — 3 quick tips from our team`, `How ${city} is getting ready for ${c.title}`]
        : [],
    hinglish:
      withHinglishCopy && relevance >= 50 && safe
        ? {
            name: c.title.split(/\s+/).slice(0, 6).join(" "),
            angle: c.kind === "seasonal" ? `${c.title} aane wala hai — ${brand} ke liye ${city} ke logon se judne ka sahi mauka.` : `Log abhi "${c.title}" search kar rahe hain; ${brand} apni expert salah de sakta hai.`,
            contentIdeas: [`${c.title}: ${brand} aapko kya batana chahta hai`, `${c.title} — hamari team ke 3 aasan tips`, `${city} ${c.title} ki taiyari kaise kar raha hai`],
          }
        : undefined,
    hashtags: [tokens(c.title).join("").slice(0, 30), tokens(city).join("")].filter(Boolean),
    platforms,
  };
}
