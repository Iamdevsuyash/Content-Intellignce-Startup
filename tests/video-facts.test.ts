/**
 * Doctor/contact strip and AI mark on videos: the layers the composer builds (English and Hindi),
 * how both renderers receive them (ffmpeg filter graph, Shotstack edit), the closing card keeping
 * clear of the strip, the quality checks, and offline renders with real ffmpeg (skipped without it).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, afterEach, before, describe, it } from "node:test";
import sharp from "sharp";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { buildFooter } from "../src/lib/pipeline/compose/footer";
import { renderVideoFacts } from "../src/lib/pipeline/compose/footer-layers";
import { REEL_SAFE_AREA, planScene } from "../src/lib/pipeline/compose/layout";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { compositionSchema, qualityReportSchema, videoScriptSchema, videoStoryboardDraftSchema, type VideoScript } from "../src/lib/pipeline/schemas";
import { footerChecks, ruleChecks } from "../src/lib/pipeline/stages/quality-check";
import { buildVideoStoryboard } from "../src/lib/pipeline/stages/video-storyboard";
import { getStorage } from "../src/lib/storage";
import { DEFAULT_BRAND, DEFAULT_DETAILS, type Workspace } from "../src/lib/types";
import { ffmpegRenderer } from "../src/lib/video/ffmpeg";
import { buildFfmpegArgs, buildShotstackEdit, findFfmpeg, sceneStarts, timelineDuration, type TimelineLayer, type VideoTimeline } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-video-facts-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
process.env.MUSIC_PROVIDER = "none";
delete process.env.AI_PROVIDER;
delete process.env.VIDEO_RENDERER;
delete process.env.SHOTSTACK_API_KEY;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY"]) delete process.env[k];

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const offlineFetch = () => {
  globalThis.fetch = (async (url: string | URL) => {
    if (String(url).includes("fonts.g")) return new Response("offline", { status: 503 });
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;
};

before(async () => {
  // The Devanagari fonts come from the font cache, as they do after the first real fetch.
  const dir = path.dirname(fileURLToPath(import.meta.url));
  await mkdir(path.join(tmp, "fonts"), { recursive: true });
  for (const w of [400, 700]) await copyFile(path.join(dir, "fixtures/fonts", `NotoSansDevanagari-${w}.subset.ttf`), path.join(tmp, "fonts", `Noto-Sans-Devanagari-${w}.ttf`));
  offlineFetch();
  console.warn = () => undefined;
});
afterEach(() => offlineFetch());
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const CANVAS = { width: 1080, height: 1920 };
const brand = { colors: ["#0f766e", "#f59e0b"], bodyFont: "Inter" as const };
const doctor = { id: "t1", name: "Dr. Anita Rao", role: "Dermatologist", qualification: "MD (Dermatology), MBBS", registrationNo: "UPMC 123456", showOnPosts: true };
const nmcDetails = {
  ...DEFAULT_DETAILS,
  contact: { ...DEFAULT_DETAILS.contact, phone: "9876543210" },
  address: { ...DEFAULT_DETAILS.address, locality: "Gomti Nagar", city: "Lucknow" },
  team: [doctor],
  compliance: { ruleset: "nmc-india" as const, aiMark: true, doctorFooter: true },
};

/** Rows (and columns) of a frame-sized PNG that carry any visible pixel. */
async function visibleBox(png: Uint8Array) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let [minY, maxY, minX, maxX] = [Infinity, -1, Infinity, -1];
  for (let y = 0; y < info.height; y++)
    for (let x = 0; x < info.width; x++)
      if (data[(y * info.width + x) * 4 + 3] > 0) {
        [minY, maxY, minX, maxX] = [Math.min(minY, y), Math.max(maxY, y), Math.min(minX, x), Math.max(maxX, x)];
      }
  return { minY, maxY, minX, maxX, empty: maxY < 0 };
}

