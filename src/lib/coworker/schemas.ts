import { z } from "zod";

const s = (max: number) => z.string().trim().min(2).max(max);
const priority = z.enum(["high", "medium", "low"]).catch("medium");

/** Content of a co-worker brief (`CoworkerBrief.content`). */
export const coworkerBriefContentSchema = z.object({
  /** Two or three sentences: where the business stands and the single most important move. */
  summary: s(600),
  trends: z
    .array(
      z.object({
        title: s(120),
        why: s(300),
        action: s(300),
        horizon: z.enum(["now", "next-3-months", "seasonal"]).catch("now"),
        /** Index into the brief's sources, when the trend came from the web. */
        sourceIndex: z.number().int().min(0).nullable().catch(null).default(null),
      }),
    )
    .min(2)
    .max(8),
  /** Pre-packed products worth stocking or selling. */
  products: z
    .array(z.object({ name: s(120), category: s(60), why: s(300) }))
    .min(1)
    .max(10),
  /** Competitive moves, most important first. */
  moves: z
    .array(z.object({ area: s(80), action: s(400), priority }))
    .min(3)
    .max(12),
  weeklyPlan: z
    .array(z.object({ day: s(20), task: s(240) }))
    .min(3)
    .max(7),
  /** Topics the Generator can turn into posts. */
  contentIdeas: z.array(s(140)).min(3).max(8),
  /** Tips the business could send its customers or patients. */
  customerTipIdeas: z.array(s(140)).max(8).default([]),
});
export type CoworkerBriefContent = z.infer<typeof coworkerBriefContentSchema>;

export const coworkerChatSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) }))
    .min(1)
    .max(30),
  /** Search the web for this question (when a provider is configured). */
  web: z.boolean().optional(),
});
export type CoworkerChatInput = z.infer<typeof coworkerChatSchema>;
