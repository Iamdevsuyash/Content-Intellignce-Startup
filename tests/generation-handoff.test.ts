/**
 * A video that cannot run start to finish in one request: the handoff policy, a whole offline video
 * passed from run to run with state intact, and the voice spoken ahead of composition and reused.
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
import { compositionSchema } from "../src/lib/pipeline/schemas";
import { clearVoiceCache, lineKey, speakVoiceover } from "../src/lib/pipeline/stages/voiceover";
import { handoffEnabled, shouldHandOff } from "../src/lib/pipeline/video-limits";
import { getStorage } from "../src/lib/storage";
import type { ContentGeneration, Workspace } from "../src/lib/types";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-handoff-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
process.env.MUSIC_PROVIDER = "none";
process.env.AI_RATE_LIMITS = "off";
for (const k of ["AI_PROVIDER", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "TTS_PROVIDER", "TTS_VOICE", "TTS_MODEL", "VIDEO_RENDERER", "VIDEO_VOICEOVER_DAILY_LIMIT"]) delete process.env[k];
process.env.TTS_API_KEY = "tts-test-key";

const realFetch = globalThis.fetch;
const realWarn = console.warn;
const realInfo = console.info;
before(() => {
  console.warn = () => undefined;
  console.info = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.GENERATION_HANDOFF;
  delete process.env.GENERATION_BUDGET_MS;
  resetQuotaState();
});
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  console.info = realInfo;
  await rm(tmp, { recursive: true, force: true });
});

/** Gemini TTS stub: one second of audio per request; counts the requests. */
function stubTts() {
  const calls: string[] = [];
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    const u = String(url);
    if (u.includes("fonts.g")) return new Response("offline", { status: 503 });
    if (!u.includes(":generateContent")) throw new Error(`unexpected fetch ${u}`);
    calls.push(JSON.parse(String(init.body)).contents[0].parts[0].text);
    const samples = new Int16Array(24000);
    samples.fill(4000, 3000, 21000);
    const wav = encodeWav({ samples, sampleRate: 24000 });
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: Buffer.from(wav).toString("base64") } }] } }] });
  }) as typeof fetch;
  return calls;
}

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

describe("Handoff policy", () => {
  it("is off unless GENERATION_HANDOFF is set", () => {
    assert.equal(handoffEnabled({}), false);
    assert.equal(handoffEnabled({ GENERATION_HANDOFF: "0" }), false);
    for (const on of ["1", "true", "ON"]) assert.equal(handoffEnabled({ GENERATION_HANDOFF: on }), true, on);
  });

  it("pauses before a stage that needs more time than is left, and not otherwise", () => {
    const now = 1_000_000;
    assert.equal(shouldHandOff("image_generation", now + 200_000, now), false);
    assert.equal(shouldHandOff("image_generation", now + 100_000, now), true);
    assert.equal(shouldHandOff("script", now + 100_000, now), false);
    assert.equal(shouldHandOff("script", now + 20_000, now), true);
  });
});

describe("Spoken lines kept between stages", () => {
  it("speaks each line once, reuses it from storage, and removes it when asked", async () => {
    const calls = stubTts();
    const folder = `ws-voice/generations/g-${Math.random().toString(36).slice(2)}`;
    const lines = ["Bleeding gums are common.", "Book your visit today."];

    const first = await speakVoiceover(lines, "friendly", undefined, { folder });
    assert.ok(first && "clips" in first);
    assert.equal(calls.length, 2);

    const second = await speakVoiceover(lines, "friendly", undefined, { folder });
    assert.ok(second && "clips" in second);
    assert.equal(calls.length, 2, "the second ask was served from storage");
    assert.deepEqual(second.clips.map((c) => c.audio.samples.length), first.clips.map((c) => c.audio.samples.length));
    assert.equal(second.clips[0].provider, first.clips[0].provider);

    await speakVoiceover(["A different line."], "friendly", undefined, { folder });
    assert.equal(calls.length, 3);

    await clearVoiceCache(lines, "friendly", undefined, { folder });
    const storage = await getStorage();
    assert.equal(await storage.get(`${folder}/voice-${lineKey(lines[0], "friendly", undefined, undefined, "gemini-2.5-flash-preview-tts")}.wav`), null);
    await speakVoiceover(lines, "friendly", undefined, { folder });
    assert.equal(calls.length, 5, "after clearing, the lines are spoken again");
  });

  it("does not reuse a line for another tone or voice", () => {
    const base = lineKey("Hello", "friendly", undefined, undefined, "m");
    assert.notEqual(base, lineKey("Hello", "professional", undefined, undefined, "m"));
    assert.notEqual(base, lineKey("Hello", "friendly", "Kore", undefined, "m"));
    assert.notEqual(base, lineKey("Hello", "friendly", undefined, undefined, "other-model"));
    assert.equal(base, lineKey("Hello", "friendly", undefined, undefined, "m"));
  });
});

describe("A video handed from run to run (offline)", () => {
  it("finishes with the same result as a single run, speaking the voice only once", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const calls = stubTts();
    // 100 s is less than the pictures and composition ask for (120 s each), so the run pauses before both.
    process.env.GENERATION_HANDOFF = "1";
    process.env.GENERATION_BUDGET_MS = "100000";

    const repo = await getRepository();
    const ws = await workspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });

    let runs = 0;
    let latest: ContentGeneration | null = await runGeneration(ws.id, gen.id);
    runs++;
    while (latest?.status === "queued") {
      assert.ok(latest.currentStage, "a paused job names the stage it waits at");
      assert.equal(await repo.claimGenerationHandoff(ws.id, gen.id), true);
      assert.equal(await repo.claimGenerationHandoff(ws.id, gen.id), false, "only one poll takes over");
      latest = await runGeneration(ws.id, gen.id);
      runs++;
      assert.ok(runs < 20, "every run makes progress");
    }

    assert.equal(latest?.status, "completed", latest?.error ?? "");
    assert.ok(runs >= 3, `ran in ${runs} pieces`);
    const video = compositionSchema.parse(latest!.stages.composition?.output).video!;
    assert.ok(video.voiceover, "narrated");
    assert.equal(calls.length, video.voiceover.lines.length, "each line was spoken exactly once across all runs");
    assert.ok(latest!.outputAssetId);
  });

  it("does not claim a job that is queued but has not started", async () => {
    const repo = await getRepository();
    const ws = await workspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed", platform: "instagram" } });
    assert.equal(await repo.claimGenerationHandoff(ws.id, gen.id), false);
  });
});
