/**
 * Hosted renderer: Shotstack's Edit API (https://shotstack.io/docs/api/) renders the same timeline
 * in the cloud. Useful where ffmpeg cannot run (serverless hosts). Shotstack only renders; the
 * scenes, motion and typeset overlays are still Sitare's.
 *
 * Shotstack downloads its inputs, so scene files are published to storage first and passed as
 * short-lived signed URLs (Supabase storage). The finished MP4 is downloaded and stored by Sitare.
 *
 * Environments: `stage` is Shotstack's free sandbox (watermarked output); `v1` is production,
 * billed per rendered minute.
 */
import "server-only";
import type { Motion, Transition } from "@/lib/pipeline/schemas";
import { VideoRenderError, round3, sceneFrames, sceneStarts, timelineDuration, type RenderContext, type VideoRenderer, type VideoTimeline } from "./types";

export type ShotstackEnv = "stage" | "v1";

/** Pay-as-you-go price per rendered minute (production); re-check https://shotstack.io/pricing. */
export const SHOTSTACK_USD_PER_MINUTE = 0.3;
const DEFAULT_TIMEOUT_MS = 240_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** Shotstack's built-in motion effects; "Slow" variants suit a few seconds per picture. */
/** Shotstack transition-in for the picture of each scene after the first. */
const SCENE_TRANSITIONS: Record<Transition, string> = { fade: "fade", slide: "slideLeft", wipe: "wipeLeft" };
const EFFECTS: Record<Motion, string | null> = {
  "zoom-in": "zoomInSlow",
  "zoom-out": "zoomOutSlow",
  "pan-left": "slideLeftSlow",
  "pan-right": "slideRightSlow",
  none: null,
};

export interface ShotstackOptions {
  apiKey: string;
  env?: ShotstackEnv;
  pollMs?: number;
}

export function createShotstackRenderer({ apiKey, env = "stage", pollMs = 3000 }: ShotstackOptions): VideoRenderer {
  const base = `https://api.shotstack.io/edit/${env}`;
  const headers = { "x-api-key": apiKey, "content-type": "application/json", accept: "application/json" };

  return {
    name: "shotstack",
    async render(timeline: VideoTimeline, ctx: RenderContext = {}) {
      const started = Date.now();
      const deadline = ctx.deadline ?? started + DEFAULT_TIMEOUT_MS;
      const publish = ctx.publish;
      if (!publish) throw new VideoRenderError("Shotstack needs the scene files at public URLs, and no file host was given.", "shotstack");

      const urls = await Promise.all(
        timeline.scenes.map(async (scene, k) => {
          // Shotstack downloads the clip itself, so it needs a URL; otherwise the still stands in.
          const clipSource = scene.clip ? await ctx.clipSource?.(scene.clip.storagePath) : null;
          return {
            background: await publish(`scene-${k + 1}-bg.${scene.background.mimeType === "image/png" ? "png" : "jpg"}`, scene.background),
            overlay: scene.overlay ? await publish(`scene-${k + 1}-overlay.png`, scene.overlay) : null,
            clip: clipSource && /^https?:\/\//.test(clipSource) ? clipSource : null,
          };
        }),
      );
      if (urls.some((u, k) => !u.background || (timeline.scenes[k].overlay && !u.overlay))) {
        throw new VideoRenderError("Shotstack downloads the scene files from storage, which needs signed URLs: use Supabase storage (STORAGE_DRIVER=supabase).", "shotstack");
      }

      const layerUrls = await Promise.all((timeline.layers ?? []).map((layer, k) => publish(`layer-${k + 1}.png`, layer.overlay)));
      if (layerUrls.some((u) => !u)) throw new VideoRenderError("Shotstack could not be given the doctor and AI-mark layers; use Supabase storage.", "shotstack");

      const audioUrl = timeline.audio ? await publish("narration.wav", timeline.audio) : null;
      if (timeline.audio && !audioUrl) throw new VideoRenderError("Shotstack could not be given the narration file; use Supabase storage.", "shotstack");
      const edit = buildShotstackEdit(timeline, urls as { background: string; overlay: string | null; clip: string | null }[], audioUrl, layerUrls as string[]);
      const queued = await call<{ response?: { id?: string } }>(`${base}/render`, { method: "POST", headers, body: JSON.stringify(edit) });
      const id = queued.response?.id;
      if (!id) throw new VideoRenderError("Shotstack did not return a render id.", "shotstack");

      let url: string | null = null;
      while (!url) {
        if (Date.now() + pollMs > deadline) throw new VideoRenderError(`Shotstack render ${id} did not finish in time.`, "shotstack");
        await new Promise((r) => setTimeout(r, pollMs));
        const status = await call<{ response?: { status?: string; url?: string; error?: string } }>(`${base}/render/${id}`, { headers });
        const s = status.response?.status;
        if (s === "failed") throw new VideoRenderError(`Shotstack render failed: ${status.response?.error ?? "no reason given"}`, "shotstack");
        if (s === "done") {
          if (!status.response?.url) throw new VideoRenderError("Shotstack finished without a file URL.", "shotstack");
          url = status.response.url;
        }
      }

      const file = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 2) });
      if (!file.ok) throw new VideoRenderError(`Could not download the rendered video (${file.status}).`, "shotstack");
      const durationSec = timelineDuration(timeline);
      return {
        bytes: new Uint8Array(await file.arrayBuffer()),
        mimeType: "video/mp4" as const,
        width: timeline.width,
        height: timeline.height,
        durationSec,
        renderer: "shotstack" as const,
        renderMs: Date.now() - started,
        costUsd: env === "v1" ? round3((Math.ceil(durationSec) / 60) * SHOTSTACK_USD_PER_MINUTE) : 0,
      };
    },
  };

  async function call<T>(url: string, init: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (err) {
      throw new VideoRenderError(`Shotstack could not be reached: ${err instanceof Error ? err.message : String(err)}`, "shotstack");
    }
    const text = await res.text();
    if (!res.ok) throw new VideoRenderError(`Shotstack returned ${res.status}: ${text.slice(0, 300)}`, "shotstack");
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new VideoRenderError("Shotstack returned a response that is not JSON.", "shotstack");
    }
  }
}

