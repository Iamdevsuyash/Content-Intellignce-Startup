/**
 * Background music: the pure mixing helpers (loop, level, fade, duck), the music provider layer
 * (stubbed ElevenLabs `fetch`, the offline mock, the track cache), and whole offline videos with
 * music: the MP4 carries one AAC track and the stage output says what was mixed in. Rendering
 * tests are skipped without ffmpeg.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import sharp from "sharp";
import { musicBucketSec, musicPrompt, provideMusic, resolveMusicConfig } from "../src/lib/ai/music";
import { DEFAULT_MUSIC_BED, duckGain, fadeEnds, levelTo, loopToLength, mixMusicBed, rmsDbfs } from "../src/lib/audio/music-bed";
import type { PcmAudio } from "../src/lib/audio/wav";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { runGeneration } from "../src/lib/pipeline/orchestrator";
import { compositionSchema, qualityReportSchema } from "../src/lib/pipeline/schemas";
import { getStorage } from "../src/lib/storage";
import type { Workspace } from "../src/lib/types";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-music-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
const OWN_ENV = ["AI_PROVIDER", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "TTS_API_KEY", "TTS_PROVIDER", "VIDEO_RENDERER", "MUSIC_PROVIDER", "MUSIC_API_KEY", "MUSIC_MODEL", "MUSIC_BASE_URL", "ELEVENLABS_API_KEY"];
for (const k of OWN_ENV) delete process.env[k];

const realFetch = globalThis.fetch;
const realWarn = console.warn;
before(() => {
  console.warn = () => undefined;
});
beforeEach(() => {
  for (const k of ["MUSIC_PROVIDER", "MUSIC_API_KEY", "MUSIC_MODEL", "MUSIC_BASE_URL", "ELEVENLABS_API_KEY", "TTS_PROVIDER"]) delete process.env[k];
});
afterEach(async () => {
  globalThis.fetch = realFetch;
  await rm(path.join(tmp, "storage", "_music"), { recursive: true, force: true });
});
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const RATE = 24000;
const sine = (seconds: number, hz = 440, amp = 8000): PcmAudio => {
  const samples = new Int16Array(Math.round(seconds * RATE));
  for (let i = 0; i < samples.length; i++) samples[i] = Math.round(amp * Math.sin((2 * Math.PI * hz * i) / RATE));
  return { samples, sampleRate: RATE };
};
/** Raw 16-bit PCM as a response body, the way the provider sends it. */
const pcmBody = (samples: Int16Array) => new Blob([new Int16Array(samples)]);
const maxStep = (a: PcmAudio) => {
  let m = 0;
  for (let i = 1; i < a.samples.length; i++) m = Math.max(m, Math.abs(a.samples[i] - a.samples[i - 1]));
  return m;
};
const at = (sec: number) => Math.round(sec * RATE);

/* ---------------------------------- mixing ---------------------------------- */

describe("Music bed mixing", () => {
  it("loops a short track to length without a click, and cuts a long one", () => {
    const looped = loopToLength(sine(3), 8);
    assert.equal(looped.samples.length, at(8));
    assert.ok(maxStep(looped) <= maxStep(sine(3)) * 1.2, "the loop point is as smooth as the tone itself");
    assert.equal(loopToLength(sine(10), 4).samples.length, at(4));
    assert.equal(loopToLength({ samples: new Int16Array(0), sampleRate: RATE }, 2).samples.length, at(2), "no music gives silence of the right length");
  });

  it("levels music to a target loudness and fades its ends", () => {
    const quiet = levelTo(sine(2, 440, 500), -26);
    assert.ok(Math.abs(rmsDbfs(quiet) - -26) < 0.2);
    const faded = fadeEnds(sine(4), 1, 1);
    assert.equal(faded.samples[0], 0);
    assert.ok(Math.abs(faded.samples[at(0.5)]) <= 8000 * 0.55);
    assert.ok(rmsDbfs(faded, at(1.5), at(2.5)) > rmsDbfs(faded, 0, at(0.5)) + 6);
  });

  it("ducks while someone speaks, with a smooth fade down and back up", () => {
    const o = DEFAULT_MUSIC_BED;
    const gain = duckGain([{ startSec: 2, durationSec: 2 }], at(8), RATE, o);
    const floor = 10 ** (-o.duckDb / 20);
    assert.ok(gain[at(1)] > 0.99, "full level before the voice");
    assert.ok(Math.abs(gain[at(3.5)] - floor) < 0.03, "ducked in the middle of the line");
    assert.ok(gain[at(7.5)] > 0.99, "back to full once the voice is gone");
    let jump = 0;
    for (let i = 1; i < gain.length; i++) jump = Math.max(jump, Math.abs(gain[i] - gain[i - 1]));
    assert.ok(jump < 0.001, "no abrupt step in the gain");
    // The music starts dropping just before the line, not after it began.
    assert.ok(gain[at(2.0)] < 0.9);
  });

  it("keeps the music low across a short gap between lines", () => {
    const gain = duckGain([{ startSec: 1, durationSec: 1 }, { startSec: 2.4, durationSec: 1 }], at(5), RATE, DEFAULT_MUSIC_BED);
    const floor = 10 ** (-DEFAULT_MUSIC_BED.duckDb / 20);
    assert.ok(gain[at(2.2)] < floor * 1.6, "it does not pump up for a 0.4 s pause");
  });

  it("mixes music under the narration: quiet bed, ~14 dB lower while speaking, narration untouched", () => {
    const duration = 8;
    const speech = [{ startSec: 2, durationSec: 2 }];
    const musicOnly = mixMusicBed(null, sine(5, 220), speech, duration, RATE);
    assert.equal(musicOnly.samples.length, at(duration));
    const between = rmsDbfs(musicOnly, at(5.4), at(6.3));
    const during = rmsDbfs(musicOnly, at(2.6), at(3.6));
    assert.ok(Math.abs(between - DEFAULT_MUSIC_BED.bedDbfs) < 1, `bed ${between.toFixed(1)} dBFS`);
    assert.ok(between - during > 12 && between - during < 15.5, `ducked by ${(between - during).toFixed(1)} dB`);

    const voice = sine(2, 880, 9000);
    const narration: PcmAudio = { samples: new Int16Array(at(duration)), sampleRate: RATE };
    narration.samples.set(voice.samples, at(2));
    const mixed = mixMusicBed(narration, sine(5, 220), speech, duration, RATE);
    assert.ok(rmsDbfs(mixed, at(2.5), at(3.5)) > rmsDbfs(musicOnly, at(2.5), at(3.5)) + 15, "the voice sits well above the music");
    assert.equal(mixed.samples.length, at(duration));
  });
});

