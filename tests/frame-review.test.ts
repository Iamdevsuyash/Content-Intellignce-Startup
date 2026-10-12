/**
 * Vision review of composed frames: the request (all frames in one call), compositing a video scene
 * into a still, how findings become quality-check warnings, and whole offline posts and videos with
 * a stubbed vision model: findings are shown but never block delivery, and without a vision model
 * nothing is reported. `fetch` is stubbed so nothing touches the network.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import sharp from "sharp";
import { getRepository } from "../src/lib/data";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { compositionSchema, qualityReportSchema, type CompositionOutput, type FrameReview, type Storyboard } from "../src/lib/pipeline/schemas";
import { reviewComposedFrames, stillOfScene } from "../src/lib/pipeline/stages/frame-review";
import { frameReviewChecks } from "../src/lib/pipeline/stages/quality-check";
import type { Workspace } from "../src/lib/types";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-frame-review-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
process.env.MUSIC_PROVIDER = "none";
process.env.TTS_PROVIDER = "none";
// Exact call counts below; budgets and model chains are tested in quota.test.ts.
process.env.AI_RATE_LIMITS = "off";
process.env.AI_FALLBACK_MODELS = "none";
delete process.env.AI_PROVIDER;
delete process.env.VIDEO_RENDERER;
for (const k of ["AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY"]) delete process.env[k];

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const OVERRIDES = { provider: "openai" as const, apiKey: "test-key", model: "gpt-5", baseUrl: "https://llm.test/v1" };

before(() => {
  console.warn = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

interface Seen {
  images: number;
  prompt: string;
}

/**
 * An OpenAI-style endpoint that only answers the frame review (with `reply`); every other task gets
 * a 500 and falls back to the offline mock. Records what each review request carried.
 */
function stubVision(reply: FrameReview | ((seen: Seen) => FrameReview)) {
  const reviews: Seen[] = [];
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    if (String(url).includes("fonts.g")) return new Response("offline", { status: 503 });
    if (!String(url).startsWith("https://llm.test")) throw new Error(`unexpected fetch ${url}`);
    const last = JSON.parse(String(init.body)).messages.at(-1).content as string | { type: string; text?: string }[];
    const parts = typeof last === "string" ? [{ type: "text", text: last }] : last;
    const prompt = parts.find((p) => p.type === "text")?.text ?? "";
    if (!prompt.startsWith("You are checking the finished")) return new Response("down", { status: 500 });
    const seen = { images: parts.filter((p) => p.type === "image_url").length, prompt };
    reviews.push(seen);
    const body = typeof reply === "function" ? reply(seen) : reply;
    return Response.json({ choices: [{ message: { content: JSON.stringify(body) } }], usage: { prompt_tokens: 900, completion_tokens: 80 } });
  }) as typeof fetch;
  return reviews;
}

const workspace = { id: "ws", name: "SmileCare Dental", industry: "dental", location: "Varanasi, Uttar Pradesh", brand: { language: "English" } } as unknown as Workspace;
const frame = async (color: string) => ({
  bytes: new Uint8Array(await sharp({ create: { width: 540, height: 960, channels: 3, background: color } }).jpeg().toBuffer()),
  picture: "A dentist smiling beside a patient",
  text: ["Bleeding gums?", "Book your visit"],
});

/* ---------------------------------- the review ---------------------------------- */

