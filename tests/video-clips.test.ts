/**
 * Business video clips as scenes: which uploads can play, how they are ranked, the ffmpeg and
 * Shotstack instructions, a real render where the clip (not the still) is on screen, and a whole
 * offline video generation with a chosen clip. Rendering tests are skipped without ffmpeg.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { completeVideoUpload, createVideoUploadTarget } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { compositionSchema, qualityReportSchema, type Scene } from "../src/lib/pipeline/schemas";
import { isSceneAsset, isSceneClip, rankAssets, slotFit } from "../src/lib/pipeline/stages/asset-selection";
import { describeAssets, usableAssets } from "../src/lib/pipeline/stages/storyboard";
import { getStorage } from "../src/lib/storage";
import type { Asset, GenerationInput, Workspace } from "../src/lib/types";
import { buildFfmpegArgs, buildShotstackEdit, findFfmpeg, renderVideo, type TimelineScene, type VideoTimeline } from "../src/lib/video";
import { hasFfprobe } from "../src/lib/video/probe";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-video-clips-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
process.env.MUSIC_PROVIDER = "none";
process.env.TTS_PROVIDER = "none";
delete process.env.FFPROBE_PATH;
delete process.env.FFMPEG_PATH;
delete process.env.AI_PROVIDER;
delete process.env.VIDEO_RENDERER;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"]) delete process.env[k];
after(async () => rm(tmp, { recursive: true, force: true }));

const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => (String(url).includes("fonts.g") ? new Response("offline", { status: 503 }) : realFetch(url, init))) as typeof fetch;

/* ---------------------------------- selection rules ---------------------------------- */

function asset(over: Partial<Asset>): Asset {
  return {
    id: "a1",
    workspaceId: "ws",
    type: "video",
    source: "upload",
    storagePath: "ws/uploads/a.mp4",
    mimeType: "video/mp4",
    width: 1080,
    height: 1920,
    bytes: 1,
    durationSec: 8,
    posterPath: "ws/uploads/a-poster.jpg",
    description: "Dentist greeting a patient",
    tags: ["reception"],
    attribution: null,
    usageCount: 0,
    lastUsedAt: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    ...over,
  };
}

const reel = { template: "reel", durationSec: 4, textPosition: "bottom", visual: { description: "A dentist greeting a patient", preferredAssetTypes: [], imagePrompt: "", backgroundPrompt: "" } } as unknown as Scene;
const input: GenerationInput = { topic: "Greeting patients", platform: "instagram" };

describe("Which uploads can play as scenes", () => {
  it("needs a video with a size, a length of at least a second, and a poster frame", () => {
    assert.equal(isSceneClip(asset({})), true);
    assert.equal(isSceneClip(asset({ posterPath: null })), false, "no poster to design the text against");
    assert.equal(isSceneClip(asset({ durationSec: null })), false);
    assert.equal(isSceneClip(asset({ durationSec: 0.5 })), false);
    assert.equal(isSceneClip(asset({ type: "photo", mimeType: "image/jpeg" })), false);
  });

  it("counts clips for a video only", () => {
    assert.equal(isSceneAsset(asset({})), false, "an image post cannot use a clip");
    assert.equal(isSceneAsset(asset({}), true), true);
  });

  it("ranks portrait clips, leaves out 16:9 footage and clips that would look soft", () => {
    const portrait = asset({ id: "portrait" });
    const landscape = asset({ id: "landscape", width: 1920, height: 1080 });
    const small = asset({ id: "small", width: 540, height: 960 });
    const { shortlist } = rankAssets(reel, input, [portrait, landscape, small], true);
    assert.deepEqual(shortlist.map((c) => c.asset.id), ["portrait"]);
    assert.ok(slotFit(landscape, reel).kept < 0.4);
    const none = rankAssets(reel, input, [portrait], false);
    assert.deepEqual(none.shortlist, [], "no clips for image posts");
    assert.match(rankAssets(reel, input, [], true).emptyReason, /video clips/);
  });

  it("prefers a clip that lasts the whole scene", () => {
    const long = asset({ id: "long", durationSec: 9 });
    const short = asset({ id: "short", durationSec: 2 });
    const { shortlist } = rankAssets(reel, input, [short, long], true);
    assert.equal(shortlist[0].asset.id, "long");
  });

  it("tells the storyboard about clips only for videos", () => {
    const clip = asset({ description: "Reception" });
    assert.equal(usableAssets([clip]).length, 0);
    assert.equal(usableAssets([clip], true).length, 1);
    assert.match(describeAssets([clip]), /1 video[\s\S]*video clip \(8 s\): Reception/);
  });
});

/* ---------------------------------- renderer instructions ---------------------------------- */