/* ---------------------------------- provider ---------------------------------- */

describe("Music providers", () => {
  it("is off without a key, and picks ElevenLabs when one is set", () => {
    assert.equal(resolveMusicConfig(), null);
    process.env.ELEVENLABS_API_KEY = "el-key";
    assert.deepEqual(resolveMusicConfig(), { provider: "elevenlabs", model: "music_v1", apiKey: "el-key", baseUrl: undefined });
    process.env.MUSIC_PROVIDER = "none";
    assert.equal(resolveMusicConfig(), null, "none switches it off");
    process.env.MUSIC_PROVIDER = "mock";
    assert.equal(resolveMusicConfig()?.provider, "mock");
  });

  it("asks for tracks in whole 10 s buckets, 20 to 60 s", () => {
    assert.equal(musicBucketSec(15), 20);
    assert.equal(musicBucketSec(23), 30);
    assert.equal(musicBucketSec(30), 40);
    assert.equal(musicBucketSec(90), 60);
  });

  it("describes each tone with no artist names", () => {
    for (const tone of ["professional", "friendly", "educational", "witty", "inspiring", "urgent"] as const) {
      assert.match(musicPrompt(tone), /Instrumental, no vocals/);
    }
  });

  it("asks ElevenLabs for an instrumental of the right length, reads raw PCM, and caches the track", async () => {
    process.env.ELEVENLABS_API_KEY = "el-key";
    const seen: { url: string; key: string | null; body: Record<string, unknown> }[] = [];
    globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
      seen.push({ url: String(url), key: new Headers(init.headers).get("xi-api-key"), body: JSON.parse(String(init.body)) });
      const pcm = sine(30);
      return new Response(pcmBody(pcm.samples));
    }) as typeof fetch;

    const first = await provideMusic("friendly", 23);
    assert.equal(seen.length, 1);
    assert.match(seen[0].url, /^https:\/\/api\.elevenlabs\.io\/v1\/music\?output_format=pcm_24000$/);
    assert.equal(seen[0].key, "el-key");
    assert.equal(seen[0].body.force_instrumental, true);
    assert.equal(seen[0].body.music_length_ms, 30_000);
    assert.equal(seen[0].body.model_id, "music_v1");
    assert.equal(seen[0].body.prompt, musicPrompt("friendly"));
    assert.equal(first.cached, false);
    assert.equal(first.audio.samples.length, at(30));
    assert.ok(Math.abs(first.costUsd - 0.075) < 1e-9, "30 s at $0.15/min");
    assert.match(first.licence, /ElevenLabs/);

    const second = await provideMusic("friendly", 22); // 22 s x 1.3 still fits the 30 s bucket
    assert.equal(seen.length, 1, "the same tone and length bucket reuses the stored track");
    assert.equal(second.cached, true);
    assert.equal(second.costUsd, 0);
    assert.equal(second.audio.samples.length, at(30));

    await provideMusic("urgent", 23);
    assert.equal(seen.length, 2, "another tone is another track");
  });

  it("averages interleaved stereo down to mono", async () => {
    process.env.ELEVENLABS_API_KEY = "el-key";
    const stereo = new Int16Array(at(20) * 2);
    for (let i = 0; i < at(20); i++) {
      stereo[2 * i] = 1000;
      stereo[2 * i + 1] = 3000;
    }
    globalThis.fetch = (async () => new Response(pcmBody(stereo))) as typeof fetch;
    const bed = await provideMusic("witty", 12); // a 20 s track
    assert.equal(bed.audio.samples.length, at(20));
    assert.equal(bed.audio.samples[100], 2000);
  });

  it("fails clearly on a rejected request, and retries a server error once", async () => {
    process.env.ELEVENLABS_API_KEY = "el-key";
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return new Response(JSON.stringify({ detail: { status: "invalid_api_key", message: "Invalid API key" } }), { status: 401 });
    }) as typeof fetch;
    await assert.rejects(() => provideMusic("friendly", 20), /401.*Invalid API key/);
    assert.equal(calls, 1, "a bad key is not retried");

    calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return calls === 1 ? new Response("busy", { status: 503 }) : new Response(pcmBody(sine(20).samples));
    }) as typeof fetch;
    const bed = await provideMusic("inspiring", 12);
    assert.equal(calls, 2);
    assert.equal(bed.audio.samples.length, at(20));
  });

  it("makes a local pad without a network when MUSIC_PROVIDER=mock", async () => {
    process.env.MUSIC_PROVIDER = "mock";
    globalThis.fetch = (async () => {
      throw new Error("the mock must not use the network");
    }) as typeof fetch;
    const bed = await provideMusic("professional", 12);
    assert.equal(bed.provider, "mock");
    assert.equal(bed.audio.samples.length, at(20));
    assert.ok(rmsDbfs(bed.audio) > -40);
    assert.equal((await provideMusic("professional", 12)).cached, true);
  });
});

