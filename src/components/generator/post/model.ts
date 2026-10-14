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
import type { MessageKey, TFunction } from "@/lib/i18n";
import { GENERATION_STAGES, type ContentGeneration, type GenerationFormat, type GenerationStage } from "@/lib/types";

type StageLabel = { doing: string; done: string; skipped?: string };

/** What each stage is doing, in words a shop owner would use (from the catalog, so it follows the interface language). */
export function stageLabels(format: GenerationFormat, t: TFunction): Record<GenerationStage, StageLabel> {
  const base = format === "video" ? "post.videoStages" : "post.stages";
  const text = (stage: GenerationStage, part: "doing" | "done" | "skipped") => t(`${base}.${stage}.${part}` as MessageKey);
  return Object.fromEntries(
    GENERATION_STAGES.map((stage) => [
      stage,
      { doing: text(stage, "doing"), done: text(stage, "done"), ...(stage === "image_generation" ? { skipped: text(stage, "skipped") } : {}) },
    ]),
  ) as Record<GenerationStage, StageLabel>;
}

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
export function placeholderNote(g: ContentGeneration, t: TFunction): string | null {
  const placeholders = imagesOf(g)?.scenes.filter((s) => s.source === "generated" && s.mock) ?? [];
  if (!placeholders.length) return null;
  const what = isVideo(g)
    ? t(placeholders.length > 1 ? "post.result.placeholderSceneMany" : "post.result.placeholderSceneOne")
    : t("post.result.placeholderPost");
  return placeholders.some((s) => s.fallbackReason)
    ? t("post.result.placeholderFallback", { what })
    : t(isVideo(g) ? "post.result.placeholderOffVideo" : "post.result.placeholderOffPost", { what });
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
