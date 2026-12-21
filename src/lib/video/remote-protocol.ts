/**
 * What the app and the render worker (`worker/render`, on Cloud Run) say to each other.
 *
 * A render request is a small JSON "recipe": the timeline with every file replaced by a URL the worker can
 * download (signed storage URLs, the same way a hosted renderer such as Shotstack is fed). The worker
 * runs the very same ffmpeg renderer as a local render and answers with the MP4 bytes. Keeping the files
 * out of the request keeps it tiny and clear of any request size limit.
 *
 * Pure and dependency-free (types only), so both sides, and the tests, share it.
 */
import type { TimelineAudio, TimelineImage, TimelineLayer, TimelineLook, TimelineScene, VideoTimeline } from "./types";

export const RENDER_PROTOCOL_VERSION = 1;

export interface WireImage {
  url: string;
  mimeType: TimelineImage["mimeType"];
  width: number;
  height: number;
}

/** A scene with its files as URLs; a clip is only a URL here (its `storagePath` is resolved by the sender). */
export type WireScene = Omit<TimelineScene, "background" | "overlay" | "clip"> & {
  background: WireImage;
  overlay: WireImage | null;
  clip?: { url: string; durationSec: number; trimStartSec: number } | null;
};

export type WireLayer = Omit<TimelineLayer, "overlay"> & { overlay: WireImage };

export type WireTimeline = Omit<VideoTimeline, "scenes" | "layers" | "audio" | "look"> & {
  scenes: WireScene[];
  layers: WireLayer[];
  audio: { url: string; durationSec: number } | null;
  look?: TimelineLook | null;
};

export interface RenderRequest {
  version: typeof RENDER_PROTOCOL_VERSION;
  timeline: WireTimeline;
  /** How long the worker may spend rendering (after downloading), milliseconds. */
  timeoutMs: number;
}

/** Headers of a successful answer; the body is the MP4. */
export const RENDER_HEADERS = { renderMs: "x-render-ms", durationSec: "x-duration-sec", width: "x-video-width", height: "x-video-height" } as const;

export type RenderErrorBody = { error: string };

/** Throws a plain message when `value` is not a request this version understands. */
export function parseRenderRequest(value: unknown): RenderRequest {
  const bad = (why: string): never => {
    throw new Error(`Invalid render request: ${why}`);
  };
  if (!value || typeof value !== "object") return bad("not an object");
  const req = value as Partial<RenderRequest>;
  if (req.version !== RENDER_PROTOCOL_VERSION) return bad(`unsupported version ${String(req.version)}`);
  const t = req.timeline;
  if (!t || typeof t !== "object") return bad("no timeline");
  if (!Number.isFinite(t.width) || !Number.isFinite(t.height) || !Number.isFinite(t.fps) || t.width <= 0 || t.height <= 0 || t.fps <= 0) return bad("bad frame size");
  if (!Array.isArray(t.scenes) || t.scenes.length === 0) return bad("no scenes");
  const urls: unknown[] = [
    ...t.scenes.flatMap((s) => [s.background?.url, s.overlay?.url ?? "https://none", s.clip?.url ?? "https://none"]),
    ...(t.layers ?? []).map((l) => l.overlay?.url),
    t.audio?.url ?? "https://none",
  ];
  if (urls.some((u) => typeof u !== "string" || !/^https?:\/\//.test(u))) return bad("every file needs an http(s) URL");
  if (!Number.isFinite(req.timeoutMs) || (req.timeoutMs as number) < 1000) return bad("bad timeout");
  return { version: RENDER_PROTOCOL_VERSION, timeline: { ...t, layers: t.layers ?? [], audio: t.audio ?? null }, timeoutMs: req.timeoutMs as number };
}

export type { TimelineAudio };
