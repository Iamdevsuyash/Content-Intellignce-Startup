/**
 * Render worker: turns a render request (see `src/lib/video/remote-protocol.ts`) into an MP4 with the same
 * ffmpeg renderer the app uses locally. Built to run on Cloud Run, one render per instance at a time,
 * but it is a plain Node HTTP server and runs anywhere with ffmpeg.
 *
 *   POST /render   Authorization: Bearer $RENDER_WORKER_TOKEN, JSON body = RenderRequest → video/mp4
 *   GET  /healthz  → 200
 *
 * Environment: `RENDER_WORKER_TOKEN` (required), `PORT` (default 8080), `VIDEO_RENDER_PRESET` (x264
 * preset, default veryfast), `FFMPEG_PATH`. See docs/guides/CLOUD_RUN_RENDER.md.
 */
import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { ffmpegRenderer } from "../../src/lib/video/ffmpeg";
import { RENDER_HEADERS, parseRenderRequest, type RenderErrorBody, type WireImage } from "../../src/lib/video/remote-protocol";
import type { TimelineImage, VideoTimeline } from "../../src/lib/video/types";

/** A request is a recipe, not the files: a megabyte is generous. */
const MAX_BODY_BYTES = 1_000_000;
/** All downloaded files together; a video's pictures, overlays and narration are a few tens of MB. */
const MAX_DOWNLOAD_BYTES = 250_000_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;

export interface WorkerOptions {
  token: string;
  fetchImpl?: typeof fetch;
}

export function createWorker({ token, fetchImpl = fetch }: WorkerOptions): Server {
  let busy = false;
  return createServer(async (req, res) => {
    try {
      if (req.method === "GET" && req.url === "/healthz") return send(res, 200, "ok");
      if (req.method !== "POST" || req.url !== "/render") return sendError(res, 404, "Not found");
      if (!authorized(req.headers.authorization, token)) return sendError(res, 401, "Unauthorized");
      // A render uses every core: a second one at once would make both slow and risk the memory limit.
      if (busy) return sendError(res, 429, "Busy rendering another video; try again shortly");
      busy = true;
      try {
        await render(req, res, fetchImpl);
      } finally {
        busy = false;
      }
    } catch (err) {
      if (err instanceof RequestError) console.warn(`[render-worker] ${err.status}: ${err.message}`);
      else console.error("[render-worker] failed:", err);
      if (!res.headersSent) sendError(res, err instanceof RequestError ? err.status : 500, err instanceof Error ? err.message : "Render failed");
      else res.end();
    }
  });
}

async function render(req: IncomingMessage, res: ServerResponse, fetchImpl: typeof fetch) {
  let request;
  try {
    request = parseRenderRequest(JSON.parse(await readBody(req)));
  } catch (err) {
    throw new RequestError(400, err instanceof Error ? err.message : "Invalid request");
  }
  const started = Date.now();
  const files = new Downloads(fetchImpl);
  const t = request.timeline;

  const image = async (w: WireImage): Promise<TimelineImage> => ({ bytes: await files.get(w.url), mimeType: w.mimeType, width: w.width, height: w.height });
  const timeline: VideoTimeline = {
    ...t,
    scenes: await Promise.all(
      t.scenes.map(async (scene) => ({
        ...scene,
        background: await image(scene.background),
        overlay: scene.overlay ? await image(scene.overlay) : null,
        // ffmpeg opens the clip straight from its URL (`clipSource` below hands it back unchanged).
        clip: scene.clip ? { storagePath: scene.clip.url, durationSec: scene.clip.durationSec, trimStartSec: scene.clip.trimStartSec } : null,
      })),
    ),
    layers: await Promise.all(t.layers.map(async (layer) => ({ ...layer, overlay: await image(layer.overlay) }))),
    audio: t.audio ? { bytes: await files.get(t.audio.url), mimeType: "audio/wav", durationSec: t.audio.durationSec } : null,
  };
  const downloadedMs = Date.now() - started;

  const video = await ffmpegRenderer.render(timeline, { deadline: Date.now() + request.timeoutMs, clipSource: async (url) => url });
  console.info(`[render-worker] ${t.scenes.length} scenes, downloads ${downloadedMs} ms, render ${video.renderMs} ms, ${(video.bytes.length / 1e6).toFixed(1)} MB`);
  res.writeHead(200, {
    "content-type": "video/mp4",
    "content-length": video.bytes.length,
    [RENDER_HEADERS.renderMs]: String(video.renderMs),
    [RENDER_HEADERS.durationSec]: String(video.durationSec),
    [RENDER_HEADERS.width]: String(video.width),
    [RENDER_HEADERS.height]: String(video.height),
  });
  res.end(video.bytes);
}

/** Downloads each URL once, within a total size budget. */
class Downloads {
  private total = 0;
  private cache = new Map<string, Promise<Uint8Array>>();
  constructor(private fetchImpl: typeof fetch) {}

  get(url: string): Promise<Uint8Array> {
    if (!this.cache.has(url)) this.cache.set(url, this.download(url));
    return this.cache.get(url)!;
  }

  private async download(url: string): Promise<Uint8Array> {
    let res: Response;
    try {
      res = await this.fetchImpl(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    } catch (err) {
      throw new RequestError(502, `Could not download a scene file: ${err instanceof Error ? err.message : String(err)}`);
    }
    if (!res.ok) throw new RequestError(502, `A scene file could not be downloaded (${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    this.total += bytes.length;
    if (this.total > MAX_DOWNLOAD_BYTES) throw new RequestError(413, "The scene files are too large");
    return bytes;
  }
}

class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function authorized(header: string | undefined, token: string): boolean {
  const given = header ?? "";
  const expected = `Bearer ${token}`;
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw new RequestError(413, "The request is too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function send(res: ServerResponse, status: number, text: string) {
  res.writeHead(status, { "content-type": "text/plain" });
  res.end(text);
}

function sendError(res: ServerResponse, status: number, error: string) {
  const body: RenderErrorBody = { error };
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

if (process.argv[1] && /server\.ts$/.test(process.argv[1])) {
  const token = process.env.RENDER_WORKER_TOKEN?.trim();
  if (!token) {
    console.error("RENDER_WORKER_TOKEN is not set; refusing to start without one.");
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 8080;
  createWorker({ token }).listen(port, () => console.info(`[render-worker] listening on ${port}`));
}
