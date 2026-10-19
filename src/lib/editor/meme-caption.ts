/**
 * The caption for a meme image post, written by the generator's own script stage (`runScriptStage`) and checked
 * with its language and advertising-rule checks, so the editor has no second writer. `runGeneration` and the full
 * quality-check stage are not used: they need a composed post, and here the card already exists. Without an AI key
 * the stage's deterministic mock writes it. Server-only.
 */
import "server-only";
import { loadWorkspaceContext } from "@/lib/ai/context";
import { languageComplianceChecks, runScriptStage } from "@/lib/pipeline";
import type { GenerationInput } from "@/lib/types";
import { MEME_CAPTION_MAX, composeMeme, memeById, type MemeCaption, type MemeRequest } from "./meme-templates";
import { MemeError } from "./meme-service";
import { businessOf } from "./overlay-service";

/** The caption with its hashtags, or null when the card is not complete. Findings the owner should read come back as `warnings`; they never block the post. */
export async function writeMemeCaption(workspaceId: string, input: MemeRequest): Promise<MemeCaption | null> {
  const template = memeById(input.templateId);
  if (!template) throw new MemeError("Unknown meme card.", 400);
  const ctx = await loadWorkspaceContext(workspaceId);
  if (!composeMeme(template.id, input.fields, businessOf(ctx.workspace))) return null;

  const typed = template.fields.map((fd) => input.fields[fd.key]?.trim()).filter(Boolean).join(" / ");
  const request: GenerationInput = {
    topic: typed,
    platform: "instagram",
    notes: "This caption goes under a meme image post. Match the meme's light tone, add the business's call to action, and do not explain the joke.",
  };
  const attempt = async (feedback?: string) => {
    const { data } = await runScriptStage(ctx, request, { feedback });
    const text = [data.caption.trim(), data.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ")].filter(Boolean).join("\n\n").slice(0, MEME_CAPTION_MAX);
    const warnings = languageComplianceChecks(ctx.workspace, [data.caption, ...data.hashtags]).filter((c) => c.status !== "pass");
    return { text, warnings };
  };

  // One retry, handing the findings back to the script stage as the generator does; keep whichever draft has fewer.
  const first = await attempt();
  if (!first.warnings.length) return { caption: first.text, warnings: [] };
  const second = await attempt(first.warnings.map((w) => w.detail).join(" "));
  const best = second.warnings.length < first.warnings.length ? second : first;
  return { caption: best.text, warnings: best.warnings.map((w) => w.detail) };
}
