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

const PLACEHOLDER_KEYS = {
  off: { post: "post.result.placeholderOffPost", video: "post.result.placeholderOffVideo" },
  fallback: { post: "post.result.placeholderFallbackPost", video: "post.result.placeholderFallbackVideo" },
} as const satisfies Record<string, Record<"post" | "video", MessageKey>>;

/**
 * Why a placeholder background was used, in plain words; null when every picture is real.
 * `suggestPhotos` is true when the fix is the business's own photos (AI pictures are off), not a retry.
 */
export function placeholderNote(g: ContentGeneration, t: TFunction): { text: string; suggestPhotos: boolean } | null {
  const placeholders = imagesOf(g)?.scenes.filter((s) => s.source === "generated" && s.mock) ?? [];
  if (!placeholders.length) return null;
  const fellBack = placeholders.some((s) => s.fallbackReason);
  return { text: t(PLACEHOLDER_KEYS[fellBack ? "fallback" : "off"][isVideo(g) ? "video" : "post"]), suggestPhotos: !fellBack };
}

const stageDone = (g: Pick<ContentGeneration, "stages">, stage: GenerationStage) => {
  const status = g.stages[stage]?.status;
  return status === "completed" || status === "skipped";
};

/** The stage a running job is on: the one marked running, else the first not yet finished. */
export function currentStageOf(g: Pick<ContentGeneration, "stages">): GenerationStage {
  return (
    GENERATION_STAGES.find((s) => g.stages[s]?.status === "running") ??
    GENERATION_STAGES.find((s) => !stageDone(g, s)) ??
    GENERATION_STAGES[GENERATION_STAGES.length - 1]
  );
}

/**
 * How far along a job is, as a percentage for a progress bar. Finished stages count in full and the
 * running one counts half, so it moves steadily and never claims to be done before the job is.
 */
export function progressPercent(g: Pick<ContentGeneration, "status" | "stages">): number {
  const total = GENERATION_STAGES.length;
  const finished = GENERATION_STAGES.filter((s) => stageDone(g, s)).length;
  const running = GENERATION_STAGES.some((s) => g.stages[s]?.status === "running") ? 0.5 : 0;
  const percent = Math.round(((finished + running) / total) * 100);
  return Math.min(95, Math.max(g.status === "queued" ? 4 : 8, percent));
}

export interface IdeaChip {
  id: string;
  label: string;
  /** What the topic box is filled with. */
  fill: string;
  /** `starter` is the start of a sentence the owner completes; `topic` is ready to create. */
  kind: "starter" | "topic";
  /** What the chip is for, shown on hover. */
  hint?: string;
}

/**
 * The single row of tap-to-fill ideas under the topic box, for an owner staring at a blank page:
 * what is timely first, then the business's own services, then the kinds of post. Duplicates are
 * dropped and the row is capped, so it never grows into a wall of chips.
 */
export function ideaChips({
  seasonal,
  suggestions,
  postTypes,
  limit = 6,
}: {
  seasonal: string[];
  suggestions: string[];
  postTypes: { id: string; label: string; starter: string; hint?: string }[];
  limit?: number;
}): IdeaChip[] {
  const chips: IdeaChip[] = [];
  const seen = new Set<string>();
  const add = (chip: IdeaChip) => {
    const key = chip.fill.trim().toLowerCase();
    if (chips.length >= limit || !key || seen.has(key)) return;
    seen.add(key);
    chips.push(chip);
  };
  seasonal.slice(0, 2).forEach((s) => add({ id: `season:${s}`, label: s, fill: s, kind: "topic" }));
  suggestions.slice(0, 2).forEach((s) => add({ id: `idea:${s}`, label: s, fill: s, kind: "topic" }));
  postTypes.forEach((p) => add({ id: `type:${p.id}`, label: p.label, fill: p.starter, kind: "starter", hint: p.hint }));
  return chips;
}

/** Download name: the topic, the version, and the extension of what was made (JPEG post, MP4 video). */
export const postFileName = (g: ContentGeneration) =>
  `${g.input.topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || outputNoun(g)}${g.version > 1 ? `-v${g.version}` : ""}.${isVideo(g) ? "mp4" : "jpg"}`;

/**
 * One-tap topic ideas from the business profile and recent posts (nothing industry-hard-coded).
 * `uspLabel` is the "what makes us different" idea in the interface language.
 */
export function topicSuggestions(brand: { services: string[]; usp: string }, recentTopics: string[], limit = 5, uspLabel = "What makes us different"): string[] {
  const out = [
    ...brand.services.slice(0, 3),
    ...(brand.usp.trim() ? [uspLabel] : []),
    ...recentTopics,
  ];
  return [...new Set(out.map((t) => t.trim()).filter((t) => t.length >= 3 && t.length <= 80))].slice(0, limit);
}
