/**
 * AI hero clip: the clip-provider layer (config, the Veo adapter against a stubbed `fetch`, the
 * offline mock) and whole offline videos that animate their opening scene. Rendering tests are
 * skipped without ffmpeg.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import sharp from "sharp";
import { provideHeroClip, resolveVideoClipConfig, veoLength, veoPrompt } from "../src/lib/ai/video";
import { veoVideoClipProvider } from "../src/lib/ai/video/providers/veo";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { compositionSchema, imageGenerationSchema } from "../src/lib/pipeline/schemas";
import { getStorage } from "../src/lib/storage";
import type { Workspace } from "../src/lib/types";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-heroclip-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
const CLIP_ENV = ["VIDEO_CLIP_PROVIDER", "VIDEO_CLIP_API_KEY", "VIDEO_CLIP_MODEL", "VIDEO_CLIP_BASE_URL", "VIDEO_CLIP_USD_PER_SEC"];
for (const k of ["AI_PROVIDER", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "TTS_API_KEY", "VIDEO_RENDERER", "MUSIC_PROVIDER", "ELEVENLABS_API_KEY", ...CLIP_ENV]) delete process.env[k];
process.env.TTS_PROVIDER = "none";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
before(() => {
  console.warn = () => undefined;
});
beforeEach(() => {
  for (const k of CLIP_ENV) delete process.env[k];
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
after(async () => {
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const still = async () => ({ bytes: new Uint8Array(await sharp({ create: { width: 270, height: 480, channels: 3, background: "#0f766e" } }).jpeg().toBuffer()), mimeType: "image/jpeg" as const });
const VEO_CFG = { provider: "veo" as const, model: "veo-test", apiKey: "k", usdPerSecond: 0.1, pollMs: 1 };
const MP4 = new Uint8Array(4000).fill(7);

describe("Video clip providers", () => {
  it("is off unless a provider is named, and a key alone does not switch it on", () => {
    assert.equal(resolveVideoClipConfig(), null);
    process.env.GEMINI_API_KEY = "g";
    assert.equal(resolveVideoClipConfig(), null, "a paid feature must be asked for");
    process.env.VIDEO_CLIP_PROVIDER = "veo";
    assert.deepEqual({ ...resolveVideoClipConfig()!, apiKey: "" }, { provider: "veo", model: "veo-3.0-fast-generate-001", apiKey: "", baseUrl: undefined, usdPerSecond: 0.15 });
    process.env.VIDEO_CLIP_USD_PER_SEC = "0.4";
    assert.equal(resolveVideoClipConfig()!.usdPerSecond, 0.4);
    delete process.env.GEMINI_API_KEY;
    assert.equal(resolveVideoClipConfig(), null, "veo without a key is off");
    process.env.VIDEO_CLIP_PROVIDER = "mock";
    assert.equal(resolveVideoClipConfig()!.provider, "mock");
    process.env.VIDEO_CLIP_PROVIDER = "none";
    assert.equal(resolveVideoClipConfig(), null);
    delete process.env.GEMINI_API_KEY;
  });

  it("rounds lengths to what Veo makes and forbids text and cuts in the prompt", () => {
    assert.deepEqual([1, 4, 4.5, 6, 7, 20].map(veoLength), [4, 4, 6, 6, 8, 8]);
    assert.match(veoPrompt("A dentist smiles."), /^A dentist smiles\. .*No text, captions, logos or watermarks/);
  });

  it("starts a Veo operation with the picture, waits for it, downloads the clip and prices it", async () => {
    const calls: { url: string; method: string; body?: unknown; key?: string }[] = [];
    let polls = 0;
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : undefined, key: (init?.headers as Record<string, string>)["x-goog-api-key"] });
      if (u.endsWith(":predictLongRunning")) return new Response(JSON.stringify({ name: "models/veo-test/operations/op1" }));
      if (u.endsWith("/operations/op1")) return new Response(JSON.stringify(++polls < 2 ? { done: false } : { done: true, response: { generateVideoResponse: { generatedSamples: [{ video: { uri: "https://files.example/v.mp4" } }] } } }));
      return new Response(MP4);
    }) as typeof fetch;
    const image = await still();
    const clip = await veoVideoClipProvider.generate({ image, motion: "A dentist smiles.", durationSec: 5, aspect: "9:16", task: "t" }, VEO_CFG);

    assert.deepEqual([calls[0].method, calls[0].url], ["POST", "https://generativelanguage.googleapis.com/v1beta/models/veo-test:predictLongRunning"]);
    const sent = calls[0].body as { instances: { prompt: string; image: { bytesBase64Encoded: string; mimeType: string } }[]; parameters: Record<string, unknown> };
    assert.equal(sent.instances[0].image.mimeType, "image/jpeg");
    assert.equal(sent.instances[0].image.bytesBase64Encoded, Buffer.from(image.bytes).toString("base64"));
    assert.deepEqual({ aspectRatio: sent.parameters.aspectRatio, durationSeconds: sent.parameters.durationSeconds }, { aspectRatio: "9:16", durationSeconds: 6 });
    assert.ok(calls.every((c) => c.key === "k"), "every request carries the key as a header, never in the URL");
    assert.equal(polls, 2);
    assert.deepEqual({ provider: clip.provider, seconds: clip.durationSec, cost: clip.costUsd, bytes: clip.bytes.length }, { provider: "veo", seconds: 6, cost: 0.6000000000000001, bytes: 4000 });
  });

  it("explains a clip Veo's filters refused, a failed operation and a rejected request", async () => {
    const request = async () => veoVideoClipProvider.generate({ image: await still(), motion: "m", durationSec: 4, aspect: "9:16", task: "t" }, VEO_CFG);
    const answer = (poll: unknown) =>
      (globalThis.fetch = (async (url: string | URL) => (String(url).endsWith(":predictLongRunning") ? new Response(JSON.stringify({ name: "operations/x" })) : new Response(JSON.stringify(poll)))) as typeof fetch);

    answer({ done: true, response: { generateVideoResponse: { raiMediaFilteredReasons: ["Blocked by safety filters"] } } });
    await assert.rejects(request, /Veo returned no clip: Blocked by safety filters/);
    answer({ done: true, error: { message: "quota exhausted" } });
    await assert.rejects(request, /Veo could not make the clip: quota exhausted/);
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 400 })) as typeof fetch;
    await assert.rejects(request, /Veo start 400: API key not valid/);
  });

  it("does not retry a failed clip: a second attempt would be billed again", async () => {
    process.env.VIDEO_CLIP_PROVIDER = "veo";
    process.env.VIDEO_CLIP_API_KEY = "k";
    let starts = 0;
    globalThis.fetch = (async () => (starts++, new Response("busy", { status: 503 }))) as typeof fetch;
    await assert.rejects(provideHeroClip({ image: await still(), motion: "m", durationSec: 4, aspect: "9:16" }), /Veo start 503/);
    assert.equal(starts, 1);
  });

  it("makes a local push-in without a network when VIDEO_CLIP_PROVIDER=mock", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.VIDEO_CLIP_PROVIDER = "mock";
    globalThis.fetch = (async () => {
      throw new Error("the mock must not use the network");
    }) as typeof fetch;
    const clip = await provideHeroClip({ image: await still(), motion: "m", durationSec: 3, aspect: "9:16" });
    assert.deepEqual({ provider: clip.provider, cost: clip.costUsd, seconds: clip.durationSec }, { provider: "mock", cost: 0, seconds: 3 });
    const file = path.join(tmp, "mock-clip.mp4");
    writeFileSync(file, clip.bytes);
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height", "-of", "json", file]).toString()) as { streams: { codec_name: string; width: number; height: number }[] };
    assert.deepEqual(probe.streams, [{ codec_name: "h264", width: 270, height: 480 }]);
  });
});

/* ---------------------------------- whole videos ---------------------------------- */

