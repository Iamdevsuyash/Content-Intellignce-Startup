/**
 * Renders an `EditPlan` for a workspace: checks every source belongs to it and is long enough, prepares a
 * still for each, converts the plan to a timeline and renders it with ffmpeg. Server-only. No AI and no
 * API key: the plan is the user's own manual edit.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { readAssetBytes, readAssetPoster, saveGeneratedAsset } from "@/lib/assets/service";
import { getRepository } from "@/lib/data";
import { VIDEO_SIZE } from "@/lib/pipeline/schemas";
import type { Asset } from "@/lib/types";
import { describeVideoRenderer, renderVideo, type TimelineImage } from "@/lib/video";
import { MemeError, drawMemeFrame } from "./meme-service";
import { drawOverlay } from "./overlay-service";
import { planToTimeline, type PlanSourceMedia } from "./plan";
import { planDuration, type EditPlan } from "./types";

/** An error with a message safe to show the user and the HTTP status it deserves. */
export class EditorRenderError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
    this.name = "EditorRenderError";
  }
}

export interface EditRenderResult {
  asset: Asset;
  durationSec: number;
  /** Overlays the plan asked for that were not drawn (an unknown template or an empty blank). */
  skippedOverlays: number;
}

/** Photos are prepared larger than the frame so the slow zoom stays sharp, as the pipeline does for pictures. */
const PHOTO_SCALE = 1.5;

async function stillOf(bytes: Uint8Array | null, scale: number): Promise<TimelineImage> {
  const width = Math.round(VIDEO_SIZE.width * scale);
  const height = Math.round(VIDEO_SIZE.height * scale);
  const base = bytes ? sharp(bytes).rotate() : sharp({ create: { width, height, channels: 3, background: "#000000" } });
  const out = await base.resize(width, height, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer();
  return { bytes: new Uint8Array(out), mimeType: "image/jpeg", width, height };
}

export async function renderEditPlan(workspaceId: string, plan: EditPlan): Promise<EditRenderResult> {
  const status = await describeVideoRenderer();
  if (status.renderer !== "ffmpeg") {
    throw new EditorRenderError("The video editor needs ffmpeg on the server. Install it or set FFMPEG_PATH.", 503);
  }

  const repo = await getRepository();
  const media: Record<string, PlanSourceMedia> = {};
  for (const source of plan.sources) {
    const asset = await repo.getAsset(workspaceId, source.assetId);
    if (!asset) throw new EditorRenderError("One of the files in this edit could not be found.", 404);
    if (source.kind === "video") {
      if (asset.type !== "video") throw new EditorRenderError("A part of this edit is not a video.");
      if (asset.durationSec !== null && source.durationSec > asset.durationSec + 0.25) throw new EditorRenderError("A video in this edit is shorter than the plan says.");
      media[source.id] = { storagePath: asset.storagePath, still: await stillOf(await readAssetPoster(workspaceId, asset.id), 1) };
    } else {
      const bytes = asset.mimeType.startsWith("image/") ? await readAssetBytes(workspaceId, asset.id) : null;
      if (!bytes) throw new EditorRenderError("A photo in this edit could not be read.");
      media[source.id] = { storagePath: asset.storagePath, still: await stillOf(bytes, PHOTO_SCALE) };
    }
  }

  // Cards are drawn before the (synchronous) plan conversion; an unknown template or empty blank is skipped.
  const cards = new Map<string, TimelineImage>();
  if (plan.overlays.length) {
    const workspace = await repo.getWorkspace(workspaceId);
    if (!workspace) throw new EditorRenderError("This workspace could not be found.", 404);
    for (const o of plan.overlays) {
      try {
        const image = o.kind === "meme" ? await drawMemeFrame(workspace, o) : await drawOverlay(workspace, o);
        if (image) cards.set(o.id, image);
      } catch (err) {
        if (err instanceof MemeError) throw new EditorRenderError(err.message, err.status);
        throw err;
      }
    }
  }
  const timeline = planToTimeline({ plan, media, renderOverlay: (o) => cards.get(o.id) ?? null });
  const stamp = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const folder = `${workspaceId}/editor`;
  const video = await renderVideo(timeline, { publishFolder: `${folder}/render-${stamp}` });

  const asset = await saveGeneratedAsset(
    workspaceId,
    `${folder}/video-${stamp}.mp4`,
    { bytes: video.bytes, mimeType: video.mimeType, width: video.width, height: video.height },
    { description: plan.context.description || "Edited video", tags: ["edited", ...plan.context.tags.slice(0, 8)] },
  );
  return { asset, durationSec: planDuration(plan), skippedOverlays: plan.overlays.length - cards.size };
}
