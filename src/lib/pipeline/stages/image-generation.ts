/**
 * `image_generation` stage — draw a background for every scene that asset selection could not
 * fill with a business upload. Images are generated at the template's image-slot size and stored
 * under the generation's folder, so composition can be re-run without paying for them again.
 *
 * Each generated image is checked by a vision model (`image-review.ts`) for stray lettering,
 * malformed people or objects and fit with the planned scene. A rejected image is redrawn, at most
 * `MAX_IMAGE_ATTEMPTS` times, and the best one is kept with its review.
 *
 * Scenes (several in a video) are drawn `SCENE_CONCURRENCY` at a time.
 */
import type { AIRequestOverrides } from "@/lib/ai/config";
import { generateImage, type GeneratedImage } from "@/lib/ai/image";
import { FILE_EXTENSIONS } from "@/lib/assets/upload";
import { getStorage } from "@/lib/storage";
import type { GenerationInput, Workspace } from "@/lib/types";
import {
  TEMPLATE_IMAGE_SLOTS,
  imageGenerationSchema,
  type AssetSelection,
  type ImageGenerationOutput,
  type ImageReview,
  type SceneImage,
  type Storyboard,
} from "../schemas";
import { reviewGeneratedImage, type ImageReviewResult } from "./image-review";

/** Images drawn per scene before the best one is kept anyway (each costs a generation and a review). */
export const MAX_IMAGE_ATTEMPTS = 3;
/**
 * Scenes drawn at once. Cloudflare takes ~25–30 s per image whatever its size (queueing, not
 * pixels) and four parallel requests finish in ~35 s, so a video's scenes are drawn together.
 */
export const SCENE_CONCURRENCY = 4;

export interface ImageGenerationStageInput {
  workspace: Workspace;
  input: GenerationInput;
  generationId: string;
  storyboard: Storyboard;
  selection: AssetSelection;
  overrides?: AIRequestOverrides;
}

/** Storage folder for a generation's files. */
export function generationFolder(workspaceId: string, generationId: string) {
  return `${workspaceId}/generations/${generationId}`;
}

export async function runImageGenerationStage({ workspace, input, generationId, storyboard, selection, overrides }: ImageGenerationStageInput): Promise<ImageGenerationOutput> {
  const scenes = await mapWithConcurrency(storyboard.scenes, SCENE_CONCURRENCY, async (scene): Promise<SceneImage> => {
    const choice = selection.scenes.find((c) => c.sceneId === scene.id);
    if (choice?.source === "asset" && choice.assetId) {
      return { sceneId: scene.id, source: "asset", assetId: choice.assetId, storagePath: null, mimeType: null, width: null, height: null, provider: null, model: null, mock: false, costUsd: 0, attempts: 1 };
    }

    const slot = TEMPLATE_IMAGE_SLOTS[scene.template];
    let prompt = scene.visual.backgroundPrompt;
    let best: { image: GeneratedImage; review: ImageReviewResult["review"] } | null = null;
    let costUsd = 0;
    let attempts = 0;

    while (attempts < MAX_IMAGE_ATTEMPTS) {
      attempts++;
      const image = await generateImage({ prompt, width: slot.width, height: slot.height, palette: workspace.brand.colors, task: "pipeline.image_generation" });
      costUsd += image.costUsd ?? 0;
      // A placeholder is not worth reviewing or redrawing.
      if (image.mock) {
        best = { image, review: null };
        break;
      }
      const checked = await reviewGeneratedImage({ bytes: image.bytes, scene, workspace, topic: input.topic, overrides });
      costUsd += checked.costUsd;
      if (!best || rank(checked.review) > rank(best.review)) best = { image, review: checked.review };
      // Unreviewed (no vision model) or good enough: keep it.
      if (!checked.review || checked.review.passed) break;
      prompt = retryPrompt(scene.visual.backgroundPrompt, checked.review);
    }

    const { image, review } = best!;
    const storagePath = `${generationFolder(workspace.id, generationId)}/${scene.id}-${Date.now()}.${FILE_EXTENSIONS[image.mimeType]}`;
    const storage = await getStorage();
    await storage.put(storagePath, image.bytes, image.mimeType);

    return {
      sceneId: scene.id,
      source: "generated",
      assetId: null,
      storagePath,
      mimeType: image.mimeType,
      width: image.width,
      height: image.height,
      provider: image.provider,
      model: image.model,
      mock: image.mock,
      ...(image.fallbackReason ? { fallbackReason: image.fallbackReason } : {}),
      costUsd,
      attempts,
      ...(review ? { review } : {}),
    };
  });

  return imageGenerationSchema.parse({ scenes });
}

/** `fn` over `items`, at most `limit` at a time, results in input order. */
async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Higher is better: a passing image first, then fewer defects, then fit. Unreviewed ranks lowest. */
function rank(review: ImageReviewResult["review"]) {
  if (!review) return 0;
  return (review.passed ? 100 : 0) + (review.visibleText ? 0 : 20) + (review.distortions ? 0 : 10) + review.fit;
}

/**
 * The prompt for the next attempt. Diffusion models draw what a prompt names, including in
 * "no text" phrasing, so fixes are added as positive descriptions.
 */
export function retryPrompt(prompt: string, review: ImageReview): string {
  const extra: string[] = [];
  if (review.visibleText) extra.push("Plain, unmarked surfaces throughout.");
  if (review.distortions) extra.push("Natural, anatomically correct people with relaxed, well-formed hands.");
  return [prompt, ...extra].join(" ");
}
