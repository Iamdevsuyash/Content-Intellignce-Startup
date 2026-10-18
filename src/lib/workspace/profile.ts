import { z } from "zod";
import { isSpeechVoice } from "@/lib/ai/speech/voices";
import { BRAND_FONTS, INDUSTRIES, TONES, type Industry, type WorkspaceUpdate } from "@/lib/types";

const HEX = /^#[0-9a-f]{6}$/i;

/** Splits a textarea into trimmed, non-empty entries (one per line or comma-separated). */
const list = (max: number) =>
  z
    .string()
    .default("")
    .transform((v) =>
      v
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().max(120)).max(max));

/** Validates the Settings → Business & brand form. Shared by the server action and tests. */
export const workspaceProfileSchema = z.object({
  name: z.string().trim().min(1, "Business name is required").max(120),
  handle: z.string().trim().max(60).default(""),
  industry: z.enum(INDUSTRIES.map((i) => i.value) as [Industry, ...Industry[]]),
  location: z.string().trim().min(1, "Location is required").max(120),
  description: z.string().trim().min(1, "Description is required").max(1000),
  services: list(20),
  targetAudience: z.string().trim().max(500).default(""),
  usp: z.string().trim().max(500).default(""),
  goals: list(10),
  tone: z.enum(TONES),
  /** A name from SPEECH_VOICES; empty = choose by tone. */
  voice: z
    .string()
    .trim()
    .default("")
    .refine((v) => v === "" || isSpeechVoice(v), "Choose a voice from the list"),
  musicEnabled: z.boolean().default(false),
  language: z.string().trim().min(1).max(40).default("English"),
  colors: z.array(z.string().regex(HEX, "Colours must be hex values like #0f766e")).max(5),
  headingFont: z.enum(BRAND_FONTS),
  bodyFont: z.enum(BRAND_FONTS),
  guidelines: z.string().trim().max(2000).default(""),
  /** Absent = leave unchanged; empty = remove the logo. Ownership is checked by the action. */
  logoAssetId: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
});

export type WorkspaceProfileValues = z.infer<typeof workspaceProfileSchema>;

export function parseWorkspaceProfileForm(formData: FormData) {
  const text = (key: string) => {
    const v = formData.get(key);
    return typeof v === "string" ? v : undefined;
  };
  return workspaceProfileSchema.safeParse({
    name: text("name"),
    handle: text("handle"),
    industry: text("industry"),
    location: text("location"),
    description: text("description"),
    services: text("services"),
    targetAudience: text("targetAudience"),
    usp: text("usp"),
    goals: text("goals"),
    tone: text("tone"),
    voice: text("voice"),
    // A checkbox posts only when ticked.
    musicEnabled: formData.has("musicEnabled"),
    language: text("language"),
    colors: formData.getAll("colors").filter((v): v is string => typeof v === "string" && v !== ""),
    headingFont: text("headingFont"),
    bodyFont: text("bodyFont"),
    guidelines: text("guidelines"),
    logoAssetId: text("logoAssetId"),
  });
}

export function profileToWorkspaceUpdate(v: WorkspaceProfileValues): WorkspaceUpdate {
  const handle = v.handle.replace(/^@*/, "");
  return {
    name: v.name,
    handle: handle ? `@${handle}` : undefined,
    industry: v.industry,
    location: v.location,
    description: v.description,
    brand: {
      services: v.services,
      targetAudience: v.targetAudience,
      usp: v.usp,
      goals: v.goals,
      tone: v.tone,
      voice: v.voice,
      musicEnabled: v.musicEnabled,
      language: v.language,
      colors: v.colors.map((c) => c.toLowerCase()),
      headingFont: v.headingFont,
      bodyFont: v.bodyFont,
      guidelines: v.guidelines,
      ...(v.logoAssetId !== undefined ? { logoAssetId: v.logoAssetId } : {}),
    },
  };
}
