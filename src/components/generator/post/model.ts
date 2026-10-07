/**
 * Client-side view helpers for generation jobs: plain-language stage names (the UI never shows
 * pipeline jargon), typed access to stage outputs, and version chains.
 */
import {
  assetSelectionSchema,
  compositionSchema,
  imageGenerationSchema,
  qualityReportSchema,
  scriptSchemaFor,
  type AssetSelection,
  type CompositionOutput,
  type ImageGenerationOutput,
  type PostScript,
  type QualityReport,
  type VideoScript,
} from "@/lib/pipeline/schemas";
import type { ContentGeneration, GenerationFormat, GenerationStage } from "@/lib/types";

type StageLabel = { doing: string; done: string; skipped?: string };

/** What each stage is doing, in words a shop owner would use. */
export const STAGE_LABELS: Record<GenerationStage, StageLabel> = {
  script: { doing: "Writing the words", done: "Words written" },
  storyboard: { doing: "Planning the design", done: "Design planned" },
  asset_selection: { doing: "Choosing a photo", done: "Photo chosen" },
  image_generation: { doing: "Creating the picture", done: "Picture created", skipped: "Using your own photo" },
  composition: { doing: "Adding your brand colours and logo", done: "Branded" },
  quality_check: { doing: "Checking spelling and quality", done: "Checked" },
};

const VIDEO_STAGE_LABELS: Record<GenerationStage, StageLabel> = {
  script: { doing: "Writing the lines", done: "Lines written" },
  storyboard: { doing: "Planning the scenes", done: "Scenes planned" },
  asset_selection: { doing: "Choosing photos", done: "Photos chosen" },
  image_generation: { doing: "Creating the pictures", done: "Pictures created", skipped: "Using your own photos" },
  composition: { doing: "Animating the video in your brand", done: "Video made" },
  quality_check: { doing: "Checking spelling, timing and quality", done: "Checked" },
};

export const stageLabels = (format: GenerationFormat) => (format === "video" ? VIDEO_STAGE_LABELS : STAGE_LABELS);
export const isVideo = (g: Pick<ContentGeneration, "format">) => g.format === "video";
/** What the output is called in the UI. */
export const outputNoun = (g: Pick<ContentGeneration, "format">) => (isVideo(g) ? "video" : "post");

const parse = <T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }, value: unknown): T | null => {
  const r = schema.safeParse(value);
  return r.success ? r.data : null;
};

/** The script; a video's includes its scene lines (`beats`). */
export const scriptOf = (g: ContentGeneration): (PostScript & Partial<Pick<VideoScript, "beats">>) | null => parse(scriptSchemaFor(g.format), g.stages.script?.output);
export const compositionOf = (g: ContentGeneration): CompositionOutput | null => parse(compositionSchema, g.stages.composition?.output);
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

/** Why a placeholder background was used, in plain words; null when every picture is real. */
export function placeholderNote(g: ContentGeneration): string | null {
  const placeholders = imagesOf(g)?.scenes.filter((s) => s.source === "generated" && s.mock) ?? [];
  if (!placeholders.length) return null;
  const what = isVideo(g)
    ? `${placeholders.length > 1 ? "Some scenes use" : "One scene uses"} a simple placeholder background`
    : "The background is a simple placeholder";
  return placeholders.some((s) => s.fallbackReason)
    ? `${what} because the picture service didn't answer this time. Try a different picture, or choose one of your own photos.`
    : `${what} because AI pictures aren't switched on yet. Choose one of your own photos for a better ${outputNoun(g)}.`;
}

/** Download name: the topic, the version, and the extension of what was made (JPEG post, MP4 video). */
export const postFileName = (g: ContentGeneration) =>
  `${g.input.topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || outputNoun(g)}${g.version > 1 ? `-v${g.version}` : ""}.${isVideo(g) ? "mp4" : "jpg"}`;

/** One-tap topic ideas from the business profile and recent posts (nothing industry-hard-coded). */
export function topicSuggestions(brand: { services: string[]; usp: string }, recentTopics: string[], limit = 5): string[] {
  const out = [
    ...brand.services.slice(0, 3),
    ...(brand.usp.trim() ? ["What makes us different"] : []),
    ...recentTopics,
  ];
  return [...new Set(out.map((t) => t.trim()).filter((t) => t.length >= 3 && t.length <= 80))].slice(0, limit);
}