describe("Frame review request", () => {
  it("sends every frame in one call, with what each should show, and returns the findings", async () => {
    const reviews = stubVision({ frames: [{ frame: 1, textCoversSubject: true, awkwardCrop: false, textLegible: true, problems: ["headline covers the dentist's face"] }, { frame: 2, textCoversSubject: false, awkwardCrop: false, textLegible: true, problems: [] }] });
    const r = await reviewComposedFrames({ frames: [await frame("#335"), await frame("#533")], workspace, topic: "Why gums bleed", kind: "video", overrides: OVERRIDES });
    assert.equal(reviews.length, 1, "one call for all frames");
    assert.equal(reviews[0].images, 2);
    assert.match(reviews[0].prompt, /short vertical video/);
    assert.match(reviews[0].prompt, /Why gums bleed/);
    assert.match(reviews[0].prompt, /1\. picture: A dentist smiling beside a patient \| text: "Bleeding gums\?" \/ "Book your visit"/);
    assert.equal(r.review?.frames.length, 2);
    assert.equal(r.review?.frames[0].textCoversSubject, true);
    assert.ok(r.costUsd > 0, "the call is costed");
  });

  it("ignores entries for frames that were not sent, and fills in defaults", async () => {
    stubVision({ frames: [{ frame: 1, problems: [] }, { frame: 7, textCoversSubject: true, awkwardCrop: true, textLegible: false, problems: ["ghost"] }] } as unknown as FrameReview);
    const r = await reviewComposedFrames({ frames: [await frame("#335")], workspace, topic: "t", kind: "post", overrides: OVERRIDES });
    assert.deepEqual(r.review?.frames, [{ frame: 1, textCoversSubject: false, awkwardCrop: false, textLegible: true, problems: [] }]);
  });

  it("reports nothing when no model could look: offline mock, an outage, or no frames", async () => {
    const offline = await reviewComposedFrames({ frames: [await frame("#335")], workspace, topic: "t", kind: "post" });
    assert.equal(offline.review, null, "the offline mock has no eyes");
    assert.equal(offline.costUsd, 0);

    globalThis.fetch = (async () => new Response("down", { status: 500 })) as typeof fetch;
    const down = await reviewComposedFrames({ frames: [await frame("#335")], workspace, topic: "t", kind: "post", overrides: OVERRIDES });
    assert.equal(down.review, null, "a failing model never blocks a post");

    assert.equal((await reviewComposedFrames({ frames: [], workspace, topic: "t", kind: "post", overrides: OVERRIDES })).review, null);
  });
});