describe("Facts layers for a video", () => {
  it("builds a mark in the top margin and a strip at the foot of the safe area, from the same content as a post", async () => {
    const content = buildFooter({ details: nmcDetails, brand: { ...DEFAULT_BRAND, language: "English" } })!;
    const facts = await renderVideoFacts(content, { canvas: CANVAS, brand, cardScheme: "brand" });
    assert.ok(facts.mark && facts.strip);
    for (const layer of [facts.mark, facts.strip]) assert.deepEqual([layer.width, layer.height, layer.mimeType], [1080, 1920, "image/png"]);

    const mark = await visibleBox(facts.mark.bytes);
    assert.ok(mark.maxY < REEL_SAFE_AREA.top, `the mark stays above the text area (ends at ${mark.maxY})`);
    assert.ok(mark.minX >= REEL_SAFE_AREA.left - 2 && mark.maxX < 540, "a small pill at the left");

    const strip = await visibleBox(facts.strip.bytes);
    assert.equal(strip.minY, CANVAS.height - REEL_SAFE_AREA.bottom - facts.strip.heightPx, "the strip's accent rule sits so the strip ends where the platform's caption area begins");
    assert.ok(strip.maxY < CANVAS.height - REEL_SAFE_AREA.bottom, "its text stays above the caption area");
    assert.equal(facts.reserveBottom > facts.strip.heightPx, true, "the card keeps a gap above the strip");
    assert.deepEqual(facts.has, { doctor: true, contact: true, aiMark: true, registration: true });
  });

  it("typesets Hindi through the same shaping path as posts", async () => {
    const content = buildFooter({ details: nmcDetails, brand: { ...DEFAULT_BRAND, language: "Hindi" } })!;
    assert.match(content.lines[0].text, /पंजीकरण सं\./);
    const facts = await renderVideoFacts(content, { canvas: CANVAS, brand, cardScheme: "dark" });
    assert.ok(facts.mark && facts.strip);
    // "AI द्वारा बनाया गया" is wider than "AI-generated" would be at the same size, and neither layer is empty.
    const en = await renderVideoFacts(buildFooter({ details: nmcDetails, brand: { ...DEFAULT_BRAND, language: "English" } })!, { canvas: CANVAS, brand, cardScheme: "dark" });
    const [hiMark, enMark] = await Promise.all([visibleBox(facts.mark.bytes), visibleBox(en.mark!.bytes)]);
    assert.ok(!hiMark.empty && hiMark.maxX !== enMark.maxX, "the Hindi label is its own picture");
    assert.ok(!(await visibleBox(facts.strip.bytes)).empty);
  });

  it("has nothing to draw without details, and only a mark or only a strip when that is all there is", async () => {
    assert.equal(buildFooter({ details: DEFAULT_DETAILS, brand: DEFAULT_BRAND }), null);
    const markOnly = buildFooter({ details: { ...DEFAULT_DETAILS, compliance: { ruleset: "none", aiMark: true, doctorFooter: false } }, brand: DEFAULT_BRAND })!;
    const m = await renderVideoFacts(markOnly, { canvas: CANVAS, brand, cardScheme: "brand" });
    assert.ok(m.mark);
    assert.equal(m.strip, null);
    assert.equal(m.reserveBottom, 0);
    const contactOnly = buildFooter({ details: { ...DEFAULT_DETAILS, contact: { ...DEFAULT_DETAILS.contact, phone: "9876543210" } }, brand: DEFAULT_BRAND })!;
    const c = await renderVideoFacts(contactOnly, { canvas: CANVAS, brand, cardScheme: "brand" });
    assert.equal(c.mark, null);
    assert.ok(c.strip && c.reserveBottom > 0);
    assert.deepEqual(c.has, { doctor: false, contact: true, aiMark: false, registration: false });
  });

  it("plans the closing card above the strip", () => {
    const card = { template: "end-card" as const, textPosition: "center" as const, logoPlacement: "top-left" as const, textZones: [{ role: "headline" as const, text: "Clinic name" }, { role: "supporting" as const, text: "Skin and hair care in Lucknow" }, { role: "cta" as const, text: "Save this for later" }] };
    const fonts = { heading: "Poppins" as const, body: "Inter" as const };
    const free = planScene(card, CANVAS, fonts, true);
    const reserved = planScene(card, CANVAS, fonts, true, undefined, 260);
    const bottom = (p: typeof free) => p.textBlock.top + p.textBlock.height;
    assert.ok(bottom(reserved) <= CANVAS.height - REEL_SAFE_AREA.bottom - 260, `card text ends at ${bottom(reserved)}`);
    assert.ok(bottom(reserved) < bottom(free), "the card moved up");
  });
});

