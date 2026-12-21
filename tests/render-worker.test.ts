/**
 * The render worker and the app's side of it: the request recipe, a real worker answering a real
 * request (ffmpeg, skipped without it), the lock on the door, and the fall back to local ffmpeg.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, describe, it } from "node:test";
import sharp from "sharp";
import { encodeWav } from "../src/lib/audio/wav";
import { describeVideoRenderer, findFfmpeg, renderVideo, type TimelineImage, type VideoTimeline } from "../src/lib/video";
import { createRemoteRenderer, remoteRenderConfig } from "../src/lib/video/remote";
import { RENDER_PROTOCOL_VERSION, parseRenderRequest } from "../src/lib/video/remote-protocol";
import { createWorker } from "../worker/render/server";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-render-worker-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.VIDEO_RENDER_PRESET = "ultrafast";
for (const k of ["VIDEO_RENDERER", "RENDER_WORKER_URL", "RENDER_WORKER_TOKEN", "VIDEO_RENDER_FALLBACK"]) delete process.env[k];

const TOKEN = "test-token-123";
const servers: Server[] = [];
afterEach(() => {
  for (const k of ["VIDEO_RENDERER", "RENDER_WORKER_URL", "RENDER_WORKER_TOKEN", "VIDEO_RENDER_FALLBACK"]) delete process.env[k];
});
after(async () => {
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  await rm(tmp, { recursive: true, force: true });
});

const listen = (server: Server) =>
  new Promise<string>((resolve) => {
    servers.push(server);
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  });

async function image(color: string, w = 180, h = 320, fmt: "jpeg" | "png" = "jpeg"): Promise<TimelineImage> {
  const base = sharp({ create: { width: w, height: h, channels: 4, background: color } });
  return { bytes: new Uint8Array(await (fmt === "png" ? base.png() : base.jpeg()).toBuffer()), mimeType: fmt === "png" ? "image/png" : "image/jpeg", width: w, height: h };
}

async function timeline(): Promise<VideoTimeline> {
  const samples = new Int16Array(24000 * 3).fill(2000);
  return {
    width: 180,
    height: 320,
    fps: 24,
    transitionSec: 0.4,
    scenes: [
      { id: "a", durationSec: 1.5, background: await image("#0f766e"), motion: "zoom-in", overlay: await image("#00000055", 180, 320, "png"), overlayInSec: 0.2, overlayFadeSec: 0.3 },
      { id: "b", durationSec: 1.5, background: await image("#f59e0b"), motion: "pan-left", overlay: null, overlayInSec: 0, overlayFadeSec: 0 },
    ],
    layers: [{ id: "mark", overlay: await image("#ffffff44", 180, 320, "png"), startSec: 0, durationSec: 2.6, fadeSec: 0.2 }],
    audio: { bytes: encodeWav({ samples, sampleRate: 24000 }), mimeType: "audio/wav", durationSec: 3 },
  };
}

/** A file host standing in for signed storage URLs. */
async function fileHost() {
  const files = new Map<string, { bytes: Uint8Array; mimeType: string }>();
  const base = await listen(
    createServer((req, res) => {
      const f = files.get((req.url ?? "").slice(1));
      if (!f) return void res.writeHead(404).end();
      res.writeHead(200, { "content-type": f.mimeType }).end(f.bytes);
    }),
  );
  return { base, publish: async (name: string, file: { bytes: Uint8Array; mimeType: string }) => (files.set(name, file), `${base}/${name}`) };
}

describe("The render request", () => {
  const valid = () => ({
    version: RENDER_PROTOCOL_VERSION,
    timeoutMs: 60_000,
    timeline: { width: 180, height: 320, fps: 24, transitionSec: 0.4, scenes: [{ id: "a", durationSec: 2, motion: "none", overlayInSec: 0, overlayFadeSec: 0, background: { url: "https://x/y.jpg", mimeType: "image/jpeg", width: 1, height: 1 }, overlay: null }], layers: [], audio: null },
  });

  it("accepts a well-formed recipe", () => {
    assert.equal(parseRenderRequest(valid()).timeline.scenes.length, 1);
  });

  it("rejects what the worker cannot act on, with a plain reason", () => {
    const r = valid();
    assert.throws(() => parseRenderRequest(null), /not an object/);
    assert.throws(() => parseRenderRequest({ ...r, version: 99 }), /unsupported version/);
    assert.throws(() => parseRenderRequest({ ...r, timeline: { ...r.timeline, scenes: [] } }), /no scenes/);
    assert.throws(() => parseRenderRequest({ ...r, timeline: { ...r.timeline, width: 0 } }), /bad frame size/);
    assert.throws(() => parseRenderRequest({ ...r, timeoutMs: 5 }), /bad timeout/);
    const local = structuredClone(r);
    local.timeline.scenes[0].background.url = "file:///etc/passwd";
    assert.throws(() => parseRenderRequest(local), /http\(s\) URL/);
  });

  it("is switched on only by both worker settings", () => {
    assert.equal(remoteRenderConfig({}), null);
    assert.equal(remoteRenderConfig({ RENDER_WORKER_URL: "https://w.example/" }), null);
    assert.deepEqual(remoteRenderConfig({ RENDER_WORKER_URL: "https://w.example/", RENDER_WORKER_TOKEN: "t" }), { url: "https://w.example", token: "t" });
    assert.equal(remoteRenderConfig({ RENDER_WORKER_URL: "not a url", RENDER_WORKER_TOKEN: "t" }), null);
  });
});