const picture = { bytes: new Uint8Array([1]), mimeType: "image/jpeg" as const, width: 100, height: 100 };
const scene = (over: Partial<TimelineScene> = {}): TimelineScene => ({ id: "s1", durationSec: 4, background: picture, motion: "zoom-in", overlay: null, overlayInSec: 0, overlayFadeSec: 0, ...over });
const timeline = (scenes: TimelineScene[]): VideoTimeline => ({ width: 1080, height: 1920, fps: 30, transitionSec: 0.5, scenes });

describe("Clip scenes in the renderers", () => {
  it("ffmpeg: cover-crops the clip, holds its last frame, cuts it to the scene, and drops its sound", () => {
    const args = buildFfmpegArgs(
      timeline([scene({ clip: { storagePath: "x", durationSec: 6, trimStartSec: 1 } }), scene({ id: "s2" })]),
      [{ background: "bg0.jpg", overlay: null, clip: { source: "/clips/a.mp4", trimStartSec: 1, durationSec: 6 } }, { background: "bg1.jpg", overlay: null }],
      "out.mp4",
    );
    const i = args.indexOf("/clips/a.mp4");
    assert.deepEqual(args.slice(i - 5, i + 1), ["-ss", "1", "-t", "4.25", "-i", "/clips/a.mp4"], "plays from the trim point, for no more than the scene needs");
    const graph = args[args.indexOf("-filter_complex") + 1];
    assert.match(graph, /\[0:v\]fps=30,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,.*yuv420p,setsar=1,tpad=stop_mode=clone:stop=\d+,trim=end_frame=120,setpts=PTS-STARTPTS\[b0\]/);
    assert.match(graph, /\[\d:v\].*zoompan=.*\[b1\]/, "the other scene is still a moving picture");
    assert.equal(args.filter((a) => a === "-map").length, 1, "only the picture is mapped: the clip's own audio never reaches the file");
  });

  it("ffmpeg: holds the last frame for as long as a short clip falls short", () => {
    const args = buildFfmpegArgs(timeline([scene({ durationSec: 5 })]), [{ background: "bg.jpg", overlay: null, clip: { source: "c.mp4", trimStartSec: 0, durationSec: 2 } }], "out.mp4");
    const graph = args[args.indexOf("-filter_complex") + 1];
    // 5 s = 150 frames, the clip supplies 60 of them.
    assert.match(graph, /tpad=stop_mode=clone:stop=92,trim=end_frame=150/);
  });

  it("shotstack: plays the clip muted from the trim point, with no camera move", () => {
    const edit = buildShotstackEdit(timeline([scene({ clip: { storagePath: "x", durationSec: 6, trimStartSec: 1.5 } }), scene({ id: "s2" })]), [{ background: "https://bg0", overlay: null, clip: "https://clip" }, { background: "https://bg1", overlay: null }]);
    const clips = edit.timeline.tracks.flatMap((t) => t.clips) as { asset: Record<string, unknown>; effect?: string }[];
    const video = clips.find((c) => c.asset.type === "video")!;
    assert.deepEqual(video.asset, { type: "video", src: "https://clip", trim: 1.5, volume: 0 });
    assert.equal(video.effect, undefined);
    assert.equal(clips.find((c) => c.asset.src === "https://bg1")?.effect, "zoomInSlow", "pictures keep their motion");
  });
});

/* ---------------------------------- real renders ---------------------------------- */

function makeClip(name: string, color: string, seconds: number, size = "360x640"): string {
  const file = path.join(tmp, name);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${color}:s=${size}:r=30:d=${seconds}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", file]);
  return file;
}

/** The colour (r,g,b) of the pixel at (x, y) of the frame at `atSec`. */
function pixelAt(video: string, atSec: number, x: number, y: number): number[] {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-ss", String(atSec), "-i", video, "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  return [...raw.subarray(0, 3)];
}