describe("Scene stills", () => {
  it("lays the typeset overlay over the picture at the frame size", async () => {
    const background = new Uint8Array(await sharp({ create: { width: 200, height: 360, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
    // Transparent overlay with an opaque red block in the middle: the text.
    const block = await sharp({ create: { width: 100, height: 100, channels: 4, background: "#ff0000" } }).png().toBuffer();
    const overlay = new Uint8Array(await sharp({ create: { width: 100, height: 180, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: block, top: 40, left: 0 }]).png().toBuffer());
    const still = await stillOfScene(background, overlay, { width: 100, height: 180 });
    const { data, info } = await sharp(still).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [100, 180]);
    const px = (x: number, y: number) => [...data.subarray((y * info.width + x) * info.channels, (y * info.width + x) * info.channels + 3)];
    assert.ok(px(50, 90)[0] > 200 && px(50, 90)[2] < 60, "red text block on top");
    assert.ok(px(50, 10)[2] > 200 && px(50, 10)[0] < 60, "blue picture around it");
  });
});

/* ---------------------------------- quality check ---------------------------------- */

const composition = (frames: FrameReview["frames"] | null) => ({ frameReview: frames ? { frames } : undefined }) as unknown as CompositionOutput;
const storyboardOf = (format: "image_post" | "video") => ({ format }) as unknown as Storyboard;
const clean = { textCoversSubject: false, awkwardCrop: false, textLegible: true, problems: [] };

describe("Layout check in quality check", () => {
  it("reports nothing without a review", () => {
    assert.deepEqual(frameReviewChecks(composition(null), storyboardOf("image_post")), []);
  });

  it("passes when every frame is fine", () => {
    const [check, ...rest] = frameReviewChecks(composition([{ frame: 1, ...clean }, { frame: 2, ...clean }]), storyboardOf("video"));
    assert.equal(rest.length, 0);
    assert.equal(check.status, "pass");
    assert.match(check.detail, /All 2 scenes/);
  });

  it("warns, naming the scene and the problem, and never fails", () => {
    const checks = frameReviewChecks(composition([{ frame: 1, ...clean }, { frame: 2, ...clean, textCoversSubject: true, textLegible: false, problems: ["headline covers the dentist's face"] }]), storyboardOf("video"));
    assert.equal(checks.length, 1);
    assert.equal(checks[0].id, "frame_review_2");
    assert.equal(checks[0].status, "warn");
    assert.equal(checks[0].stage, "storyboard", "where the text sits is the storyboard's");
    assert.match(checks[0].detail, /scene 2: text covers the person or subject; text is hard to read against the picture; headline covers the dentist's face/);
  });

  it("points a cut-off subject at the picture choice, and words a post's finding for the post", () => {
    const [crop] = frameReviewChecks(composition([{ frame: 1, ...clean, awkwardCrop: true }]), storyboardOf("image_post"));
    assert.equal(crop.stage, "asset_selection");
    assert.equal(crop.label, "Layout check");
    assert.match(crop.detail, /^In the post: the subject is cut off by the frame/);
  });
});

/* ---------------------------------- whole runs ---------------------------------- */

async function setupWorkspace(): Promise<Workspace> {
  const repo = await getRepository();
  return repo.createWorkspace(`usr_${Math.random()}`, {
    name: "SmileCare Dental",
    industry: "dental",
    location: "Varanasi, Uttar Pradesh",
    description: "Family dental clinic",
    handle: "@smilecare",
    followers: 1000,
    platforms: ["instagram"],
    timezone: "Asia/Kolkata",
  } as never);
}

describe("Posts and videos with a frame review (offline)", () => {
  it("shows what the vision model found as a warning and still delivers the post", async () => {
    const reviews = stubVision({ frames: [{ frame: 1, textCoversSubject: true, awkwardCrop: false, textLegible: true, problems: ["headline sits on the face"] }] });
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id, { overrides: OVERRIDES });
    assert.equal(done?.status, "completed", done?.error ?? "");
    assert.equal(reviews.length, 1);
    assert.equal(reviews[0].images, 1);

    const c = compositionSchema.parse(done!.stages.composition?.output);
    assert.equal(c.frameReview?.frames[0].textCoversSubject, true);
    assert.ok((done!.stages.composition?.costUsd ?? 0) > 0, "the review's cost is on the composition stage");

    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    const item = qc.checks.find((x) => x.id === "frame_review");
    assert.equal(item?.status, "warn");
    assert.match(item?.detail ?? "", /headline sits on the face/);
    assert.equal(qc.checks.filter((x) => x.status === "fail").length, 0, "a vision finding never fails the post");
    assert.equal(done!.stages.composition?.attempts, 1, "and nothing was redone");
  });

  it("records no review without a vision model", async () => {
    globalThis.fetch = (async (url: string | URL) => (String(url).includes("fonts.g") ? new Response("offline", { status: 503 }) : Promise.reject(new Error(`unexpected fetch ${url}`)))) as typeof fetch;
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "image_post", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");
    assert.equal(compositionSchema.parse(done!.stages.composition?.output).frameReview, undefined);
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.some((x) => x.id.startsWith("frame_review")), false);
  });

  it("reviews every scene of a video in one call", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const reviews = stubVision((seen) => ({ frames: Array.from({ length: seen.images }, (_, i) => ({ frame: i + 1, textCoversSubject: false, awkwardCrop: false, textLegible: true, problems: [] })) }));
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id, { overrides: OVERRIDES });
    assert.equal(done?.status, "completed", done?.error ?? "");
    const c = compositionSchema.parse(done!.stages.composition?.output);
    assert.equal(reviews.length, 1, "one call for the whole video");
    assert.equal(reviews[0].images, c.video!.scenes.length, "every scene, not the closing card");
    assert.equal(c.frameReview?.frames.length, c.video!.scenes.length);
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((x) => x.id === "frame_review")?.status, "pass");
  });
});
