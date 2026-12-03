/**
 * Sitare video rendering layer — provider-agnostic, server-only. The pipeline builds a
 * `VideoTimeline` and calls `renderVideo`; it never talks to ffmpeg or a render API directly.
 *
 * `VIDEO_RENDERER=ffmpeg|remote|shotstack` picks one; unset (or `auto`) uses the render worker when
 * `RENDER_WORKER_URL` and `RENDER_WORKER_TOKEN` are set (Cloud Run, see docs/guides/CLOUD_RUN_RENDER.md),
 * else ffmpeg when it is installed, else Shotstack when `SHOTSTACK_API_KEY` is set. When the worker
 * fails, a render falls back to local ffmpeg if there is one (`VIDEO_RENDER_FALLBACK=off` stops that).
 * See docs/guides/CONFIGURATION.md.
 */
import "server-only";
import { getStorage } from "@/lib/storage";
import { ffmpegAvailable, ffmpegRenderer } from "./ffmpeg";
import { createRemoteRenderer, remoteRenderConfig } from "./remote";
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

  if (choice === "remote") {
    return remoteRenderConfig() ? { available: true, renderer: "remote", reason: "Cloud render worker" } : unavailable("VIDEO_RENDERER=remote needs RENDER_WORKER_URL and RENDER_WORKER_TOKEN.");
  }
  if (choice === "shotstack") {
    return hasShotstack ? { available: true, renderer: "shotstack", reason: `Shotstack (${shotstackEnv()})` } : unavailable("VIDEO_RENDERER=shotstack needs SHOTSTACK_API_KEY.");
  }
  if (choice === "ffmpeg") {
    return (await ffmpegAvailable()) ? { available: true, renderer: "ffmpeg", reason: "ffmpeg" } : unavailable("ffmpeg was not found; install it or set FFMPEG_PATH.");
  }
  if (choice !== "auto") return unavailable(`Unknown VIDEO_RENDERER "${choice}" (expected ffmpeg, remote or shotstack).`);

  if (remoteRenderConfig()) return { available: true, renderer: "remote", reason: "Cloud render worker" };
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
    try {
      return await renderer.render(timeline, ctx);
    } catch (err) {
      // The worker being down must not stop videos where ffmpeg is also there (the bundled build on Vercel counts); it gets what is left of the deadline.
      if (status.renderer !== "remote" || process.env.VIDEO_RENDER_FALLBACK?.trim().toLowerCase() === "off" || !(await ffmpegAvailable())) throw err;
      console.warn(`[sitare/video] render worker failed, rendering here instead: ${err instanceof Error ? err.message : String(err)}`);
      return await ffmpegRenderer.render(timeline, ctx);
    }
  } finally {
    await Promise.all(published.map((key) => storage.delete(key).catch(() => undefined)));
  }
}

function rendererFor(name: VideoRendererName): VideoRenderer {
  if (name === "ffmpeg") return ffmpegRenderer;
  if (name === "remote") {
    const cfg = remoteRenderConfig()!;
    return createRemoteRenderer(cfg);
  }
  return createShotstackRenderer({ apiKey: process.env.SHOTSTACK_API_KEY!.trim(), env: shotstackEnv() });
}

function shotstackEnv(): ShotstackEnv {
  return process.env.SHOTSTACK_ENV?.trim() === "v1" ? "v1" : "stage";
}
