/**
 * Renderer that hands a timeline to the render worker (`worker/render`, built for Cloud Run) and gets the
 * MP4 back. The worker runs the same ffmpeg renderer as a local render, with a real CPU and no function
 * time limit; this side only uploads the scene files (signed URLs) and waits.
 *
 * `RENDER_WORKER_URL` and `RENDER_WORKER_TOKEN` switch it on; see docs/guides/CLOUD_RUN_RENDER.md.
 */
import { RENDER_HEADERS, RENDER_PROTOCOL_VERSION, type RenderRequest, type WireImage, type WireLayer, type WireScene } from "./remote-protocol";
import { VideoRenderError, timelineDuration, type RenderContext, type RenderedVideo, type TimelineImage, type VideoRenderer, type VideoTimeline } from "./types";

export interface RemoteRendererOptions {
  url: string;
  token: string;
  fetchImpl?: typeof fetch;
}

/** Without a deadline from the caller: Cloud Run's own request limit is the worker's call, this is ours. */
const DEFAULT_TIMEOUT_MS = 280_000;

export function remoteRenderConfig(env: Record<string, string | undefined> = process.env): { url: string; token: string } | null {
  const url = env.RENDER_WORKER_URL?.trim().replace(/\/+$/, "");
  const token = env.RENDER_WORKER_TOKEN?.trim();
  return url && token && /^https?:\/\//.test(url) ? { url, token } : null;
}

export function createRemoteRenderer({ url, token, fetchImpl = fetch }: RemoteRendererOptions): VideoRenderer {
  return {
    name: "remote",
    async render(timeline: VideoTimeline, ctx: RenderContext = {}): Promise<RenderedVideo> {
      const started = Date.now();
      const publish = ctx.publish;
      if (!publish) throw new VideoRenderError("The render worker needs the scene files at URLs, and no file host was given.", "remote");
      const deadline = ctx.deadline ?? started + DEFAULT_TIMEOUT_MS;

      const upload = async (name: string, image: TimelineImage): Promise<WireImage> => {
        const link = await publish(name, image);
        if (!link) throw new VideoRenderError("The render worker downloads the scene files from storage, which needs signed URLs: use Supabase storage (STORAGE_DRIVER=supabase).", "remote");
        return { url: link, mimeType: image.mimeType, width: image.width, height: image.height };
      };

      const scenes: WireScene[] = await Promise.all(
        timeline.scenes.map(async (scene, k) => {
          const { background, overlay, clip, ...rest } = scene;
          // A business clip is opened by the worker from its own URL; one that cannot be reached falls back to the still.
          const source = clip ? await ctx.clipSource?.(clip.storagePath) : null;
          return {
            ...rest,
            background: await upload(`scene-${k + 1}-bg.${background.mimeType === "image/png" ? "png" : "jpg"}`, background),
            overlay: overlay ? await upload(`scene-${k + 1}-overlay.png`, overlay) : null,
            clip: clip && source && /^https?:\/\//.test(source) ? { url: source, durationSec: clip.durationSec, trimStartSec: clip.trimStartSec } : null,
          };
        }),
      );
      const layers: WireLayer[] = await Promise.all((timeline.layers ?? []).map(async (layer, k) => ({ ...layer, overlay: await upload(`layer-${k + 1}.png`, layer.overlay) })));
      let audio: RenderRequest["timeline"]["audio"] = null;
      if (timeline.audio) {
        const link = await publish("narration.wav", timeline.audio);
        if (!link) throw new VideoRenderError("The render worker could not be given the narration file; use Supabase storage.", "remote");
        audio = { url: link, durationSec: timeline.audio.durationSec };
      }

      const frame = { ...timeline, scenes: undefined, layers: undefined, audio: undefined };
      const timeoutMs = Math.max(5_000, deadline - Date.now());
      const body: RenderRequest = { version: RENDER_PROTOCOL_VERSION, timeline: { ...frame, scenes, layers, audio }, timeoutMs };

      let res: Response;
      try {
        res = await fetchImpl(`${url}/render`, {
          method: "POST",
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: JSON.stringify(body),
          // The worker gets the render time; the download and upload around it get a little more.
          signal: AbortSignal.timeout(timeoutMs + 20_000),
        });
      } catch (err) {
        throw new VideoRenderError(`The render worker could not be reached: ${err instanceof Error ? err.message : String(err)}`, "remote");
      }
      if (!res.ok) {
        const detail = await res.text().then((t) => (t.startsWith("{") ? (JSON.parse(t) as { error?: string }).error : t.slice(0, 200)), () => "");
        throw new VideoRenderError(`The render worker answered ${res.status}${detail ? `: ${detail}` : ""}`, "remote");
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.length < 1000) throw new VideoRenderError("The render worker returned no video.", "remote");
      const num = (name: string, fallback: number) => (Number.isFinite(Number(res.headers.get(name))) && Number(res.headers.get(name)) > 0 ? Number(res.headers.get(name)) : fallback);
      return {
        bytes,
        mimeType: "video/mp4",
        width: num(RENDER_HEADERS.width, timeline.width),
        height: num(RENDER_HEADERS.height, timeline.height),
        durationSec: num(RENDER_HEADERS.durationSec, timelineDuration(timeline)),
        renderer: "remote",
        renderMs: num(RENDER_HEADERS.renderMs, Date.now() - started),
        costUsd: 0,
      };
    },
  };
}