describe("Choosing the render worker", () => {
  it("is used first when configured, and asking for it without settings says what is missing", async () => {
    process.env.RENDER_WORKER_URL = "https://w.example";
    process.env.RENDER_WORKER_TOKEN = "t";
    assert.deepEqual(await describeVideoRenderer(), { available: true, renderer: "remote", reason: "Cloud render worker" });
    delete process.env.RENDER_WORKER_URL;
    process.env.VIDEO_RENDERER = "remote";
    const status = await describeVideoRenderer();
    assert.equal(status.available, false);
    assert.match(status.reason, /RENDER_WORKER_URL/);
  });
});

describe("A real worker", () => {
  it("renders the recipe it is sent and answers with the MP4", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const worker = await listen(createWorker({ token: TOKEN }));
    const host = await fileHost();
    const video = await createRemoteRenderer({ url: worker, token: TOKEN }).render(await timeline(), { publish: host.publish });

    assert.equal(video.renderer, "remote");
    assert.equal(Buffer.from(video.bytes.subarray(4, 8)).toString(), "ftyp", "an MP4");
    assert.equal(video.width, 180);
    assert.equal(video.height, 320);
    assert.ok(video.durationSec > 2 && video.durationSec < 4, `duration ${video.durationSec}`);
    assert.ok(video.renderMs > 0);
  });

  it("refuses a wrong or missing token, and answers its health check", async () => {
    const worker = await listen(createWorker({ token: TOKEN }));
    assert.equal((await fetch(`${worker}/healthz`)).status, 200);
    assert.equal((await fetch(`${worker}/render`, { method: "POST", body: "{}" })).status, 401);
    assert.equal((await fetch(`${worker}/render`, { method: "POST", headers: { authorization: "Bearer nope" }, body: "{}" })).status, 401);
    assert.equal((await fetch(`${worker}/render`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body: "{not json" })).status, 400);
    assert.equal((await fetch(`${worker}/nothing`)).status, 404);
    const host = await fileHost();
    await assert.rejects(createRemoteRenderer({ url: worker, token: "wrong" }).render(await timeline(), { publish: host.publish }), /answered 401/);
  });

  it("says plainly when a scene file cannot be downloaded", async () => {
    const worker = await listen(createWorker({ token: TOKEN }));
    const host = await fileHost();
    await assert.rejects(
      createRemoteRenderer({ url: worker, token: TOKEN }).render(await timeline(), { publish: async (name, file) => ((await host.publish(name, file)), `${host.base}/missing-${name}`) }),
      /answered 502.*could not be downloaded/,
    );
  });
});

describe("When the worker cannot help", () => {
  it("reports an unreachable worker clearly", async () => {
    const host = await fileHost();
    await assert.rejects(createRemoteRenderer({ url: "http://127.0.0.1:1", token: TOKEN }).render(await timeline(), { publish: host.publish }), /could not be reached/);
  });

  it("needs signed storage URLs, which local disk cannot give", async () => {
    const worker = await listen(createWorker({ token: TOKEN }));
    await assert.rejects(createRemoteRenderer({ url: worker, token: TOKEN }).render(await timeline(), { publish: async () => null }), /signed URLs/);
  });

  it("renders here with ffmpeg instead, unless that fallback is switched off", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.RENDER_WORKER_URL = "http://127.0.0.1:1";
    process.env.RENDER_WORKER_TOKEN = TOKEN;
    const warn = console.warn;
    console.warn = () => undefined;
    try {
      const video = await renderVideo(await timeline(), { publishFolder: "ws/render-test" });
      assert.equal(video.renderer, "ffmpeg");
      process.env.VIDEO_RENDER_FALLBACK = "off";
      await assert.rejects(renderVideo(await timeline(), { publishFolder: "ws/render-test" }), /render worker/);
    } finally {
      console.warn = warn;
    }
  });
});