/**
 * The Shotstack edit for a timeline. Each scene gets its own pair of tracks (overlay above
 * picture), and later scenes sit on higher tracks (Shotstack draws the first track on top), so a
 * scene's picture fades in over the end of the previous one: a cross-fade. The timeline's layers go
 * on the first (topmost) tracks.
 */
export function buildShotstackEdit(
  t: VideoTimeline,
  urls: { background: string; overlay: string | null; /** A video URL that plays instead of the picture (muted). */ clip?: string | null }[],
  audioUrl: string | null = null,
  /** Public URLs of the timeline's layers, in the same order. */
  layerUrls: string[] = [],
) {
  const starts = sceneStarts(t);
  const tracks: { clips: Record<string, unknown>[] }[] = [];
  for (let k = t.scenes.length - 1; k >= 0; k--) {
    const scene = t.scenes[k];
    const start = starts[k];
    const length = round3(sceneFrames(scene, t.fps) / t.fps);
    const effect = EFFECTS[scene.motion];
    if (urls[k].overlay) {
      tracks.push({
        clips: [
          {
            asset: { type: "image", src: urls[k].overlay },
            start: round3(start + scene.overlayInSec),
            length: round3(length - scene.overlayInSec),
            fit: "cover",
            ...(scene.overlayFadeSec > 0 ? { transition: { in: scene.overlayFadeSec <= 0.5 ? "fadeFast" : "fade" } } : {}),
          },
        ],
      });
    }
    const clipUrl = urls[k].clip;
    tracks.push({
      clips: [
        {
          // A business clip plays muted and uncropped by any camera move; a picture gets its motion.
          asset: clipUrl ? { type: "video", src: clipUrl, trim: round3(scene.clip?.trimStartSec ?? 0), volume: 0 } : { type: "image", src: urls[k].background },
          start,
          length,
          fit: "cover",
          ...(effect && !clipUrl ? { effect } : {}),
          ...(k > 0 && t.transitionSec > 0 ? { transition: { in: SCENE_TRANSITIONS[t.transition ?? "fade"] } } : {}),
        },
      ],
    });
  }
  // Layers (AI mark, doctor strip) sit on the topmost tracks, above every scene.
  const layerTracks = (t.layers ?? []).map((layer, i) => ({
    clips: [
      {
        asset: { type: "image", src: layerUrls[i] },
        start: round3(layer.startSec),
        length: round3(layer.durationSec),
        fit: "cover",
        ...(layer.fadeSec > 0 ? { transition: { in: layer.fadeSec <= 0.5 ? "fadeFast" : "fade" } } : {}),
      },
    ],
  }));
  tracks.unshift(...layerTracks);
  // The narration plays under everything from the start.
  if (audioUrl) tracks.push({ clips: [{ asset: { type: "audio", src: audioUrl, volume: 1 }, start: 0, length: timelineDuration(t) }] });
  return {
    timeline: { background: "#000000", tracks },
    output: { format: "mp4", fps: t.fps, size: { width: t.width, height: t.height } },
  };
}
