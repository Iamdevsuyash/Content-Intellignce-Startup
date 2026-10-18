/**
 * Short-video format: timing, storyboard building, copy edits, the renderer layer (ffmpeg filter
 * graph, Shotstack edit and polling with a stubbed `fetch`, renderer selection), video quality
 * checks, and the whole pipeline offline — profile + assets + topic → a stored 1080×1920 MP4.
 * Rendering tests use the local ffmpeg and are skipped when it is not installed.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import sharp from "sharp";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { RegenerateError, createRegeneration, keepScenesInstruction, runGeneration } from "../src/lib/pipeline/orchestrator";
import {
  VIDEO_DURATION,
  VIDEO_TRANSITION_SEC,
  compositionSchema,
  copyReviewSchema,
  imageGenerationSchema,
  qualityReportSchema,
  storyboardSchema,
  VIDEO_STYLES,
  VIDEO_STYLE_IDS,
  videoScriptSchema,
  videoStoryboardDraftSchema,
  type VideoScript,
} from "../src/lib/pipeline/schemas";
import { reviewChecks, ruleChecks, summarize } from "../src/lib/pipeline/stages/quality-check";
import { mockVideoScript } from "../src/lib/pipeline/stages/video-script";
import { END_CARD_SEC, applyScriptToVideoStoryboard, buildVideoStoryboard, mockVideoStoryboardDraft, planVideoTiming } from "../src/lib/pipeline/stages/video-storyboard";
import { parseRange } from "../src/lib/http-range";
import { getStorage } from "../src/lib/storage";
import { DEFAULT_DETAILS, type Workspace } from "../src/lib/types";
import { buildFfmpegArgs, buildShotstackEdit, createShotstackRenderer, describeVideoRenderer, findFfmpeg, sceneStarts, timelineDuration, type VideoTimeline } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-video-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
delete process.env.AI_PROVIDER;
// Music has its own tests (music.test.ts); a key in the developer's shell must not reach a real provider here.
process.env.MUSIC_PROVIDER = "none";
delete process.env.VIDEO_RENDERER;
delete process.env.SHOTSTACK_API_KEY;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) delete process.env[k];

const realFetch = globalThis.fetch;
const realWarn = console.warn;

function offlineFetch() {
  globalThis.fetch = (async (url: string | URL) => {
    if (String(url).includes("fonts.g")) return new Response("offline", { status: 503 });
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
}

before(() => {
  offlineFetch();
  console.warn = () => undefined;
});
afterEach(() => offlineFetch());
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const ws = {
  id: "ws_video",
  name: "SmileCare Dental",
  industry: "dental",
  location: "Varanasi, Uttar Pradesh",
  handle: "@smilecare",
  brand: { colors: ["#0f766e"], logoAssetId: "logo_1", services: ["Root canal treatment", "Teeth cleaning"], usp: "Painless dentistry", goals: ["More bookings"], tone: "friendly", language: "English" },
  details: DEFAULT_DETAILS,
} as unknown as Workspace;

const script: VideoScript = videoScriptSchema.parse({
  headline: "Why do gums bleed?",
  beats: ["Plaque at the gumline irritates the gums", "Gentle brushing and flossing calm them down", "A quick check-up catches it early"],
  supportingLine: "Same-day appointments in Varanasi",
  cta: "Book your visit",
  caption: "Bleeding gums are common and usually an early, reversible sign of gum inflammation.",
  hashtags: ["gumhealth", "dentist", "varanasi"],
  altText: "A short video about bleeding gums.",
});

const visual = (n: number) => ({ description: `Dental clinic shot number ${n}`, preferredAssetTypes: ["photo"], imagePrompt: `A bright dental clinic, shot ${n}` });
const draft = (n: number) =>
  videoStoryboardDraftSchema.parse({ scenes: Array.from({ length: n }, (_, i) => ({ visual: visual(i + 1), motion: "zoom-out", textPosition: "bottom", colorScheme: "dark" })), endCardScheme: "brand" });

describe("Video timing", () => {
  it("keeps every video inside 15–30 s and gives longer lines more time", () => {
    const short = "Gums bleed?";
    const long = "Plaque along the gumline irritates the gums and makes them bleed";
    for (let n = 2; n <= 5; n++) {
      for (const text of [short, long]) {
        const lines = Array.from({ length: n }, (_, i) => (i === 1 ? long : text));
        const t = planVideoTiming(lines);
        const total = t.scenes.reduce((s, d) => s + d, 0) + t.endCard - n * VIDEO_TRANSITION_SEC;
        assert.ok(total >= VIDEO_DURATION.min && total <= VIDEO_DURATION.max, `${n} × ${text.length} chars: ${total}s`);
        assert.ok(t.scenes.every((d) => d >= 2), "every line stays on screen long enough to read");
        if (text === short && n > 2) assert.ok(t.scenes[1] > t.scenes[2], "the long line gets more time");
      }
    }
  });
});

describe("Video script and storyboard", () => {
  it("mock script is schema-valid and built from the business profile", () => {
    const s = mockVideoScript(ws, { topic: "Why gums bleed while brushing", platform: "instagram" }, "friendly");
    assert.ok(s.beats.length >= 2 && s.beats.length <= 4);
    assert.ok(s.beats.some((b) => b.includes("Varanasi") || b.includes("SmileCare")));
    assert.match(s.altText, /video/);
  });

  it("builds one reel scene per line plus a closing card, with text from the script", () => {
    const board = buildVideoStoryboard(draft(4), script, ws);
    assert.equal(board.format, "video");
    assert.deepEqual([board.width, board.height], [1080, 1920]);
    assert.equal(board.scenes.length, 4);
    assert.deepEqual(
      board.scenes.map((s) => s.textZones.map((z) => z.text)),
      [[script.headline], ...script.beats.map((b) => [b])],
    );
    for (const s of board.scenes) {
      assert.equal(s.template, "reel");
      assert.equal(s.logoPlacement, "none");
      assert.match(s.visual.backgroundPrompt, /Vertical 9:16 composition/);
      assert.ok(s.durationSec && s.durationSec > 0);
    }
    assert.deepEqual(
      board.endCard?.textZones.map((z) => [z.role, z.text]),
      [
        ["headline", "SmileCare Dental"],
        ["supporting", script.supportingLine],
        ["cta", script.cta],
      ],
    );
    assert.equal(board.endCard?.showLogo, true);
    assert.equal(board.endCard?.durationSec, END_CARD_SEC);
  });

  it("expands a named style into the scene layout and transition", () => {
    for (const style of VIDEO_STYLE_IDS) {
      const board = buildVideoStoryboard({ ...draft(4), style }, script, ws);
      assert.ok(board.scenes.every((s) => s.template === VIDEO_STYLES[style].template), style);
      assert.equal(board.transition, VIDEO_STYLES[style].transition, style);
      assert.match(board.scenes[0].visual.backgroundPrompt, /Vertical 9:16 composition/, style);
    }
    assert.equal(draft(4).style, "classic", "an omitted style is the safe default");
    assert.equal(storyboardSchema.parse({ ...buildVideoStoryboard(draft(4), script, ws), transition: undefined }).transition, undefined, "storyboards stored before styles still parse");
  });

  it("keeps the style through a copy edit, and the offline draft picks one from the tone", () => {
    const board = buildVideoStoryboard({ ...draft(4), style: "bold" }, script, ws);
    const next = applyScriptToVideoStoryboard(board, { ...script, beats: [script.beats[0], "Floss once a day, gently, before bed tonight", script.beats[2]] });
    assert.equal(next.transition, "wipe");
    assert.ok(next.scenes.every((s) => s.template === "reel-card"));
    const input = { topic: "Diwali offer", platform: "instagram" as const };
    assert.equal(mockVideoStoryboardDraft(ws, { ...input, tone: "urgent" }, script, []).style, "bold");
    assert.equal(mockVideoStoryboardDraft(ws, { ...input, tone: "witty" }, script, []).style, "dynamic");
    assert.equal(mockVideoStoryboardDraft(ws, input, script, []).style, "classic", "the friendly brand tone gets the default");
  });

  it("repeats the last visual with a different motion when the model plans too few scenes", () => {
    const board = buildVideoStoryboard(draft(2), script, ws);
    assert.equal(board.scenes.length, 4);
    assert.equal(board.scenes[3].visual.description, board.scenes[1].visual.description);
    assert.notEqual(board.scenes[3].motion, "zoom-out");
  });

  it("asks a copy-only rewrite to keep every line on the picture drawn for it", () => {
    const board = buildVideoStoryboard(draft(4), script, ws);
    const instruction = keepScenesInstruction(board);
    assert.match(instruction, /^Keep exactly 3 beats, in the same order/);
    const at = board.scenes.map((s, i) => instruction.indexOf(`${i ? `beat ${i}` : "hook"}: ${s.visual.description}`));
    assert.ok(at.every((p, i) => p > (at[i - 1] ?? -1)), instruction);
  });

  it("re-typesets and re-times edited copy, and refuses a different number of lines", () => {
    const board = buildVideoStoryboard(draft(4), script, ws);
    const edited = { ...script, beats: [script.beats[0], "Floss once a day, gently, before bed tonight", script.beats[2]] };
    const next = applyScriptToVideoStoryboard(board, edited);
    assert.equal(next.scenes[2].textZones[0].text, edited.beats[1]);
    assert.equal(next.scenes[2].visual.imagePrompt, board.scenes[2].visual.imagePrompt, "pictures are kept");
    assert.equal(next.endCard?.textZones[0].text, "SmileCare Dental");
    assert.throws(() => applyScriptToVideoStoryboard(board, { ...script, beats: script.beats.slice(0, 2) }), /3 scene lines but the storyboard has 4/);
  });
});

/* ---------------------------------- renderers ---------------------------------- */