/* ---------------------------------- renderers ---------------------------------- */

const img = (w: number, h: number, mimeType: "image/jpeg" | "image/png" = "image/jpeg") => ({ bytes: new Uint8Array([1]), mimeType, width: w, height: h });
const layers: TimelineLayer[] = [
  { id: "ai-mark", overlay: img(1080, 1920, "image/png"), startSec: 0, durationSec: 6, fadeSec: 0 },
  { id: "facts-strip", overlay: img(1080, 1920, "image/png"), startSec: 2.8, durationSec: 3.2, fadeSec: 0.5 },
];
const timeline: VideoTimeline = {
  ...CANVAS,
  fps: 30,
  transitionSec: 0.5,
  scenes: [
    { id: "scene-1", durationSec: 3, background: img(1080, 1920), motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0 },
    { id: "end-card", durationSec: 3.5, background: img(1080, 1920), motion: "none", overlay: null, overlayInSec: 0.3, overlayFadeSec: 0.5 },
  ],
  layers,
};

describe("Renderers receive the layers", () => {
  it("ffmpeg draws each layer over the cross-faded scenes, in its own stretch, and the audio index stays right", () => {
    const args = buildFfmpegArgs(timeline, timeline.scenes.map((_, k) => ({ background: `/t/bg${k}.jpg`, overlay: null })), "/t/out.mp4", {
      layers: [
        { file: "/t/l0.png", startSec: 0, durationSec: 6, fadeSec: 0 },
        { file: "/t/l1.png", startSec: 2.8, durationSec: 3.2, fadeSec: 0.5 },
      ],
      audio: "/t/voice.wav",
    });
    const graph = args[args.indexOf("-filter_complex") + 1];
    assert.match(graph, /\[s0\]\[s1\]xfade=transition=fade:duration=0\.5:offset=2\.5\[vbase\]/);
    assert.match(graph, /\[vbase\]\[l0\]overlay=0:0:format=yuv420:eof_action=pass:enable='between\(t,0,6\)'\[y0\]/);
    assert.match(graph, /\[y0\]\[l1\]overlay=0:0:format=yuv420:eof_action=pass:enable='between\(t,2\.8,6\)'\[v\]/);
    assert.ok(!/\[2:v\][^;]*fade=/.test(graph), "the mark is there from the first frame");
    assert.match(graph, /\[3:v\][^;]*fade=t=in:st=2\.8:d=0\.5:alpha=1/);
    assert.deepEqual(args.filter((_, i) => args[i - 1] === "-map"), ["[v]", "4:a"], "narration is the input after the layers");
    // Without layers the graph still ends in [v].
    const plain = buildFfmpegArgs({ ...timeline, layers: undefined }, timeline.scenes.map((_, k) => ({ background: `/t/bg${k}.jpg`, overlay: null })), "/t/out.mp4");
    assert.match(plain[plain.indexOf("-filter_complex") + 1], /\[s1\]xfade=transition=fade:duration=0\.5:offset=2\.5\[v\]/);
  });

  it("shotstack puts the layers on the topmost tracks, with their timing", () => {
    const urls = timeline.scenes.map((_, k) => ({ background: `https://s/bg${k}`, overlay: null }));
    const edit = buildShotstackEdit(timeline, urls, null, ["https://s/mark", "https://s/strip"]);
    const clips = edit.timeline.tracks.map((t) => t.clips[0] as Record<string, unknown> & { asset: { src: string } });
    assert.deepEqual(clips.slice(0, 2).map((c) => c.asset.src), ["https://s/mark", "https://s/strip"], "first track is drawn on top");
    assert.equal(clips[0].start, 0);
    assert.equal(clips[0].length, 6);
    assert.equal(clips[0].transition, undefined);
    assert.equal(clips[1].start, 2.8);
    assert.equal(clips[1].length, 3.2);
    assert.deepEqual(clips[1].transition, { in: "fadeFast" });
    assert.deepEqual(clips.slice(2).map((c) => c.asset.src), ["https://s/bg1", "https://s/bg0"]);
    assert.equal(sceneStarts(timeline)[1], 2.5);
    assert.equal(timelineDuration(timeline), 6);
  });
});

