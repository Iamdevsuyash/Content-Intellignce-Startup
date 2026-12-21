/**
 * Free-tier guard rails for videos: env parsing, the daily allowance (per workspace and overall),
 * which videos get a voiceover, the run's time budget, and a whole offline video that is silent
 * by policy and says why. Rendering tests are skipped without ffmpeg.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import sharp from "sharp";
import { resetQuotaState } from "../src/lib/ai/quota";
import { encodeWav } from "../src/lib/audio/wav";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { compositionSchema, qualityReportSchema } from "../src/lib/pipeline/schemas";
import {
  DEFAULT_GENERATION_BUDGET_MS,
  RENDER_RESERVE_MS,
  VideoLimitError,
  assertVideoAllowed,
  generationBudgetMs,
  hasTimeForRetry,
  renderDeadline,
  shouldNarrate,
  utcDayStart,
  videoLimitsFromEnv,
} from "../src/lib/pipeline/video-limits";
import type { Workspace } from "../src/lib/types";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-video-limits-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
process.env.MUSIC_PROVIDER = "none";
for (const k of ["AI_PROVIDER", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "TTS_PROVIDER", "VIDEO_RENDERER", "VIDEO_DAILY_LIMIT", "VIDEO_DAILY_LIMIT_PER_WORKSPACE", "VIDEO_VOICEOVER_DAILY_LIMIT"])
  delete process.env[k];
process.env.TTS_API_KEY = "tts-test-key";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
before(() => {
  console.warn = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.VIDEO_VOICEOVER_DAILY_LIMIT;
  resetQuotaState();
});
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const pause = (ms = 4) => new Promise((resolve) => setTimeout(resolve, ms));

async function workspace(): Promise<Workspace> {
  const repo = await getRepository();
  let ws = await repo.createWorkspace(`usr_${Math.random()}`, {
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
  ws = await repo.updateWorkspace(ws.id, { brand: { colors: ["#0f766e", "#f59e0b"], usp: "Painless dentistry", services: ["Teeth cleaning"], goals: ["More bookings"], logoAssetId: logo.id, tone: "friendly" } });
  return ws;
}

async function startVideo(workspaceId: string) {
  const repo = await getRepository();
  const gen = await repo.createGeneration(workspaceId, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
  await pause();
  return gen;
}

describe("Limits from the environment", () => {
  it("reads whole numbers; anything else means no limit", () => {
    assert.deepEqual(videoLimitsFromEnv({}), { dailyTotal: null, dailyPerWorkspace: null, voicedPerDay: null });
    assert.deepEqual(videoLimitsFromEnv({ VIDEO_DAILY_LIMIT: "5", VIDEO_DAILY_LIMIT_PER_WORKSPACE: " 2 ", VIDEO_VOICEOVER_DAILY_LIMIT: "0" }), { dailyTotal: 5, dailyPerWorkspace: 2, voicedPerDay: 0 });
    for (const bad of ["", "off", "-1", "2.5", "many"]) assert.equal(videoLimitsFromEnv({ VIDEO_DAILY_LIMIT: bad }).dailyTotal, null, bad);
  });

  it("starts the day at midnight UTC", () => {
    assert.equal(utcDayStart(new Date("2026-10-20T23:59:59Z")).toISOString(), "2026-10-20T00:00:00.000Z");
    assert.equal(utcDayStart(new Date("2026-10-21T00:00:00Z")).toISOString(), "2026-10-21T00:00:00.000Z");
  });
});

describe("Daily video allowance", () => {
  it("is open when no limit is set, however many videos were made", async () => {
    const ws = await workspace();
    for (let i = 0; i < 3; i++) await startVideo(ws.id);
    await assertVideoAllowed(ws.id, new Date(), { dailyTotal: null, dailyPerWorkspace: null, voicedPerDay: null });
  });

  it("stops a workspace at its own limit, and only videos count", async () => {
    const repo = await getRepository();
    const ws = await workspace();
    const other = await workspace();
    const limits = { dailyTotal: null, dailyPerWorkspace: 2, voicedPerDay: null };
    await repo.createGeneration(ws.id, { format: "image_post", input: { topic: "Diwali offer", platform: "instagram" } });
    await startVideo(ws.id);
    await assertVideoAllowed(ws.id, new Date(), limits);
    await startVideo(ws.id);
    await assert.rejects(assertVideoAllowed(ws.id, new Date(), limits), (err: unknown) => err instanceof VideoLimitError && /2 free videos/.test(err.message));
    await assertVideoAllowed(other.id, new Date(), limits);
  });

  it("stops everyone at the overall limit, and renews the next UTC day", async () => {
    const repo = await getRepository();
    const before = await repo.countGenerations({ format: "video", since: utcDayStart(new Date()) });
    const a = await workspace();
    const b = await workspace();
    await startVideo(a.id);
    await startVideo(b.id);
    const limits = { dailyTotal: before + 2, dailyPerWorkspace: null, voicedPerDay: null };
    await assert.rejects(assertVideoAllowed(a.id, new Date(), limits), /Today's free videos are used up/);
    await assert.rejects(assertVideoAllowed(b.id, new Date(), limits), VideoLimitError);
    await assertVideoAllowed(a.id, new Date(Date.now() + 24 * 3600_000), limits);
  });
});

describe("Which videos are narrated", () => {
  it("narrates the first N of the day, whoever makes them, and nothing is limited when unset", async () => {
    const a = await workspace();
    const b = await workspace();
    const repo = await getRepository();
    const already = await repo.countGenerations({ format: "video", since: utcDayStart(new Date()) });
    const first = await startVideo(a.id);
    const second = await startVideo(b.id);
    const third = await startVideo(a.id);
    const limits = { dailyTotal: null, dailyPerWorkspace: null, voicedPerDay: already + 2 };
    assert.equal(await shouldNarrate(first, limits), true);
    assert.equal(await shouldNarrate(second, limits), true);
    assert.equal(await shouldNarrate(third, limits), false);
    assert.equal(await shouldNarrate(third, { ...limits, voicedPerDay: null }), true);
    assert.equal(await shouldNarrate(first, { ...limits, voicedPerDay: 0 }), false);
  });
});

describe("Time budget of a run", () => {
  it("defaults to 270 s and ignores nonsense", () => {
    assert.equal(generationBudgetMs({}), DEFAULT_GENERATION_BUDGET_MS);
    assert.equal(generationBudgetMs({ GENERATION_BUDGET_MS: "200000" }), 200_000);
    for (const bad of ["abc", "5", "-1", ""]) assert.equal(generationBudgetMs({ GENERATION_BUDGET_MS: bad }), DEFAULT_GENERATION_BUDGET_MS, bad);
  });

  it("retries a video only with two minutes left, a post with one", () => {
    const now = 1_000_000;
    assert.equal(hasTimeForRetry(now + 130_000, "video", now), true);
    assert.equal(hasTimeForRetry(now + 110_000, "video", now), false);
    assert.equal(hasTimeForRetry(now + 70_000, "image_post", now), true);
    assert.equal(hasTimeForRetry(now + 50_000, "image_post", now), false);
  });

  it("stops rendering early enough to leave room for the quality check", () => {
    assert.equal(renderDeadline(500_000), 500_000 - RENDER_RESERVE_MS);
  });
});

describe("A video outside today's narrations (offline)", () => {
  it("is made silent, subtitle-free, and the quality check says why", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    let ttsCalls = 0;
    globalThis.fetch = (async (url: string | URL) => {
      const u = String(url);
      if (u.includes("fonts.g")) return new Response("offline", { status: 503 });
      if (u.includes(":generateContent")) {
        ttsCalls++;
        return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: Buffer.from(encodeWav({ samples: new Int16Array(24000), sampleRate: 24000 })).toString("base64") } }] } }] });
      }
      throw new Error(`unexpected fetch ${u}`);
    }) as typeof fetch;
    process.env.VIDEO_VOICEOVER_DAILY_LIMIT = "0";

    const ws = await workspace();
    const gen = await startVideo(ws.id);
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");
    const video = compositionSchema.parse(done!.stages.composition?.output).video!;
    assert.equal(video.voiceover, null);
    assert.match(video.voiceoverError ?? "", /free voiceovers are used up/);
    assert.equal(ttsCalls, 0, "no speech was requested");
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((c) => c.id === "voiceover")?.status, "warn");
  });
});