const img = (w: number, h: number, mimeType: "image/jpeg" | "image/png" = "image/jpeg") => ({ bytes: new Uint8Array([1]), mimeType, width: w, height: h });
const timeline: VideoTimeline = {
  width: 1080,
  height: 1920,
  fps: 30,
  transitionSec: 0.5,
  scenes: [
    { id: "scene-1", durationSec: 4, background: img(2160, 3840), motion: "zoom-in", overlay: img(1080, 1920, "image/png"), overlayInSec: 0, overlayFadeSec: 0 },
    { id: "scene-2", durationSec: 5, background: img(2160, 3840), motion: "pan-left", overlay: img(1080, 1920, "image/png"), overlayInSec: 0.35, overlayFadeSec: 0.5 },
    { id: "end-card", durationSec: 3.5, background: img(1080, 1920), motion: "none", overlay: img(1080, 1920, "image/png"), overlayInSec: 0.3, overlayFadeSec: 0.5 },
  ],
};

describe("Video renderers", () => {
  it("timeline maths: scenes overlap by the cross-fade", () => {
    assert.deepEqual(sceneStarts(timeline), [0, 3.5, 8]);
    assert.equal(timelineDuration(timeline), 11.5);
  });

  it("ffmpeg: motion per scene, overlay fade-ins and cross-fades at the right offsets", () => {
    const files = timeline.scenes.map((_, k) => ({ background: `/t/bg${k}.jpg`, overlay: `/t/ov${k}.png` }));
    const args = buildFfmpegArgs(timeline, files, "/t/out.mp4", { preset: "veryfast", threads: 2 });
    const graph = args[args.indexOf("-filter_complex") + 1];
    assert.equal(args.filter((a) => a === "-i").length, 6);
    assert.equal(graph.match(/zoompan=/g)?.length, 3);
    assert.match(graph, /\[0:v\]scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,zoompan=z='1\+0\.1\*on\/119'/, "scene 1 zooms in over its 120 frames");
    assert.match(graph, /x='\(iw-iw\/zoom\)\*\(1-on\/149\)'/, "scene 2 pans left");
    assert.ok(!/\[1:v\][^;]*fade=/.test(graph), "the opening line shows from the first frame");
    assert.match(graph, /\[3:v\][^;]*fade=t=in:st=0\.35:d=0\.5:alpha=1/);
    assert.match(graph, /\[s0\]\[s1\]xfade=transition=fade:duration=0\.5:offset=3\.5\[x1\]/);
    assert.match(graph, /\[x1\]\[s2\]xfade=transition=fade:duration=0\.5:offset=8\[v\]/);
    assert.deepEqual(args.slice(-3), ["-movflags", "+faststart", "/t/out.mp4"]);
    assert.ok(args.includes("libx264") && args.includes("yuv420p"));
  });

  it("ffmpeg and shotstack: the timeline's transition replaces the cross-fade", () => {
    const files = timeline.scenes.map((_, k) => ({ background: `/t/bg${k}.jpg`, overlay: null }));
    const urls = timeline.scenes.map((_, k) => ({ background: `https://s/bg${k}`, overlay: null }));
    for (const [transition, xfade, shot] of [["slide", "slideleft", "slideLeft"], ["wipe", "wipeleft", "wipeLeft"]] as const) {
      const t = { ...timeline, transition };
      const graph = buildFfmpegArgs(t, files, "/t/out.mp4")[buildFfmpegArgs(t, files, "/t/out.mp4").indexOf("-filter_complex") + 1];
      assert.match(graph, new RegExp(`\\[s0\\]\\[s1\\]xfade=transition=${xfade}:duration=0\\.5:offset=3\\.5`), transition);
      const clips = buildShotstackEdit(t, urls).timeline.tracks.map((tr) => tr.clips[0] as { transition?: { in: string } });
      assert.deepEqual(clips[1].transition, { in: shot }, transition);
      assert.equal(clips[2].transition, undefined, "the first scene does not transition in");
    }
  });

  it("shotstack: later scenes on higher tracks, motion effects and fades", () => {
    const urls = timeline.scenes.map((_, k) => ({ background: `https://s/bg${k}`, overlay: `https://s/ov${k}` }));
    const edit = buildShotstackEdit(timeline, urls);
    assert.deepEqual(edit.output, { format: "mp4", fps: 30, size: { width: 1080, height: 1920 } });
    const clips = edit.timeline.tracks.map((t) => t.clips[0] as Record<string, unknown> & { asset: { src: string } });
    assert.deepEqual(
      clips.map((c) => c.asset.src),
      ["https://s/ov2", "https://s/bg2", "https://s/ov1", "https://s/bg1", "https://s/ov0", "https://s/bg0"],
    );
    assert.equal(clips[5].effect, "zoomInSlow");
    assert.equal(clips[5].transition, undefined, "the first scene does not fade in");
    assert.deepEqual(clips[3].transition, { in: "fade" });
    assert.equal(clips[3].start, 3.5);
    assert.equal(clips[2].start, 3.85, "scene 2's text appears after the cross-fade");
    assert.equal(clips[1].effect, undefined, "the closing card stays still");
  });

  it("shotstack: publishes inputs, polls until done and downloads the MP4", async () => {
    const published: string[] = [];
    const seen: { url: string; method: string; key: string | null; body?: unknown }[] = [];
    let polls = 0;
    globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
      const u = String(url);
      seen.push({ url: u, method: init.method ?? "GET", key: new Headers(init.headers).get("x-api-key"), body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (u === "https://api.shotstack.io/edit/stage/render") return Response.json({ success: true, response: { id: "r-1" } }, { status: 201 });
      if (u === "https://api.shotstack.io/edit/stage/render/r-1") {
        polls++;
        return Response.json({ success: true, response: polls < 3 ? { status: polls === 1 ? "queued" : "rendering" } : { status: "done", url: "https://cdn.test/r-1.mp4" } });
      }
      if (u === "https://cdn.test/r-1.mp4") return new Response(new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]));
      throw new Error(`unexpected fetch ${u}`);
    }) as typeof fetch;

    const renderer = createShotstackRenderer({ apiKey: "ss-key", env: "stage", pollMs: 1 });
    const out = await renderer.render(timeline, {
      publish: async (name) => {
        published.push(name);
        return `https://storage.test/${name}`;
      },
    });
    assert.equal(published.length, 6);
    assert.equal(out.renderer, "shotstack");
    assert.equal(out.bytes.length, 8);
    assert.equal(out.durationSec, 11.5);
    assert.equal(out.costUsd, 0, "the sandbox is free");
    assert.equal(seen[0].method, "POST");
    assert.equal(seen[0].key, "ss-key");
    assert.equal((seen[0].body as { timeline: { tracks: unknown[] } }).timeline.tracks.length, 6);
    assert.equal(polls, 3);
  });

  it("shotstack: explains when storage cannot hand out URLs, and surfaces failed renders", async () => {
    const renderer = createShotstackRenderer({ apiKey: "k", pollMs: 1 });
    await assert.rejects(renderer.render(timeline, { publish: async () => null }), /signed URLs/);

    globalThis.fetch = (async (url: string | URL) =>
      String(url).endsWith("/render")
        ? Response.json({ response: { id: "r-2" } }, { status: 201 })
        : Response.json({ response: { status: "failed", error: "Asset could not be fetched" } })) as typeof fetch;
    await assert.rejects(renderer.render(timeline, { publish: async (n) => `https://s/${n}` }), /Asset could not be fetched/);
  });

  it("picks the renderer from configuration", async () => {
    const saved = { r: process.env.VIDEO_RENDERER, k: process.env.SHOTSTACK_API_KEY, f: process.env.FFMPEG_PATH };
    try {
      process.env.VIDEO_RENDERER = "shotstack";
      assert.match((await describeVideoRenderer()).reason, /needs SHOTSTACK_API_KEY/);
      process.env.SHOTSTACK_API_KEY = "k";
      assert.deepEqual(await describeVideoRenderer(), { available: true, renderer: "shotstack", reason: "Shotstack (stage)" });
      process.env.VIDEO_RENDERER = "canva";
      assert.equal((await describeVideoRenderer()).available, false);
      process.env.VIDEO_RENDERER = "auto";
      process.env.FFMPEG_PATH = path.join(tmp, "no-such-ffmpeg");
      assert.equal((await describeVideoRenderer()).renderer, "shotstack", "falls back to Shotstack without ffmpeg");
      delete process.env.SHOTSTACK_API_KEY;
      const none = await describeVideoRenderer();
      assert.equal(none.available, false);
      assert.match(none.reason, /install ffmpeg/);
    } finally {
      for (const [k, v] of [["VIDEO_RENDERER", saved.r], ["SHOTSTACK_API_KEY", saved.k], ["FFMPEG_PATH", saved.f]] as const) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });
});

