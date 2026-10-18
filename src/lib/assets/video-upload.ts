import { z } from "zod";
import { UploadError } from "./upload";

/** A phone clip is typically 10–60 MB. Supabase's free plan caps any object at 50 MB; raise it in the project for more. */
export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024;
/** Scenes last 2–6 s; longer clips are trimmed, and a minute is plenty of material. */
export const MIN_CLIP_SEC = 1;
export const MAX_CLIP_SEC = 60;
export const MIN_VIDEO_SIDE = 240;
export const MAX_VIDEO_SIDE = 4096;
export const ACCEPTED_VIDEO_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export type VideoMimeType = (typeof ACCEPTED_VIDEO_TYPES)[number];
export const VIDEO_EXTENSIONS: Record<VideoMimeType, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };

export function isVideoMime(mime: string): mime is VideoMimeType {
  return (ACCEPTED_VIDEO_TYPES as readonly string[]).includes(mime);
}

/** What the browser measured with a <video> element: used when the server has no ffprobe. */
export const clientVideoMetaSchema = z.object({
  durationSec: z.number().positive().max(24 * 3600),
  width: z.number().int().positive().max(20_000),
  height: z.number().int().positive().max(20_000),
  /** A JPEG frame, base64 without a data: prefix (the browser's canvas capture). */
  posterBase64: z.string().max(2_000_000).optional(),
});
export type ClientVideoMeta = z.infer<typeof clientVideoMetaSchema>;

/** Request to start an upload: what the browser is about to send. */
export const videoTargetSchema = z.object({
  contentType: z.enum(ACCEPTED_VIDEO_TYPES, { error: "Only MP4, MOV and WebM videos are supported." }),
  bytes: z.number().int().positive(),
});

export const videoCompleteSchema = z.object({
  path: z.string().min(1).max(300),
  contentType: z.enum(ACCEPTED_VIDEO_TYPES, { error: "Only MP4, MOV and WebM videos are supported." }),
  description: z.string().trim().max(500).default(""),
  tags: z.array(z.string().trim().toLowerCase().max(40)).max(20).default([]),
  client: clientVideoMetaSchema.optional(),
});

/** Throws UploadError with a user-facing message when the clip cannot be used as a scene. */
export function validateVideoMeta(meta: { width: number; height: number; durationSec: number }): void {
  if (!(meta.durationSec > 0)) throw new UploadError("The video's length could not be read.");
  if (meta.durationSec < MIN_CLIP_SEC) throw new UploadError(`Clips must be at least ${MIN_CLIP_SEC} second long.`);
  if (meta.durationSec > MAX_CLIP_SEC) throw new UploadError(`Clips must be ${MAX_CLIP_SEC} seconds or shorter; trim it first.`);
  if (Math.min(meta.width, meta.height) < MIN_VIDEO_SIDE) throw new UploadError(`Videos must be at least ${MIN_VIDEO_SIDE} px on the short side.`);
  if (Math.max(meta.width, meta.height) > MAX_VIDEO_SIDE) throw new UploadError(`Videos must be at most ${MAX_VIDEO_SIDE} px on the long side.`);
}