/* ---------------------------------- quality check ---------------------------------- */

describe("Video quality check for the facts layers", () => {
  const script: VideoScript = videoScriptSchema.parse({
    headline: "Why do gums bleed?",
    beats: ["Plaque irritates the gums", "Gentle brushing calms them", "A check-up catches it early"],
    supportingLine: "Clinic timings and contact",
    cta: "Save this for later",
    caption: "Bleeding gums are common and usually an early, reversible sign of gum inflammation.",
    hashtags: ["gumhealth", "dentist", "lucknow"],
    altText: "A short video about bleeding gums.",
  });
  const draft = videoStoryboardDraftSchema.parse({
    scenes: Array.from({ length: 4 }, (_, i) => ({ visual: { description: `Clinic shot number ${i}`, preferredAssetTypes: ["photo"], imagePrompt: `A bright skin clinic, shot ${i}` }, motion: "zoom-out", textPosition: "bottom", colorScheme: "dark" })),
    endCardScheme: "brand",
  });
  const workspace = (compliance: Partial<Workspace["details"]["compliance"]>, ruleset: "none" | "nmc-india" = "nmc-india") =>
    ({ id: "w", name: "Clinic", industry: "healthcare-skin", location: "Lucknow", brand: { ...DEFAULT_BRAND, logoAssetId: "logo_1" }, details: { ...DEFAULT_DETAILS, compliance: { ruleset, aiMark: true, doctorFooter: true, ...compliance } } }) as unknown as Workspace;
  const zero = { doctor: false, contact: false, aiMark: false, registration: false, heightPx: 0, stripSec: 0, markSec: 0 };
  const carried = { doctor: true, contact: true, aiMark: true, registration: true, heightPx: 160, stripSec: 3.2, markSec: 17 };

  function checks(ws: Workspace, footer?: typeof zero) {
    const storyboard = buildVideoStoryboard(draft, script, ws);
    const report = { template: "reel" as const, palette: {}, textColor: "#fff", textContrast: 6, ctaContrast: 6, scrimOpacity: 0.5, text: [{ role: "headline", fontSize: 80, lines: 2 }], logoPlaced: true, fontsMissing: [], renderMs: 1 };
    const composition = compositionSchema.parse({
      assetId: "a",
      storagePath: "p",
      mimeType: "video/mp4",
      width: 1080,
      height: 1920,
      bytes: 5_000_000,
      report,
      video: {
        durationSec: 20,
        fps: 30,
        renderer: "ffmpeg",
        renderMs: 1,
        scenes: storyboard.scenes.map((s) => ({ sceneId: s.id, startSec: 0, durationSec: 4, report })),
        endCard: { startSec: 16, durationSec: 3.5, report: { ...report, template: "end-card" as const } },
        ...(footer ? { footer } : {}),
      },
    });
    return new Map(
      ruleChecks({
        workspace: ws,
        input: { topic: "Gums", platform: "instagram" },
        script,
        storyboard,
        selection: { scenes: storyboard.scenes.map((s) => ({ sceneId: s.id, source: "generate" as const, assetId: null, method: "rules" as const, reason: "x", candidates: [] })), logoAssetId: "logo_1" },
        images: { scenes: storyboard.scenes.map((s) => ({ sceneId: s.id, source: "generated" as const, assetId: null, storagePath: "x", mimeType: "image/png", width: 1, height: 1, provider: "mock", model: "mock", mock: true, costUsd: 0, attempts: 1 })) },
        composition,
      }).map((c) => [c.id, c]),
    );
  }

  it("passes when the video carries the doctor line and the mark long enough", () => {
    const byId = checks(workspace({}), carried);
    assert.equal(byId.has("footer_video"), false, "the old 'videos do not carry it' warning is gone");
    assert.deepEqual(["footer_doctor", "footer_ai_mark", "footer_duration"].map((id) => byId.get(id)?.status), ["pass", "pass", "pass"]);
    assert.match(byId.get("footer_doctor")!.label, /video/);
    assert.match(byId.get("footer_ai_mark")!.detail, /video is marked/);
  });

  it("warns when a ruleset needs the doctor line or the mark and the video has neither", () => {
    const byId = checks(workspace({}), zero);
    assert.equal(byId.get("footer_doctor")?.status, "warn");
    assert.match(byId.get("footer_doctor")!.detail, /Settings/);
    assert.equal(byId.get("footer_ai_mark")?.status, "warn");
    assert.equal(byId.has("footer_duration"), false);
    // A video made before the layers existed has no `footer` at all and reads as carrying nothing.
    assert.equal(checks(workspace({})).get("footer_doctor")?.status, "warn");
    for (const c of byId.values()) assert.notEqual(c.status, "fail", "warn-only, like the other advertising checks");
  });

  it("explains a missing registration number, switched-off marks and a doctor line that is too brief", () => {
    assert.match(checks(workspace({}), { ...carried, registration: false }).get("footer_doctor")!.detail, /registration number/);
    const off = checks(workspace({ doctorFooter: false, aiMark: false }), zero);
    assert.match(off.get("footer_doctor")!.detail, /Videos by registered doctors/);
    assert.match(off.get("footer_ai_mark")!.detail, /switched off/);
    const brief = checks(workspace({}), { ...carried, stripSec: 1.2 });
    assert.equal(brief.get("footer_duration")?.status, "warn");
    assert.match(brief.get("footer_duration")!.detail, /1\.2 s/);
  });

  it("adds no footer checks without a ruleset", () => {
    const byId = checks(workspace({}, "none"), zero);
    assert.ok(![...byId.keys()].some((id) => id.startsWith("footer")));
    assert.deepEqual(footerChecks(workspace({}, "none"), zero, "video"), []);
  });
});

