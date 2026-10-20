/**
 * `composition` stage — typeset the approved copy, the scene image and the logo into the final
 * post (see `../compose`), and save it as a `generated` Asset.
 */
import { readAssetBytes, saveGeneratedAsset } from "@/lib/assets/service";
import type { AIRequestOverrides } from "@/lib/ai/config";
import { getStorage } from "@/lib/storage";
import type { Workspace } from "@/lib/types";
import { composeScene } from "../compose";
import { buildFooter } from "../compose/footer";
import { compositionSchema, type AssetSelection, type CompositionOutput, type ImageGenerationOutput, type PostScript, type Storyboard } from "../schemas";
import { reviewComposedFrames } from "./frame-review";
import { generationFolder } from "./image-generation";

export interface CompositionStageInput {
  workspace: Workspace;
  generationId: string;
  script: PostScript;
  storyboard: Storyboard;
  selection: AssetSelection;
  images: ImageGenerationOutput;
  /** What the post is about, for the frame review (the headline when absent). */
  topic?: string;
  overrides?: AIRequestOverrides;
}

export async function runCompositionStage({ workspace, generationId, script, storyboard, selection, images, topic, overrides }: CompositionStageInput): Promise<{ output: CompositionOutput; costUsd: number }> {
  const scene = storyboard.scenes[0]; // image_post has one scene
  const imageBytes = await loadSceneImage(workspace, images, scene.id);

  // A deleted logo just means no logo, not a failed post.
  const logoBytes = selection.logoAssetId ? await readAssetBytes(workspace.id, selection.logoAssetId) : null;

  const post = await composeScene({
    scene,
    canvas: { width: storyboard.width, height: storyboard.height },
    brand: workspace.brand,
    image: imageBytes,
    logo: logoBytes,
    footer: buildFooter(workspace),
    trendBadge: scene.trendBadge ?? null,
  });

  // A vision model checks the finished design for text over faces, bad crops and hard-to-read text.
  const reviewing = reviewComposedFrames({
    frames: [{ bytes: post.bytes, picture: scene.visual.description, text: scene.textZones.map((z) => z.text) }],
    workspace,
    topic: topic ?? script.headline,
    kind: "post",
    overrides,
  });

  const storagePath = `${generationFolder(workspace.id, generationId)}/post-${Date.now()}.jpg`;
  const asset = await saveGeneratedAsset(workspace.id, storagePath, post, {
    description: script.altText,
    tags: ["post", ...script.hashtags.slice(0, 8)],
  });

  const { review, costUsd } = await reviewing;
  const output = compositionSchema.parse({
    assetId: asset.id,
    storagePath,
    mimeType: post.mimeType,
    width: post.width,
    height: post.height,
    bytes: post.bytes.length,
    report: post.report,
    ...(review ? { frameReview: review } : {}),
  });
  return { output, costUsd };
}

/** The picture chosen for a scene: the business upload, or the generated background from storage. */
export async function loadSceneImage(workspace: Workspace, images: ImageGenerationOutput, sceneId: string): Promise<Uint8Array> {
  const sceneImage = images.scenes.find((s) => s.sceneId === sceneId);
  if (!sceneImage) throw new Error(`No image for ${sceneId}; re-run image generation.`);
  if (sceneImage.source === "asset" && sceneImage.assetId) {
    const bytes = await readAssetBytes(workspace.id, sceneImage.assetId);
    if (!bytes) throw new Error("The chosen business photo no longer exists; re-run asset selection.");
    return bytes;
  }
  const bytes = sceneImage.storagePath ? await (await getStorage()).get(sceneImage.storagePath) : null;
  if (!bytes) throw new Error("The generated background is missing from storage; re-run image generation.");
  return bytes;
}
