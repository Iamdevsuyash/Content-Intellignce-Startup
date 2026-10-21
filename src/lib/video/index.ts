/**
 * Sitare video rendering layer — provider-agnostic, server-only. The pipeline builds a
 * `VideoTimeline` and calls `renderVideo`; it never talks to ffmpeg or a render API directly.
 *
 * `VIDEO_RENDERER=ffmpeg|shotstack` picks one; unset (or `auto`) uses ffmpeg when it is installed,
 * else Shotstack when `SHOTSTACK_API_KEY` is set. See docs/guides/CONFIGURATION.md.
 */
import "server-only";
import { getStorage } from "@/lib/storage";
import { ffmpegAvailable, ffmpegRenderer, inspectFfmpeg } from "./ffmpeg";
import { createShotstackRenderer, type ShotstackEnv } from "./shotstack";
import { VideoRenderError, type RenderContext, type RenderedVideo, type TimelineMedia, type VideoRenderer, type VideoRendererName, type VideoTimeline } from "./types";

export * from "./types";
export { buildFfmpegArgs, findFfmpeg, inspectFfmpeg, lookFilter, MOTION_ZOOM } from "./ffmpeg";
export { buildShotstackEdit, createShotstackRenderer } from "./shotstack";
export { buildWebVtt, type CaptionLine } from "./captions";

/** Signed URLs handed to a hosted renderer live this long (renders take a minute or two). */
const PUBLISH_TTL_SECONDS = 3600;

export interface VideoRendererStatus {
  available: boolean;
  renderer: VideoRendererName | null;
  /** Why video is unavailable, or which renderer is used — shown to the business and in logs. */
  reason: string;
}

let warnedUnavailable = false;

export async function describeVideoRenderer(): Promise<VideoRendererStatus> {
  const choice = (process.env.VIDEO_RENDERER ?? "").trim().toLowerCase() || "auto";
  const hasShotstack = Boolean(process.env.SHOTSTACK_API_KEY?.trim());
  const unavailable = (reason: string): VideoRendererStatus => {
    if (!warnedUnavailable) {
      warnedUnavailable = true;
      console.warn(`[sitare/video] videos are off on this server: ${reason} (details: /api/video/status)`);
    }
    return { available: false, renderer: null, reason };
  };

  if (choice === "shotstack") {
    return hasShotstack ? { available: true, renderer: "shotstack", reason: `Shotstack (${shotstackEnv()})` } : unavailable("VIDEO_RENDERER=shotstack needs SHOTSTACK_API_KEY.");
  }
  if (choice === "ffmpeg") {
    return (await ffmpegAvailable()) ? { available: true, renderer: "ffmpeg", reason: "ffmpeg" } : unavailable("ffmpeg was not found; install it or set FFMPEG_PATH.");
  }
  if (choice !== "auto") return unavailable(`Unknown VIDEO_RENDERER "${choice}" (expected ffmpeg or shotstack).`);

  if (await ffmpegAvailable()) return { available: true, renderer: "ffmpeg", reason: "ffmpeg" };
  if (hasShotstack) return { available: true, renderer: "shotstack", reason: `Shotstack (${shotstackEnv()})` };
  return unavailable("Videos need a renderer on the server: install ffmpeg (or set FFMPEG_PATH), or set SHOTSTACK_API_KEY.");
}

export interface RenderVideoOptions {
  /** Storage folder for files a hosted renderer downloads; deleted after the render. */
  publishFolder: string;
  deadline?: number;
}

/** Render with the configured renderer. Throws `VideoRenderError` when none is available or it fails. */
export async function renderVideo(timeline: VideoTimeline, opts: RenderVideoOptions): Promise<RenderedVideo> {
  const status = await describeVideoRenderer();
  if (!status.available || !status.renderer) throw new VideoRenderError(status.reason);
  const renderer = rendererFor(status.renderer);

  const storage = await getStorage();
  const published: string[] = [];
  const ctx: RenderContext = {
    deadline: opts.deadline,
    // Business clips stay where they are: a local path for ffmpeg, a signed URL on Supabase (valid for either renderer).
    clipSource: (storagePath: string) => storage.mediaSource(storagePath, PUBLISH_TTL_SECONDS),
    publish: async (name: string, file: TimelineMedia) => {
      const key = `${opts.publishFolder}/${name}`;
      await storage.put(key, file.bytes, file.mimeType);
      published.push(key);
      return storage.signedUrl(key, PUBLISH_TTL_SECONDS);
    },
  };
  try {
    return await renderer.render(timeline, ctx);
  } finally {
    await Promise.all(published.map((key) => storage.delete(key).catch(() => undefined)));
  }
}

function rendererFor(name: VideoRendererName): VideoRenderer {
  if (name === "ffmpeg") return ffmpegRenderer;
  return createShotstackRenderer({ apiKey: process.env.SHOTSTACK_API_KEY!.trim(), env: shotstackEnv() });
}

function shotstackEnv(): ShotstackEnv {
  return process.env.SHOTSTACK_ENV?.trim() === "v1" ? "v1" : "stage";
}