/* ---------------------------------- whole videos ---------------------------------- */

async function setupWorkspace(brand: Partial<Workspace["brand"]> = {}): Promise<Workspace> {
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
  return repo.updateWorkspace(ws.id, { brand: { colors: ["#0f766e", "#f59e0b"], usp: "Painless dentistry", services: ["Teeth cleaning"], goals: ["More bookings"], logoAssetId: logo.id, tone: "friendly", ...brand } });
}

function probeAudio(file: string) {
  const out = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name:format=duration", "-of", "json", file]).toString()) as { streams: { codec_type: string; codec_name: string }[]; format: { duration: string } };
  return { kinds: out.streams.map((s) => `${s.codec_type}:${s.codec_name}`).sort(), duration: Number(out.format.duration) };
}

/** Loudness (dBFS RMS) of a stretch of the MP4's audio. */
function audioRms(file: string, fromSec: number, toSec: number): number {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-ss", String(fromSec), "-t", String(toSec - fromSec), "-i", file, "-vn", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], { maxBuffer: 64 * 1024 * 1024 });
  const pcm = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
  return rmsDbfs({ samples: pcm, sampleRate: RATE });
}

describe("Video with background music (offline)", () => {
  it("makes a music-only video when there is no voice, and says what was used", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.MUSIC_PROVIDER = "mock";
    process.env.TTS_PROVIDER = "none";
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");

    const c = compositionSchema.parse(done!.stages.composition?.output);
    const v = c.video!;
    assert.equal(v.voiceover, null);
    assert.deepEqual({ provider: v.music?.provider, tone: v.music?.tone, duckDb: v.music?.duckDb }, { provider: "mock", tone: "friendly", duckDb: DEFAULT_MUSIC_BED.duckDb });

    const file = path.join(tmp, "music-only.mp4");
    writeFileSync(file, (await (await getStorage()).get((await repo.getAsset(ws.id, c.assetId))!.storagePath))!);
    const probe = probeAudio(file);
    assert.deepEqual(probe.kinds, ["audio:aac", "video:h264"]);
    assert.ok(Math.abs(probe.duration - v.durationSec) < 0.15);
    assert.ok(audioRms(file, 2, Math.min(6, v.durationSec - 2)) > -40, "the music is audible");

    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((x) => x.id === "music")?.status, "pass");
    assert.equal(qc.passed, true, JSON.stringify(qc.checks.filter((x) => x.status === "fail")));
  });

  it("leaves the music out when the brand turns it off", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.MUSIC_PROVIDER = "mock";
    process.env.TTS_PROVIDER = "none";
    const repo = await getRepository();
    const ws = await setupWorkspace({ musicEnabled: false });
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");
    const v = compositionSchema.parse(done!.stages.composition?.output).video!;
    assert.equal(v.music, null);
    assert.equal(v.musicError, undefined);
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((x) => x.id === "music"), undefined);
  });

  it("still delivers the video, with a warning, when the music provider fails", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    process.env.ELEVENLABS_API_KEY = "el-key";
    process.env.TTS_PROVIDER = "none";
    globalThis.fetch = (async (url: string | URL) => {
      if (String(url).includes("api.elevenlabs.io")) return new Response(JSON.stringify({ detail: { message: "Invalid API key" } }), { status: 401 });
      return new Response("offline", { status: 503 });
    }) as typeof fetch;
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");
    const v = compositionSchema.parse(done!.stages.composition?.output).video!;
    assert.equal(v.music, null);
    assert.match(v.musicError ?? "", /Invalid API key/);
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((x) => x.id === "music")?.status, "warn");
  });
});