/* ---------------------------------- real renders ---------------------------------- */

/** One RGB frame of an MP4 at `atSec`. */
function frameAt(file: string, atSec: number): Buffer {
  return execFileSync("ffmpeg", ["-v", "error", "-ss", String(atSec), "-i", file, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1080 * 1920 * 3 * 2 });
}

/** Pixels in rows [y0, y1] that differ visibly between two frames. */
function changedPixels(a: Buffer, b: Buffer, y0: number, y1: number): number {
  let n = 0;
  for (let y = y0; y <= y1; y++)
    for (let x = 0; x < CANVAS.width; x++) {
      const i = (y * CANVAS.width + x) * 3;
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++;
    }
  return n;
}

describe("Layers in a real ffmpeg render", () => {
  it("shows the mark from the first frame and the strip over the closing card only", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const content = buildFooter({ details: nmcDetails, brand: { ...DEFAULT_BRAND, language: "English" } })!;
    const facts = await renderVideoFacts(content, { canvas: CANVAS, brand, cardScheme: "dark" });
    const markRows = await visibleBox(facts.mark!.bytes);
    const stripRows = await visibleBox(facts.strip!.bytes);

    const solid = async (hex: string) => ({ bytes: new Uint8Array(await sharp({ create: { ...CANVAS, channels: 3, background: hex } }).jpeg().toBuffer()), mimeType: "image/jpeg" as const, ...CANVAS });
    const base: VideoTimeline = {
      ...CANVAS,
      fps: 30,
      transitionSec: 0.5,
      scenes: [
        { id: "scene-1", durationSec: 3, background: await solid("#46506a"), motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0 },
        { id: "end-card", durationSec: 3.5, background: await solid("#46506a"), motion: "none", overlay: null, overlayInSec: 0.3, overlayFadeSec: 0.5 },
      ],
    };
    const starts = sceneStarts(base);
    const total = timelineDuration(base);
    const withLayers: VideoTimeline = {
      ...base,
      layers: [
        { id: "ai-mark", overlay: facts.mark!, startSec: 0, durationSec: total, fadeSec: 0 },
        { id: "facts-strip", overlay: facts.strip!, startSec: starts[1] + 0.3, durationSec: total - starts[1] - 0.3, fadeSec: 0.5 },
      ],
    };
    const [plain, marked] = await Promise.all([ffmpegRenderer.render(base), ffmpegRenderer.render(withLayers)]);
    assert.equal(marked.durationSec, plain.durationSec);
    const files = [plain, marked].map((r, i) => {
      const file = path.join(tmp, `facts-${i}.mp4`);
      writeFileSync(file, r.bytes);
      return file;
    });

    const early = [frameAt(files[0], 1), frameAt(files[1], 1)];
    assert.ok(changedPixels(early[0], early[1], markRows.minY, markRows.maxY) > 300, "the mark is on screen in the first scene");
    assert.equal(changedPixels(early[0], early[1], stripRows.minY, stripRows.maxY), 0, "the strip is not");

    const late = [frameAt(files[0], total - 0.4), frameAt(files[1], total - 0.4)];
    assert.ok(changedPixels(late[0], late[1], markRows.minY, markRows.maxY) > 300, "the mark is still there on the closing card");
    assert.ok(changedPixels(late[0], late[1], stripRows.minY, stripRows.maxY) > 800, "the strip is on the closing card");
    assert.equal(changedPixels(late[0], late[1], 700, 1100), 0, "nothing else changes");
  });
});

