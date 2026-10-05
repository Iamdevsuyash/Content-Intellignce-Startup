import { z } from "zod";
import { GENERATION_STAGES, PLATFORMS, TONES } from "@/lib/types";

/** Request body for creating a generation (validated at the API boundary). */
export const generationInputSchema = z.object({
  topic: z.string().trim().min(3, "Describe the topic in a few words").max(200),
  platform: z.enum(PLATFORMS).default("instagram"),
  tone: z.enum(TONES).optional(),
  notes: z.string().trim().max(500).optional(),
  assetIds: z.array(z.string().min(1)).max(4).optional(),
});

export const regenerateSchema = z.object({
  fromStage: z.enum(GENERATION_STAGES),
  /** What to change, passed to the first re-run stage. */
  feedback: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(500).optional(),
  assetIds: z.array(z.string().min(1)).max(4).optional(),
});
