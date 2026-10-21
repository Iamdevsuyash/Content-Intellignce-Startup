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
 *
 * A video that asked for a hero clip (`input.heroClip`) has its opening scene's picture animated by
 * the configured clip provider (`@/lib/ai/video`). The clip is optional: if it cannot be made the
 * scene keeps its picture and camera motion, and the reason is kept on the scene.
 */
import sharp from "sharp";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { generateImage, type GeneratedImage } from "@/lib/ai/image";
import { clipLicence, provideHeroClip, resolveVideoClipConfig } from "@/lib/ai/video";
import { errorMessage } from "@/lib/errors";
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
import { mapWithConcurrency } from "../concurrency";
import { reviewGeneratedImage, type ImageReviewResult } from "./image-review";

/** Images drawn per scene before the best one is kept anyway (each costs a generation and a review). */
export const MAX_IMAGE_ATTEMPTS = 3;
/**
 * Scenes drawn at once. Cloudflare takes ~25–30 s per image whatever its size (queueing, not
 * pixels) and four parallel requests finish in ~35 s, so a video's scenes are drawn together.
 */
export const SCENE_CONCURRENCY = 4;

/**
 * Speed-ups for a video on a host with a hard time limit (Vercel Hobby: 300 s). Both apply to videos
 * only (more than one scene) and are off unless set, so image posts and other installs are unchanged:
 * - `VIDEO_SCENE_CONCURRENCY`: scenes drawn at once (6 draws a whole video in one wave instead of two).
 * - `VIDEO_IMAGE_ATTEMPTS`: pictures drawn per scene before the best is kept (1 = never redraw; each
 *   redraw costs ~35 s plus a review).
 */
export function sceneSettings(sceneCount: number, env: Record<string, string | undefined> = process.env) {
  const whole = (v: string | undefined) => (v && /^\d+$/.test(v.trim()) && Number(v) > 0 ? Number(v) : null);
  const video = sceneCount > 1;
  return {
    concurrency: (video && whole(env.VIDEO_SCENE_CONCURRENCY)) || SCENE_CONCURRENCY,
    attempts: Math.min(MAX_IMAGE_ATTEMPTS, (video && whole(env.VIDEO_IMAGE_ATTEMPTS)) || MAX_IMAGE_ATTEMPTS),
  };
}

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
  const settings = sceneSettings(storyboard.scenes.length);
  const scenes = await mapWithConcurrency(storyboard.scenes, settings.concurrency, async (scene): Promise<SceneImage> => {
    const choice = selection.scenes.find((c) => c.sceneId === scene.id);
    if (choice?.source === "asset" && choice.assetId) {
      return { sceneId: scene.id, source: "asset", assetId: choice.assetId, storagePath: null, mimeType: null, width: null, height: null, provider: null, model: null, mock: false, costUsd: 0, attempts: 1 };
    }

    const slot = TEMPLATE_IMAGE_SLOTS[scene.template];
    let prompt = scene.visual.backgroundPrompt;
    let best: { image: GeneratedImage; review: ImageReviewResult["review"] } | null = null;
    let costUsd = 0;
    let attempts = 0;

    while (attempts < settings.attempts) {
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
    const folder = generationFolder(workspace.id, generationId);
    const storagePath = `${folder}/${scene.id}-${Date.now()}.${FILE_EXTENSIONS[image.mimeType]}`;
    const storage = await getStorage();
    await storage.put(storagePath, image.bytes, image.mimeType);

    // Only the opening scene is animated, and only from a real picture: a placeholder is not worth paying to move.
    const hero = input.heroClip && scene.id === storyboard.scenes[0].id ? await makeHeroClip({ scene, image, folder }) : null;
    if (hero && "clip" in hero) costUsd += hero.clip.costUsd;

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
      ...(hero && "clip" in hero ? { heroClip: hero.clip } : {}),
      ...(hero && "error" in hero ? { heroClipError: hero.error } : {}),
    };
  });

  return imageGenerationSchema.parse({ scenes });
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

type HeroClip = NonNullable<SceneImage["heroClip"]>;

/** Animate the opening scene's picture and keep the clip next to it; a failure is reported, not thrown. */
async function makeHeroClip({ scene, image, folder }: { scene: Storyboard["scenes"][number]; image: GeneratedImage; folder: string }): Promise<{ clip: HeroClip } | { error: string } | null> {
  const cfg = resolveVideoClipConfig();
  if (!cfg) return { error: "AI clips are not set up on this server." };
  if (image.mock && cfg.provider !== "mock") return { error: "The picture is a placeholder, so it was not animated." };
  try {
    const clip = await provideHeroClip(
      {
        image: image.mimeType === "image/webp" ? { bytes: await sharp(image.bytes).jpeg({ quality: 92 }).toBuffer(), mimeType: "image/jpeg" } : { bytes: image.bytes, mimeType: image.mimeType },
        motion: `${scene.visual.description}. ${CAMERA_WORDS[scene.motion ?? "zoom-in"]}`,
        durationSec: scene.durationSec ?? 4,
        aspect: "9:16",
      },
      cfg,
    );
    const storagePath = `${folder}/${scene.id}-clip-${Date.now()}.mp4`;
    await (await getStorage()).put(storagePath, clip.bytes, clip.mimeType);
    return { clip: { storagePath, durationSec: clip.durationSec, provider: clip.provider, model: clip.model, mock: clip.provider === "mock", costUsd: clip.costUsd, licence: clipLicence(clip.provider) } };
  } catch (err) {
    const reason = errorMessage(err);
    console.warn(`[sitare/video-clip] hero clip skipped: ${reason}`);
    return { error: reason };
  }
}

const CAMERA_WORDS: Record<NonNullable<Storyboard["scenes"][number]["motion"]>, string> = {
  "zoom-in": "The camera pushes in slowly.",
  "zoom-out": "The camera pulls back slowly.",
  "pan-left": "The camera pans slowly to the left.",
  "pan-right": "The camera pans slowly to the right.",
  none: "The camera stays still; only the people and things in the scene move a little.",
};