describe("Rendering a clip scene", () => {
  it("shows the clip where the still would be, then the next picture", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const storage = await getStorage();
    await storage.put("ws/uploads/red.mp4", new Uint8Array(await sharp({ create: { width: 1, height: 1, channels: 3, background: "#000" } }).jpeg().toBuffer()), "video/mp4"); // placeholder, replaced below
    const file = makeClip("red.mp4", "red", 2);
    const { readFileSync } = await import("node:fs");
    await storage.put("ws/uploads/red.mp4", new Uint8Array(readFileSync(file)), "video/mp4");

    const blue = new Uint8Array(await sharp({ create: { width: 360, height: 640, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
    const still = { bytes: blue, mimeType: "image/jpeg" as const, width: 360, height: 640 };
    const timelineOf = (clip: boolean): VideoTimeline => ({
      width: 360,
      height: 640,
      fps: 30,
      transitionSec: 0.5,
      scenes: [
        { id: "a", durationSec: 3, background: still, motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0, clip: clip ? { storagePath: "ws/uploads/red.mp4", durationSec: 2, trimStartSec: 0 } : null },
        { id: "b", durationSec: 3, background: still, motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0 },
      ],
    });

    const withClip = await renderVideo(timelineOf(true), { publishFolder: "ws/render-test" });
    const out = path.join(tmp, "with-clip.mp4");
    writeFileSync(out, withClip.bytes);
    const [r, g, b] = pixelAt(out, 1, 180, 320);
    assert.ok(r > 180 && g < 90 && b < 90, `the clip is on screen at 1 s: rgb(${r},${g},${b})`);
    // The clip is 2 s long in a 3 s scene; the cross-fade into the next scene starts at 2.5 s.
    const [r2] = pixelAt(out, 2.3, 180, 320);
    assert.ok(r2 > 180, `the clip's last frame is held after it ends: ${r2}`);
    const [r3, , b3] = pixelAt(out, 5, 180, 320);
    assert.ok(b3 > 180 && r3 < 90, "then the still picture of the next scene");

    const stillOnly = await renderVideo(timelineOf(false), { publishFolder: "ws/render-test" });
    writeFileSync(path.join(tmp, "still.mp4"), stillOnly.bytes);
    const [r4, , b4] = pixelAt(path.join(tmp, "still.mp4"), 1, 180, 320);
    assert.ok(b4 > 180 && r4 < 90, "without the clip the scene is the blue picture");
  });

  it("falls back to the still when the clip's file is gone", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const blue = new Uint8Array(await sharp({ create: { width: 360, height: 640, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
    const result = await renderVideo(
      { width: 360, height: 640, fps: 30, transitionSec: 0, scenes: [{ id: "a", durationSec: 2, background: { bytes: blue, mimeType: "image/jpeg", width: 360, height: 640 }, motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0, clip: { storagePath: "ws/uploads/missing.mp4", durationSec: 2, trimStartSec: 0 } }] },
      { publishFolder: "ws/render-test2" },
    );
    const out = path.join(tmp, "missing.mp4");
    writeFileSync(out, result.bytes);
    const [r, , b] = pixelAt(out, 1, 180, 320);
    assert.ok(b > 180 && r < 90);
  });
});

/* ---------------------------------- whole video ---------------------------------- */

async function newWorkspace(): Promise<Workspace> {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "SmileCare Dental", industry: "dental", location: "Varanasi, Uttar Pradesh", description: "Family dental clinic", handle: "@smilecare", followers: 1000, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
  return repo.updateWorkspace(ws.id, { brand: { colors: ["#0f766e", "#f59e0b"], usp: "Painless dentistry", services: ["Teeth cleaning"], goals: ["More bookings"] } });
}

describe("A video made with the business's own clip (offline)", () => {
  it("opens with the chosen clip and says so", async (t) => {
    if (!(await findFfmpeg()) || !(await hasFfprobe())) return t.skip("ffmpeg/ffprobe are not installed");
    const repo = await getRepository();
    const ws = await newWorkspace();
    const storage = await getStorage();
    const { path: p } = await createVideoUploadTarget(ws.id, "video/mp4", 100);
    const { readFileSync } = await import("node:fs");
    await storage.put(p, new Uint8Array(readFileSync(makeClip("green.mp4", "#00cc00", 8, "540x960"))), "video/mp4");
    const clip = await completeVideoUpload(ws.id, { path: p, contentType: "video/mp4", description: "Dentist greeting a patient at reception", tags: ["reception"] });

    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Greeting every patient", platform: "instagram", assetIds: [clip.id] } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");

    const choice = JSON.parse(JSON.stringify(done!.stages.asset_selection?.output)).scenes[0];
    assert.equal(choice.assetId, clip.id);
    assert.equal(choice.method, "user");

    const c = compositionSchema.parse(done!.stages.composition?.output);
    const file = path.join(tmp, "whole.mp4");
    writeFileSync(file, (await storage.get((await repo.getAsset(ws.id, c.assetId))!.storagePath))!);
    // Mid-screen is clear of the text at the bottom: green clip, not the generated placeholder.
    const [r, g, b] = pixelAt(file, 1.5, 540, 700);
    assert.ok(g > 120 && g > r * 1.5 && g > b * 1.5, `the clip plays in the first scene: rgb(${r},${g},${b})`);

    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.passed, true, JSON.stringify(qc.checks.filter((x) => x.status === "fail")));
    assert.equal((await repo.getAsset(ws.id, clip.id))?.usageCount, 1, "the clip is counted as used");
  });
});