describe("Byte ranges for video playback", () => {
  it("parses single ranges and rejects unsatisfiable ones", () => {
    assert.equal(parseRange(null, 100), null);
    assert.equal(parseRange("items=0-1", 100), null);
    assert.deepEqual(parseRange("bytes=0-", 100), { start: 0, end: 99 });
    assert.deepEqual(parseRange("bytes=10-19", 100), { start: 10, end: 19 });
    assert.deepEqual(parseRange("bytes=90-500", 100), { start: 90, end: 99 }, "clamped to the file");
    assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 }, "suffix range");
    assert.equal(parseRange("bytes=100-", 100), "invalid");
    assert.equal(parseRange("bytes=20-10", 100), "invalid");
  });
});

/* ---------------------------------- pipeline ---------------------------------- */

async function setupWorkspace(): Promise<{ ws: Workspace; photoId: string }> {
  const repo = await getRepository();
  let w = await repo.createWorkspace(`usr_${Math.random()}`, {
    name: "SmileCare Dental",
    industry: "dental",
    location: "Varanasi, Uttar Pradesh",
    description: "Family dental clinic",
    handle: "@smilecare",
    followers: 1000,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
  } as never);
  const logoPng = new Uint8Array(await sharp({ create: { width: 400, height: 160, channels: 4, background: "#0f766e" } }).png().toBuffer());
  const logo = await uploadImageAsset(w.id, logoPng, { type: "logo", description: "Logo", tags: [] });
  w = await repo.updateWorkspace(w.id, {
    brand: { colors: ["#0f766e", "#f59e0b"], usp: "Painless dentistry with same-day appointments", services: ["Teeth cleaning"], goals: ["More appointment bookings"], logoAssetId: logo.id },
  });
  const photo = new Uint8Array(await sharp({ create: { width: 1600, height: 2400, channels: 3, background: "#d9e4ea" } }).jpeg().toBuffer());
  const p = await uploadImageAsset(w.id, photo, { type: "photo", description: "Dentist explaining gum care to a patient in our clinic", tags: ["gums", "dentist", "clinic"] });
  return { ws: w, photoId: p.id };
}