async function setupWorkspace(): Promise<Workspace> {
  const repo = await getRepository();
  let w = await repo.createWorkspace(`usr_${Math.random()}`, {
    name: "Rao Skin Clinic",
    industry: "healthcare-skin",
    location: "Lucknow, Uttar Pradesh",
    description: "Skin and hair clinic",
    handle: "@raoskin",
    followers: 1000,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
  } as never);
  const logoPng = new Uint8Array(await sharp({ create: { width: 400, height: 160, channels: 4, background: "#0f766e" } }).png().toBuffer());
  const logo = await uploadImageAsset(w.id, logoPng, { type: "logo", description: "Logo", tags: [] });
  w = await repo.updateWorkspace(w.id, {
    brand: { colors: ["#0f766e", "#f59e0b"], usp: "Evidence-based skin care", services: ["Acne care"], goals: ["More patient education"], logoAssetId: logo.id },
    details: nmcDetails,
  });
  return w;
}

describe("Video pipeline for a registered doctor (offline)", () => {
  it("renders the strip and mark into the MP4, records them, and QC passes the footer checks", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const repo = await getRepository();
    const w = await setupWorkspace();
    const gen = await repo.createGeneration(w.id, { format: "video", input: { topic: "Sunscreen on cloudy days", platform: "instagram" } });
    const done = await runGeneration(w.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");

    const composition = compositionSchema.parse(done!.stages.composition?.output);
    const footer = composition.video!.footer;
    assert.deepEqual([footer.doctor, footer.contact, footer.aiMark, footer.registration], [true, true, true, true]);
    assert.ok(footer.heightPx > 80, String(footer.heightPx));
    assert.ok(Math.abs(footer.markSec - composition.video!.durationSec) < 0.05, "the mark is on for the whole video");
    assert.ok(footer.stripSec >= 2 && footer.stripSec < composition.video!.endCard!.durationSec, `strip ${footer.stripSec} s`);

    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.passed, true, JSON.stringify(qc.checks.filter((c) => c.status === "fail")));
    for (const id of ["footer_doctor", "footer_ai_mark", "footer_duration"]) assert.equal(qc.checks.find((c) => c.id === id)?.status, "pass", id);
    assert.equal(qc.checks.some((c) => c.id === "footer_video"), false);

    // The last second of the file differs from the same file's first scene where the strip sits.
    const asset = await repo.getAsset(w.id, composition.assetId);
    const bytes = await (await getStorage()).get(asset!.storagePath);
    const file = path.join(tmp, "doctor-video.mp4");
    writeFileSync(file, bytes!);
    const end = frameAt(file, composition.video!.durationSec - 0.4);
    const stripTop = CANVAS.height - REEL_SAFE_AREA.bottom - footer.heightPx;
    // The closing card's gradient is smooth, so a band of text pixels shows as many sharp horizontal changes.
    const edges = (frame: Buffer, y0: number, y1: number) => {
      let n = 0;
      for (let y = y0; y < y1; y++)
        for (let x = 1; x < CANVAS.width; x++) {
          const i = (y * CANVAS.width + x) * 3;
          if (Math.abs(frame[i] - frame[i - 3]) + Math.abs(frame[i + 1] - frame[i - 2]) > 90) n++;
        }
      return n;
    };
    assert.ok(edges(end, stripTop + 10, stripTop + footer.heightPx - 10) > 200, "the doctor line is drawn on the closing card");
  });
});
