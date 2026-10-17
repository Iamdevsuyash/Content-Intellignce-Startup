import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { systemPersona, summarizeContext, type WorkspaceContext } from "../context";
import { predictionNarrativeSchema, type PredictInput, type PredictionNarrative } from "../schemas";
import { computePerformanceScore, type ScoreResult } from "@/lib/scoring/performance-score";
import type { ContentCategory, ContentFormat, Platform } from "@/lib/types";

export interface Prediction {
  score: ScoreResult;
  narrative: PredictionNarrative;
}

/**
 * Prediction = deterministic heuristic score (always computed, always explainable) + optional LLM
 * narrative that suggests an improved hook and concrete edits.
 */
export async function predictPerformance(ctx: WorkspaceContext, input: PredictInput, overrides?: AIRequestOverrides) {
  const score = computePerformanceScore({
    idea: input.idea,
    hook: input.hook,
    platform: input.platform as Platform,
    format: input.format as ContentFormat,
    category: input.category as ContentCategory | undefined,
    industry: ctx.workspace.industry,
    postingHour: input.postingHour,
    postingDay: input.postingDay,
    trends: ctx.trends,
    accountSignals: ctx.signals,
    calibration: ctx.calibration,
  });

  const narrative = await runAITask<PredictionNarrative>({
    task: "predictPerformance",
    schema: predictionNarrativeSchema,
    overrides,
    temperature: 0.6,
    messages: [
      { role: "system", content: systemPersona(ctx.workspace) },
      {
        role: "user",
        content: `A heuristic model scored this idea ${score.score}/100 (grade ${score.grade})${score.calibration ? `, after calibration against this account's own results (${score.calibration.delta >= 0 ? "+" : ""}${score.calibration.delta} points from the raw ${score.rawScore})` : ""}. Factor scores: ${score.factors.map((f) => `${f.label} ${f.score}`).join(", ")}. Expected reach ~${score.expectedReach.mid}, virality ${score.viralityProbability}%.\nIDEA: ${input.idea}\nHOOK: ${input.hook ?? "(none)"}\nPLATFORM/FORMAT: ${input.platform}/${input.format}\n\nReturn JSON {summary (2 sentences explaining the score in plain language), improvedHook (one rewritten hook under 12 words), improvements:[3-4 specific edits], risks:[1-2]}.\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
      },
    ],
    mock: () => ({
      summary: `This idea scores ${score.score}/100 (grade ${score.grade}). ${score.factors.filter((f) => f.score >= 75).map((f) => f.label).join(" and ") || "Format fit"} carry it, while ${score.factors.filter((f) => f.score < 60).map((f) => f.label.toLowerCase()).join(", ") || "nothing major"} ${score.factors.filter((f) => f.score < 60).length === 1 ? "holds" : "hold"} it back.`,
      improvedHook: improveHook(input.hook?.trim() || input.idea, ctx),
      improvements: score.improvements.length ? score.improvements : ["Add on-screen text in the first 2 seconds", "End with a question to drive comments", "Use 6–10 niche + local hashtags"],
      risks: [
        score.factors.find((f) => f.key === "competition")!.score < 45 ? "Saturated topic — without a local or personal angle it may blend in" : "Evergreen topics grow slowly without a trend hook",
        ...(input.format === "image" ? ["Static images reach 3× fewer people than reels on this account"] : []),
      ],
    }),
  });

  return { data: { score, narrative: narrative.data } as Prediction, meta: narrative.meta };
}

function improveHook(text: string, ctx: WorkspaceContext) {
  const first = text.split(/[.\n!?]/)[0].trim();
  const core = first.replace(/^(a|an|the|my|our)\s+/i, "").replace(/^(post|reel|video|carousel)\s+(about|on)\s+/i, "");
  const city = ctx.workspace.location.split(",")[0];
  const short = core.length > 60 ? core.slice(0, 57) + "…" : core;
  if (/^\d/.test(short)) return `${short} — a ${city} dentist explains`;
  return `3 things nobody tells you about ${short.toLowerCase()}`;
}