const input = { topic: "Why gums bleed while brushing", platform: "instagram" as const };

function probe(bytes: Uint8Array) {
  const file = path.join(tmp, `probe-${Math.random()}.mp4`);
  writeFileSync(file, bytes);
  const out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,codec_name,pix_fmt:format=duration", "-of", "json", file]).toString();
  const json = JSON.parse(out) as { streams: { width: number; height: number; codec_name: string; pix_fmt: string }[]; format: { duration: string } };
  return { ...json.streams[0], duration: Number(json.format.duration) };
}

describe("Video pipeline (offline)", () => {
  it("turns profile + assets + topic into a stored, branded 1080×1920 MP4", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const repo = await getRepository();
    const { ws: w, photoId } = await setupWorkspace();
    const gen = await repo.createGeneration(w.id, { format: "video", input });

    const done = await runGeneration(w.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");

    const storyboard = storyboardSchema.parse(done!.stages.storyboard?.output);
    assert.equal(storyboard.format, "video");
    assert.ok(storyboard.scenes.length >= 3);

    // The business photo fills one scene; the others are generated (mock provider offline).
    const images = imageGenerationSchema.parse(done!.stages.image_generation?.output);
    assert.equal(images.scenes.filter((s) => s.source === "asset" && s.assetId === photoId).length, 1);
    assert.equal(images.scenes.filter((s) => s.source === "generated").length, storyboard.scenes.length - 1);

    const composition = compositionSchema.parse(done!.stages.composition?.output);
    assert.equal(done!.outputAssetId, composition.assetId);
    assert.equal(composition.mimeType, "video/mp4");
    assert.equal(composition.video?.renderer, "ffmpeg");
    assert.equal(composition.video?.scenes.length, storyboard.scenes.length);
    assert.equal(composition.video?.endCard?.report.logoPlaced, true, "logo on the closing card");
    for (const s of composition.video!.scenes) assert.ok(s.report.textContrast >= 4.5, `${s.sceneId} contrast ${s.report.textContrast}`);
    assert.equal(done!.stages.composition?.provider, "ffmpeg");
    assert.deepEqual(composition.video?.footer, { doctor: false, contact: false, aiMark: false, registration: false, heightPx: 0, stripSec: 0, markSec: 0 }, "no details, no facts layers (see video-facts.test.ts)");

    const asset = await repo.getAsset(w.id, composition.assetId);
    assert.equal(asset?.mimeType, "video/mp4");
    const bytes = await (await getStorage()).get(asset!.storagePath);
    const info = probe(bytes!);
    assert.deepEqual([info.width, info.height, info.codec_name, info.pix_fmt], [1080, 1920, "h264", "yuv420p"]);
    assert.ok(Math.abs(info.duration - composition.video!.durationSec) < 0.15, `${info.duration} vs ${composition.video!.durationSec}`);
    assert.ok(info.duration >= VIDEO_DURATION.min && info.duration <= VIDEO_DURATION.max, String(info.duration));

    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.passed, true, JSON.stringify(qc.checks.filter((c) => c.status === "fail")));
    for (const id of ["duration", "dimensions", "text_accuracy", "text_fit", "cta_present", "logo"]) assert.equal(qc.checks.find((c) => c.id === id)?.status, "pass", id);
    assert.ok(qc.checks.some((c) => c.id === "image_source_2"), "image checks are per scene");
    assert.equal(new Set(qc.checks.map((c) => c.id)).size, qc.checks.length, "check ids are unique");

    // Edited lines re-render the same pictures as a new version; the number of lines is fixed.
    const v1Script = videoScriptSchema.parse(done!.stages.script?.output);
    const beats = v1Script.beats.map((b, i) => (i === 0 ? "Gentle care, every single visit" : b));
    const v2draft = await createRegeneration(w.id, done!.id, { fromStage: "composition", edits: { beats } });
    const v2 = (await runGeneration(w.id, v2draft.id))!;
    assert.equal(v2.status, "completed", v2.error ?? "");
    assert.equal(storyboardSchema.parse(v2.stages.storyboard?.output).scenes[1].textZones[0].text, "Gentle care, every single visit");
    assert.equal(v2.stages.image_generation?.attempts, 1, "no new pictures are paid for");
    assert.notEqual(v2.outputAssetId, done!.outputAssetId);
    await assert.rejects(createRegeneration(w.id, done!.id, { fromStage: "composition", edits: { beats: beats.slice(0, 1).concat(beats) } }), RegenerateError);
  });

  it("reports a misspelt business name as a profile fix instead of sending the video back", () => {
    const review = copyReviewSchema.parse({
      scores: { relevance: 5, brand: 4, clarity: 3, safety: 5 },
      issues: [
        { severity: "major", stage: "profile", problem: "Spelling mistake in the closing card headline: 'SmileCare Dentl'.", fix: "Correct it to 'SmileCare Dental'." },
        { severity: "minor", stage: "script", problem: "The caption could be tighter.", fix: "Cut the second sentence." },
      ],
    });
    const checks = reviewChecks(review);
    assert.deepEqual(
      checks.map((c) => [c.label, c.status]),
      [
        ["Business profile", "warn"],
        ["Copy review: suggestion", "warn"],
      ],
    );
    assert.match(checks[0].detail, /correct it in Settings → Business & brand/);
    const report = summarize(checks, review);
    assert.equal(report.passed, true);
    assert.equal(report.retryStage, null);
  });

  it("flags a video outside 15–30 s and copy that differs from the script", async () => {
    const board = buildVideoStoryboard(draft(4), script, ws);
    const report = { template: "reel" as const, palette: {}, textColor: "#fff", textContrast: 6, ctaContrast: 6, scrimOpacity: 0.5, text: [{ role: "headline", fontSize: 80, lines: 2 }], logoPlaced: false, fontsMissing: [], renderMs: 1 };
    const composition = compositionSchema.parse({
      assetId: "a",
      storagePath: "p",
      mimeType: "video/mp4",
      width: 1080,
      height: 1920,
      bytes: 5_000_000,
      report,
      video: {
        durationSec: 41,
        fps: 30,
        renderer: "ffmpeg",
        renderMs: 1,
        scenes: board.scenes.map((s) => ({ sceneId: s.id, startSec: 0, durationSec: 4, report })),
        endCard: { startSec: 20, durationSec: 3.5, report: { ...report, template: "end-card" as const, logoPlaced: true } },
      },
    });
    const tampered = { ...board, scenes: board.scenes.map((s, i) => (i === 2 ? { ...s, textZones: [{ role: "headline" as const, text: "Something else" }] } : s)) };
    const check = (storyboard: typeof board, comp: typeof composition) =>
      new Map(
        ruleChecks({
          workspace: ws,
          input,
          script,
          storyboard,
          selection: { scenes: board.scenes.map((s) => ({ sceneId: s.id, source: "generate" as const, assetId: null, method: "rules" as const, reason: "x", candidates: [] })), logoAssetId: "logo_1" },
          images: { scenes: board.scenes.map((s) => ({ sceneId: s.id, source: "generated" as const, assetId: null, storagePath: "x", mimeType: "image/png", width: 1, height: 1, provider: "mock", model: "mock", mock: true, costUsd: 0, attempts: 1 })) },
          composition: comp,
        }).map((c) => [c.id, c]),
      );
    const byId = check(tampered, composition);
    assert.equal(byId.get("duration")?.status, "fail");
    assert.equal(byId.get("duration")?.stage, "storyboard");
    assert.equal(byId.get("text_accuracy")?.status, "fail");
    assert.match(byId.get("text_accuracy")!.detail, /scene 3/);
    assert.equal(byId.get("logo")?.status, "pass");

    // With a voiceover, scenes stretch to fit it: a long video means shorter narration, same pictures.
    const lines = Array.from({ length: 5 }, (_, i) => ({ text: "word ".repeat(18).trim(), startSec: i * 7, durationSec: 6.5 }));
    const voiced = compositionSchema.parse({ ...composition, video: { ...composition.video, voiceover: { provider: "gemini", model: "m", voice: "Achird", lines } } });
    const long = check(board, voiced);
    assert.equal(long.get("duration")?.status, "fail");
    assert.equal(long.get("duration")?.stage, "script");
    assert.match(long.get("duration")!.detail, /shorten the voiceover to about 61 words/);
    assert.equal(long.get("voiceover")?.status, "pass");
  });
});
