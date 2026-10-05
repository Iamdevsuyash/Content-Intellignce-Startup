/**
 * `image_generation` stage — draw a background for every scene that asset selection could not
 * fill with a business upload. Images are generated at the template's image-slot size and stored
 * under the generation's folder, so composition can be re-run without paying for them again.
 */
import { generateImage } from "@/lib/ai/image";
import { FILE_EXTENSIONS } from "@/lib/assets/upload";
import { getStorage } from "@/lib/storage";
import type { Workspace } from "@/lib/types";
import { TEMPLATE_IMAGE_SLOTS, imageGenerationSchema, type AssetSelection, type ImageGenerationOutput, type SceneImage, type Storyboard } from "../schemas";

export interface ImageGenerationStageInput {
  workspace: Workspace;
  generationId: string;
  storyboard: Storyboard;
  selection: AssetSelection;
}

/** Storage folder for a generation's files. */
export function generationFolder(workspaceId: string, generationId: string) {
  return `${workspaceId}/generations/${generationId}`;
}

export async function runImageGenerationStage({ workspace, generationId, storyboard, selection }: ImageGenerationStageInput): Promise<ImageGenerationOutput> {
  const scenes: SceneImage[] = [];

  for (const scene of storyboard.scenes) {
    const choice = selection.scenes.find((c) => c.sceneId === scene.id);
    if (choice?.source === "asset" && choice.assetId) {
      scenes.push({ sceneId: scene.id, source: "asset", assetId: choice.assetId, storagePath: null, mimeType: null, width: null, height: null, provider: null, model: null, mock: false, costUsd: 0 });
      continue;
    }

    const slot = TEMPLATE_IMAGE_SLOTS[scene.template];
    const image = await generateImage({
      prompt: scene.visual.backgroundPrompt,
      width: slot.width,
      height: slot.height,
      palette: workspace.brand.colors,
      task: "pipeline.image_generation",
    });

    const storagePath = `${generationFolder(workspace.id, generationId)}/${scene.id}-${Date.now()}.${FILE_EXTENSIONS[image.mimeType]}`;
    const storage = await getStorage();
    await storage.put(storagePath, image.bytes, image.mimeType);

    scenes.push({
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
      costUsd: image.costUsd ?? 0,
    });
  }

  return imageGenerationSchema.parse({ scenes });
}
