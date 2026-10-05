/**
 * Client-side view helpers for generation jobs: plain-language stage names (the UI never shows
 * pipeline jargon), typed access to stage outputs, and version chains.
 */
import {
  assetSelectionSchema,
  imageGenerationSchema,
  postScriptSchema,
  qualityReportSchema,
  type AssetSelection,
  type ImageGenerationOutput,
  type PostScript,
  type QualityReport,
} from "@/lib/pipeline/schemas";
import type { ContentGeneration, GenerationStage } from "@/lib/types";

/** What each stage is doing, in words a shop owner would use. */
export const STAGE_LABELS: Record<GenerationStage, { doing: string; done: string; skipped?: string }> = {
  script: { doing: "Writing the words", done: "Words written" },
  storyboard: { doing: "Planning the design", done: "Design planned" },
  asset_selection: { doing: "Choosing a photo", done: "Photo chosen" },
  image_generation: { doing: "Creating the picture", done: "Picture created", skipped: "Using your own photo" },
  composition: { doing: "Adding your brand colours and logo", done: "Branded" },
  quality_check: { doing: "Checking spelling and quality", done: "Checked" },
};

const parse = <T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, value: unknown): T | null => {
  const r = schema.safeParse(value);
  return r.success ? r.data : null;
};

export const scriptOf = (g: ContentGeneration): PostScript | null => parse(postScriptSchema, g.stages.script?.output);
export const reportOf = (g: ContentGeneration): QualityReport | null => parse(qualityReportSchema, g.stages.quality_check?.output);
export const selectionOf = (g: ContentGeneration): AssetSelection | null => parse(assetSelectionSchema, g.stages.asset_selection?.output);
export const imagesOf = (g: ContentGeneration): ImageGenerationOutput | null => parse(imageGenerationSchema, g.stages.image_generation?.output);

/** First version of the chain `g` belongs to (walks `parentId` within the loaded list). */
export function rootOf(g: ContentGeneration, byId: Map<string, ContentGeneration>): ContentGeneration {
  let cur = g;
  const seen = new Set<string>();
  while (cur.parentId && byId.has(cur.parentId) && !seen.has(cur.id)) {
    seen.add(cur.id);
    cur = byId.get(cur.parentId)!;
  }
  return cur;
}

/** Group generations into posts: each post is one version chain, versions oldest first. */
export function groupVersions(list: ContentGeneration[]): ContentGeneration[][] {
  const byId = new Map(list.map((g) => [g.id, g]));
  const chains = new Map<string, ContentGeneration[]>();
  for (const g of list) {
    const root = rootOf(g, byId).id;
    chains.set(root, [...(chains.get(root) ?? []), g]);
  }
  return [...chains.values()]
    .map((c) => c.sort((a, b) => a.version - b.version || a.createdAt.localeCompare(b.createdAt)))
    .sort((a, b) => b.at(-1)!.createdAt.localeCompare(a.at(-1)!.createdAt));
}

/** True when the picture is the offline placeholder (no image AI configured, or it failed). */
export const usedPlaceholderImage = (g: ContentGeneration) => Boolean(imagesOf(g)?.scenes.some((s) => s.source === "generated" && s.mock));

export const postFileName = (g: ContentGeneration) =>
  `${g.input.topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "post"}${g.version > 1 ? `-v${g.version}` : ""}.png`;

/** One-tap topic ideas from the business profile and recent posts (nothing industry-hard-coded). */
export function topicSuggestions(brand: { services: string[]; usp: string }, recentTopics: string[], limit = 5): string[] {
  const out = [
    ...brand.services.slice(0, 3),
    ...(brand.usp.trim() ? ["What makes us different"] : []),
    ...recentTopics,
  ];
  return [...new Set(out.map((t) => t.trim()).filter((t) => t.length >= 3 && t.length <= 80))].slice(0, limit);
}
