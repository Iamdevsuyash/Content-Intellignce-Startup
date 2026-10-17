import type { AIRequestOverrides } from "../config";
import { runAITask } from "../client";
import { systemPersona, summarizeContext, type WorkspaceContext } from "../context";
import { optimizedContentSchema, type OptimizedContent } from "../schemas";
import { scoreHook } from "@/lib/scoring/performance-score";
import type { z } from "zod";
import type { optimizeInputSchema } from "../schemas";

export async function optimizeContent(ctx: WorkspaceContext, input: z.infer<typeof optimizeInputSchema>, overrides?: AIRequestOverrides) {
  return runAITask<OptimizedContent>({
    task: "optimizeContent",
    schema: optimizedContentSchema,
    overrides,
    temperature: 0.7,
    messages: [
      { role: "system", content: systemPersona(ctx.workspace) },
      {
        role: "user",
        content: `Rewrite this ${input.platform} content to maximise ${input.goal}. Keep the meaning, sharpen the hook, add structure and a CTA. Return JSON {optimized, changes:[{what,why}], hookOptions:[3], hashtags:[8-10 without #], scoreBefore:0-100, scoreAfter:0-100}.\n\nCONTENT:\n${input.content}\n\nACCOUNT CONTEXT:\n${summarizeContext(ctx)}`,
      },
    ],
    mock: () => {
      const before = scoreHook(input.content).score;
      const firstLine = input.content.split("\n")[0].trim();
      const body = input.content.split("\n").slice(1).join("\n").trim();
      const hook = /\?$/.test(firstLine) ? firstLine : `${firstLine.replace(/[.!]+$/, "")} — here's what most people miss.`;
      const goalCta = {
        reach: "Share this with someone who needs it. 🔁",
        engagement: "Which one surprised you? Tell us in the comments. 👇",
        saves: "Save this — you'll want it later. 🔖",
        conversions: `Book your consultation at ${ctx.workspace.name} — link in bio. 📅`,
      }[input.goal];
      const optimized = `${hook}\n\n${body || "Here's the simple version:\n1. What's happening\n2. Why it matters\n3. What to do today"}\n\n${goalCta}`;
      return {
        optimized,
        changes: [
          { what: "Rewrote the opening line as a curiosity hook", why: "The first line decides 80% of watch-through; the original stated the topic without tension" },
          { what: "Broke the body into numbered steps", why: "Scannable structure lifts saves and completion on carousels and captions" },
          { what: `Added a ${input.goal}-focused CTA`, why: "Explicit asks outperform implicit ones by 15–25% on this account" },
        ],
        hookOptions: [hook, `3 things nobody tells you about ${firstLine.toLowerCase().replace(/[.!?]+$/, "")}`, `Stop scrolling if ${firstLine.toLowerCase().replace(/[.!?]+$/, "")} applies to you.`],
        hashtags: ["dentaltips", "oralhealth", "varanasi", "dentistvaranasi", "smilecare", "healthyteeth", "explained", "reels"],
        scoreBefore: before,
        scoreAfter: Math.min(97, before + 22),
      };
    },
  });
}
