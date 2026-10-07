/**
 * `composition` stage for a short video — typeset every scene with the composer (as transparent
 * overlays, so words stay crisp while the picture moves underneath), build the closing brand card,
 * and hand the timeline to the configured renderer (`@/lib/video`). The MP4 is saved as a
 * `generated` Asset.
 *
 * All creative decisions were made upstream; the renderer only executes the timeline.
 */
import { readAssetBytes, saveGeneratedAsset } from "@/lib/assets/service";
import type { Workspace } from "@/lib/types";
import { OVERLAY_FADE_SEC, renderVideo, sceneStarts, type TimelineScene, type VideoTimeline } from "@/lib/video";
import { composeScene, type CompositionReport } from "../compose";
import { contrastRatio, parseHex, scenePalette, shade, toHex } from "../compose/colors";
import { gradientBackdrop, prepareMotionBackground } from "../compose/images";
import { VIDEO_FPS, VIDEO_TRANSITION_SEC, compositionSchema, type AssetSelection, type CompositionOutput, type ImageGenerationOutput, type PostScript, type Storyboard } from "../schemas";
import { loadSceneImage } from "./composition";
import { generationFolder } from "./image-generation";

/** Pictures are prepared this many times the frame size so slow zooms and pans stay sharp. */
const MOTION_SUPERSAMPLE = 2;
/** When a scene's text appears: just after the cross-fade into it settles. */
const OVERLAY_IN_SEC = 0.35;

export interface VideoCompositionStageInput {
  workspace: Workspace;
  generationId: string;
  script: PostScript;
  storyboard: Storyboard;
  selection: AssetSelection;
  images: ImageGenerationOutput;
}

export interface VideoCompositionResult {
  output: CompositionOutput;
  renderer: string;
  costUsd: number;
}

export async function runVideoCompositionStage({ workspace, generationId, script, storyboard, selection, images }: VideoCompositionStageInput): Promise<VideoCompositionResult> {
  const canvas = { width: storyboard.width, height: storyboard.height };
  // A deleted logo just means no logo on the closing card, not a failed video.
  const logo = selection.logoAssetId ? await readAssetBytes(workspace.id, selection.logoAssetId) : null;

  const timelineScenes: TimelineScene[] = [];
  const reports: CompositionReport[] = [];

  for (const [i, scene] of storyboard.scenes.entries()) {
    const picture = await loadSceneImage(workspace, images, scene.id);
    const [overlay, background] = await Promise.all([
      composeScene({ scene, canvas, brand: workspace.brand, image: picture, logo, mode: "overlay" }),
      prepareMotionBackground(picture, canvas.width, canvas.height, scene.motion === "none" ? 1 : MOTION_SUPERSAMPLE),
    ]);
    reports.push(overlay.report);
    timelineScenes.push({
      id: scene.id,
      durationSec: scene.durationSec ?? 4,
      background: { ...background, mimeType: "image/jpeg" },
      motion: scene.motion ?? "zoom-in",
      overlay: { bytes: overlay.bytes, mimeType: "image/png", width: overlay.width, height: overlay.height },
      // The opening line is there from the first frame: it is the hook, and platforms use that frame as the cover.
      overlayInSec: i === 0 ? 0 : OVERLAY_IN_SEC,
      overlayFadeSec: i === 0 ? 0 : OVERLAY_FADE_SEC,
    });
  }

  let endCardReport: CompositionReport | null = null;
  if (storyboard.endCard) {
    const card = storyboard.endCard;
    const palette = scenePalette(workspace.brand.colors, card.colorScheme);
    const overlay = await composeScene({
      scene: { template: "end-card", textZones: card.textZones, textPosition: "center", logoPlacement: card.showLogo ? "top-left" : "none", colorScheme: card.colorScheme },
      canvas,
      brand: workspace.brand,
      image: null,
      logo,
      mode: "overlay",
    });
    endCardReport = overlay.report;
    timelineScenes.push({
      id: "end-card",
      durationSec: card.durationSec,
      background: { bytes: await gradientBackdrop(palette.background, backdropEnd(palette.background, palette.text), canvas.width, canvas.height), mimeType: "image/jpeg", ...canvas },
      motion: "none",
      overlay: { bytes: overlay.bytes, mimeType: "image/png", width: overlay.width, height: overlay.height },
      overlayInSec: 0.3,
      overlayFadeSec: OVERLAY_FADE_SEC,
    });
  }

  const timeline: VideoTimeline = { ...canvas, fps: VIDEO_FPS, transitionSec: VIDEO_TRANSITION_SEC, scenes: timelineScenes };
  const folder = generationFolder(workspace.id, generationId);
  const stamp = Date.now();
  const video = await renderVideo(timeline, { publishFolder: `${folder}/render-${stamp}` });

  const storagePath = `${folder}/video-${stamp}.mp4`;
  const asset = await saveGeneratedAsset(
    workspace.id,
    storagePath,
    { bytes: video.bytes, mimeType: video.mimeType, width: video.width, height: video.height },
    { description: script.altText, tags: ["video", ...script.hashtags.slice(0, 8)] },
  );

  const starts = sceneStarts(timeline);
  const output = compositionSchema.parse({
    assetId: asset.id,
    storagePath,
    mimeType: video.mimeType,
    width: video.width,
    height: video.height,
    bytes: video.bytes.length,
    report: reports[0],
    video: {
      durationSec: video.durationSec,
      fps: timeline.fps,
      renderer: video.renderer,
      renderMs: video.renderMs,
      scenes: storyboard.scenes.map((s, i) => ({ sceneId: s.id, startSec: starts[i], durationSec: timelineScenes[i].durationSec, report: reports[i] })),
      endCard: endCardReport ? { startSec: starts[storyboard.scenes.length], durationSec: storyboard.endCard!.durationSec, report: endCardReport } : null,
    },
  });
  return { output, renderer: video.renderer, costUsd: video.costUsd };
}

/**
 * Bottom colour of the closing card's gradient: the background shaded away from the text colour,
 * so the gradient only ever adds contrast.
 */
function backdropEnd(background: string, text: string): string {
  const bg = parseHex(background)!;
  const darkText = contrastRatio(parseHex(text)!, [0, 0, 0]) < contrastRatio(parseHex(text)!, [255, 255, 255]);
  return toHex(shade(bg, darkText ? 0.12 : -0.22));
}
