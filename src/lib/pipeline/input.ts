import { z } from "zod";
import { GENERATION_STAGES, PLATFORMS, TONES } from "@/lib/types";

const trendSchema = z.object({
  title: z.string().trim().min(2).max(240),
  angle: z.string().trim().min(3).max(300),
  hook: z.string().trim().min(2).max(160),
  localConnection: z.string().trim().max(300).default(""),
  format: z.enum(["meme", "reel", "carousel", "image", "story"]).default("image"),
  formatNotes: z.string().trim().max(300).optional(),
  visualIdea: z.string().trim().min(3).max(400),
  hashtags: z.array(z.string().trim().min(2).max(40)).max(15).default([]),
  sources: z.array(z.string().trim().max(40)).max(10).default([]),
  url: z.string().url().max(1000).optional(),
  tone: z.enum(["solemn"]).optional(),
});

/** Request body for creating a generation (validated at the API boundary). */
export const generationInputSchema = z.object({
  topic: z.string().trim().min(3, "Describe the topic in a few words").max(200),
  platform: z.enum(PLATFORMS).default("instagram"),
  tone: z.enum(TONES).optional(),
  notes: z.string().trim().max(500).optional(),
  assetIds: z.array(z.string().min(1)).max(4).optional(),
  trend: trendSchema.optional(),
});

export const regenerateSchema = z.object({
  fromStage: z.enum(GENERATION_STAGES),
  /** What to change, passed to the first re-run stage. */
  feedback: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(500).optional(),
  assetIds: z.array(z.string().min(1)).max(4).optional(),
});