async function setupWorkspace(): Promise<Workspace> {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, {
    name: "SmileCare Dental",
    industry: "dental",
    location: "Varanasi, Uttar Pradesh",
    description: "Family dental clinic",
    handle: "@smilecare",
    followers: 1000,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
  } as never);
  const logo = await uploadImageAsset(ws.id, new Uint8Array(await sharp({ create: { width: 400, height: 160, channels: 4, background: "#0f766e" } }).png().toBuffer()), { type: "logo", description: "Logo", tags: [] });
  return repo.updateWorkspace(ws.id, { brand: { colors: ["#0f766e", "#f59e0b"], usp: "Painless dentistry", services: ["Teeth cleaning"], goals: ["More bookings"], logoAssetId: logo.id, tone: "friendly", musicEnabled: false } });
}

const TOPIC = { topic: "Why gums bleed while brushing", platform: "instagram" } as const;

describe("Video with an AI hero clip (offline)", () => {
  it("animates only the opening scene and still delivers a finished video", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.VIDEO_CLIP_PROVIDER = "mock";
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { ...TOPIC, heroClip: true } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");

    const scenes = imageGenerationSchema.parse(done!.stages.image_generation?.output).scenes;
    assert.ok(scenes.length >= 3);
    const [hero, ...rest] = scenes;
    assert.equal(hero.heroClip?.provider, "mock");
    assert.equal(hero.heroClip?.mock, true);
    assert.equal(hero.heroClipError, undefined);
    assert.ok(rest.every((s) => !s.heroClip && !s.heroClipError), "only the opening scene is animated");
    assert.ok((await (await getStorage()).get(hero.heroClip!.storagePath))!.length > 1000, "the clip is kept next to the picture");

    const c = compositionSchema.parse(done!.stages.composition?.output);
    assert.ok(c.video!.durationSec >= 15);
  });

  it("makes no clip unless the request asks for one", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.VIDEO_CLIP_PROVIDER = "mock";
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { ...TOPIC } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");
    assert.ok(imageGenerationSchema.parse(done!.stages.image_generation?.output).scenes.every((s) => !s.heroClip && !s.heroClipError));
  });

  it("keeps the picture and says why when the clip provider fails", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.VIDEO_CLIP_PROVIDER = "veo";
    process.env.VIDEO_CLIP_API_KEY = "bad-key";
    globalThis.fetch = (async (url: string | URL) =>
      String(url).includes("generativelanguage.googleapis.com") ? new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 400 }) : new Response("offline", { status: 503 })) as typeof fetch;
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { ...TOPIC, heroClip: true } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");
    const hero = imageGenerationSchema.parse(done!.stages.image_generation?.output).scenes[0];
    assert.equal(hero.heroClip, undefined);
    assert.match(hero.heroClipError ?? "", /API key not valid|placeholder/);
  });
});
