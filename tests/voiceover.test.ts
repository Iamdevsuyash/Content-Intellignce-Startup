/**
 * Video voiceover (phase 2): WAV helpers, the Gemini TTS provider (stubbed `fetch`), spoken lines
 * and edits, timing scenes to the voice, WebVTT subtitles, the narration track in both renderers,
 * voiceover QC, and a whole offline video with a stubbed voice: the MP4 carries an AAC narration
 * track and the stage output its subtitles. Rendering tests are skipped without ffmpeg.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, before, describe, it } from "node:test";
import sharp from "sharp";
import { GEMINI_TONE_VOICES, resolveSpeechConfig, synthesizeSpeech } from "../src/lib/ai/speech";
import { durationOf, encodeWav, levelSpeech, mixAt, parseWav, trimSilence, type PcmAudio } from "../src/lib/audio/wav";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { createRegeneration, runGeneration } from "../src/lib/pipeline/orchestrator";
import { VIDEO_DURATION, VIDEO_TRANSITION_SEC, cleanSpoken, compositionSchema, qualityReportSchema, videoScriptSchema } from "../src/lib/pipeline/schemas";
import { syncVoiceover, timingWithVoice, voiceLeadSec, voiceLines } from "../src/lib/pipeline/stages/video-storyboard";
import { resetQuotaState } from "../src/lib/ai/quota";
import { speakVoiceover } from "../src/lib/pipeline/stages/voiceover";
import { getStorage } from "../src/lib/storage";
import type { Workspace } from "../src/lib/types";
import { buildFfmpegArgs, buildShotstackEdit, buildWebVtt, findFfmpeg, type VideoTimeline } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-voiceover-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.IMAGE_PROVIDER = "mock";
process.env.VIDEO_RENDER_PRESET = "ultrafast";
for (const k of ["AI_PROVIDER", "AI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY", "TTS_PROVIDER", "TTS_VOICE", "TTS_MODEL", "VIDEO_RENDERER"]) delete process.env[k];
// The voice has its own key, so the LLM stays on the offline mock.
process.env.TTS_API_KEY = "tts-test-key";
// Music has its own tests (music.test.ts); a key in the developer's shell must not reach a real provider here.
process.env.MUSIC_PROVIDER = "none";
// TTS allows 3 requests a minute; these tests make more. Budgets are tested in quota.test.ts.
process.env.AI_RATE_LIMITS = "off";

/** Gemini's real answer when a model's daily quota is used up. */
const dailyQuota429 = () =>
  new Response(
    JSON.stringify({
      error: {
        code: 429,
        message: "You exceeded your current quota, please check your plan and billing details.\nMore text.",
        status: "RESOURCE_EXHAUSTED",
        details: [
          { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier", quotaValue: "10" }] },
          { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "21668s" },
        ],
      },
    }),
    { status: 429 },
  );

const realFetch = globalThis.fetch;
const realWarn = console.warn;

/** A 440 Hz tone with the silence TTS models put around speech. */
function tone(seconds: number, rate = 24000, pad = 0.25): PcmAudio {
  const total = Math.round((seconds + 2 * pad) * rate);
  const samples = new Int16Array(total);
  for (let i = Math.round(pad * rate); i < total - Math.round(pad * rate); i++) samples[i] = Math.round(6000 * Math.sin((2 * Math.PI * 440 * i) / rate));
  return { samples, sampleRate: rate };
}

/** Gemini TTS stub: 0.4 s of "speech" per word; records each request. */
function stubTts(fail?: (text: string) => Response | null) {
  const requests: { url: string; body: { contents: { parts: { text: string }[] }[]; generationConfig: Record<string, unknown> } }[] = [];
  globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
    const u = String(url);
    if (u.includes("fonts.g")) return new Response("offline", { status: 503 });
    if (!u.includes(":generateContent")) throw new Error(`unexpected fetch ${u}`);
    const body = JSON.parse(String(init.body));
    requests.push({ url: u, body });
    const text: string = body.contents[0].parts[0].text;
    const failure = fail?.(text);
    if (failure) return failure;
    const wav = encodeWav(tone(text.split(/\s+/).length * 0.4));
    return Response.json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/wav", data: Buffer.from(wav).toString("base64") } }] } }], modelVersion: "gemini-3.8-flash-tts" });
  }) as typeof fetch;
  return requests;
}

before(() => {
  console.warn = () => undefined;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  resetQuotaState();
});
after(async () => {
  globalThis.fetch = realFetch;
  console.warn = realWarn;
  await rm(tmp, { recursive: true, force: true });
});

const script = videoScriptSchema.parse({
  headline: "Why do gums bleed?",
  beats: ["Plaque at the gumline irritates them", "Gentle brushing calms them down"],
  supportingLine: "Same-day appointments",
  cta: "Book your visit",
  voiceover: ["Narrator: Ever wondered why your gums bleed? 🦷", "Usually it's plaque sitting right at the gumline.", "", "Book your visit today. #smile"],
  caption: "Bleeding gums are common and usually an early, reversible sign of gum inflammation.",
  hashtags: ["gumhealth", "dentist", "varanasi"],
  altText: "A short video about bleeding gums.",
});

describe("WAV helpers", () => {
  it("round-trips 16-bit WAV and trims the silence around speech", () => {
    const a = tone(1);
    const back = parseWav(encodeWav(a));
    assert.equal(back.sampleRate, 24000);
    assert.deepEqual(back.samples, a.samples);
    const trimmed = trimSilence(back);
    assert.ok(Math.abs(durationOf(trimmed) - 1.1) < 0.03, `${durationOf(trimmed)} s: 1 s of speech plus 50 ms each side`);
    assert.equal(durationOf(trimSilence({ samples: new Int16Array(2400), sampleRate: 24000 })), 0);
  });

  it("places clips on one track and levels them below full scale", () => {
    const track = mixAt([{ audio: trimSilence(tone(0.5)), startSec: 1 }, { audio: trimSilence(tone(0.5)), startSec: 3 }], 4.5, 24000);
    assert.equal(durationOf(track), 4.5);
    assert.equal(track.samples[Math.round(0.5 * 24000)], 0, "silence before the first line");
    // The clip starts at 1 s with its 50 ms pad of silence, so the tone is heard from 1.05 s.
    assert.ok(track.samples.slice(Math.round(1.06 * 24000), Math.round(1.1 * 24000)).some((s) => s !== 0), "the first line is placed at 1 s");
    // Quiet and loud recordings both come out at about -16 dBFS (RMS of the voiced part).
    for (const gain of [0.2, 3]) {
      const scaled = { ...track, samples: track.samples.map((x) => Math.round(x * gain)) };
      const voiced = levelSpeech(scaled).samples.filter((x) => x !== 0);
      const rms = Math.sqrt(voiced.reduce((sum, x) => sum + x * x, 0) / voiced.length);
      assert.ok(Math.abs(20 * Math.log10(rms / 32768) + 16) < 1, `gain ${gain}: ${(20 * Math.log10(rms / 32768)).toFixed(1)} dBFS`);
    }
  });
});

describe("Gemini TTS provider", () => {
  it("speaks exactly the text, in a voice chosen by tone, and returns PCM", async () => {
    const requests = stubTts();
    const clip = await synthesizeSpeech({ text: "Bleeding gums? Here is why.", tone: "educational", task: "t" });
    assert.equal(requests[0].body.contents[0].parts[0].text, "Bleeding gums? Here is why.", "no instructions: TTS reads them aloud");
    assert.deepEqual(requests[0].body.generationConfig, {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: GEMINI_TONE_VOICES.educational } } },
    });
    assert.match(requests[0].url, /gemini-3\.8-flash-tts:generateContent$/);
    assert.equal(clip.voice, GEMINI_TONE_VOICES.educational);
    assert.equal(clip.audio.sampleRate, 24000);
    assert.ok(Math.abs(durationOf(clip.audio) - 2.5) < 0.01);
  });

  it("speaks in the brand's own voice when one is chosen, and a request's voice beats TTS_VOICE", async () => {
    const requests = stubTts();
    const voiceOf = (i: number) => (requests[i].body.generationConfig.speechConfig as { voiceConfig: { prebuiltVoiceConfig: { voiceName: string } } }).voiceConfig.prebuiltVoiceConfig.voiceName;
    const clip = await synthesizeSpeech({ text: "Book a visit today.", tone: "witty", voice: "Kore", task: "t" });
    assert.equal(voiceOf(0), "Kore");
    assert.equal(clip.voice, "Kore");

    const saved = process.env.TTS_VOICE;
    process.env.TTS_VOICE = "Zephyr";
    try {
      await synthesizeSpeech({ text: "Book a visit today.", tone: "witty", task: "t" });
      assert.equal(voiceOf(1), "Zephyr", "the env default applies when the brand has no voice");
      await synthesizeSpeech({ text: "Book a visit today.", tone: "witty", voice: "Kore", task: "t" });
      assert.equal(voiceOf(2), "Kore", "the brand's choice wins over the env default");
    } finally {
      if (saved === undefined) delete process.env.TTS_VOICE;
      else process.env.TTS_VOICE = saved;
    }
  });

  it("is off with TTS_PROVIDER=none, and all or nothing when a line fails", async () => {
    process.env.TTS_PROVIDER = "none";
    assert.equal(resolveSpeechConfig(), null);
    assert.equal(await speakVoiceover(["Hello there"], "friendly"), null);
    delete process.env.TTS_PROVIDER;

    const quotaBody = JSON.stringify({ error: { code: 400, message: "Invalid voice.\nMore details follow here." } });
    stubTts((text) => (text.startsWith("Second") ? new Response(quotaBody, { status: 400 }) : null));
    const result = await speakVoiceover(["First line here", "Second line here", "Third line"], "friendly");
    assert.ok(result && "error" in result);
    assert.equal(result.error, "Gemini TTS 400: Invalid voice.", "only the first line of Gemini's message");

    // A used-up daily quota moves to the fallback TTS model, then stops calling until the reset.
    const calls = stubTts(() => dailyQuota429());
    const first = await speakVoiceover(["One line"], "friendly");
    assert.deepEqual(
      calls.map((c) => c.url.match(/models\/([^:]+)/)?.[1]),
      ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"],
    );
    assert.ok(first && "error" in first && /daily quota for gemini-3\.8-flash-lite-tts is used up/.test(first.error), first && "error" in first ? first.error : "");
    await speakVoiceover(["Another line"], "friendly");
    assert.equal(calls.length, 2, "no calls once every key is known to be out for the day");
  });
});

describe("Spoken lines and timing", () => {
  it("cleans what TTS would read aloud, and falls back to the screen line or the CTA", () => {
    assert.equal(cleanSpoken("VO: [pause] Hello *warmly* there 👋 #hi"), "Hello there");
    assert.deepEqual(voiceLines(script, true), [
      "Ever wondered why your gums bleed?",
      "Usually it's plaque sitting right at the gumline.",
      "Gentle brushing calms them down",
      "Book your visit today.",
    ]);
    assert.deepEqual(voiceLines({ ...script, voiceover: [] }, true).at(-1), "Book your visit");
  });

  it("gives every scene time to speak its line before the next cross-fade", () => {
    const lines = [script.headline, ...script.beats];
    const voice = [1.2, 6.5, 0.8, 1.4];
    const t = timingWithVoice(lines, voice, true);
    for (let i = 0; i < lines.length; i++) assert.ok(t.scenes[i] >= voiceLeadSec(i) + voice[i] + VIDEO_TRANSITION_SEC, `scene ${i + 1}: ${t.scenes[i]} s`);
    assert.ok(t.scenes[1] > 7, "the long line stretches its scene");
    assert.ok(t.endCard >= voiceLeadSec(3) + 1.4);
    assert.ok(t.totalSec >= VIDEO_DURATION.min, `${t.totalSec} s`);
  });

  it("an edited line is spoken as edited; untouched lines keep their voiceover", () => {
    const edited = syncVoiceover(script, { ...script, beats: ["Floss gently every night", script.beats[1]], cta: "Call us today" });
    assert.equal(edited.voiceover[0], script.voiceover[0]);
    assert.equal(edited.voiceover[1], "Floss gently every night");
    assert.equal(edited.voiceover[3], "Call us today.");
  });

  it("writes WebVTT cues of at most two short lines", () => {
    const vtt = buildWebVtt([
      { text: "Ever wondered why your gums bleed when you brush them in the morning before work?", startSec: 0.1, durationSec: 4 },
      { text: "Book your visit today.", startSec: 61.5, durationSec: 1.25 },
    ]);
    assert.match(vtt, /^WEBVTT\n\n1\n00:00:00\.100 --> 00:00:04\.100\nEver wondered why your gums bleed when you\nbrush them in the morning before work\?\n/);
    for (const line of vtt.split("\n")) assert.ok(line.length <= 42 || line.includes("-->"), line);
    assert.match(vtt, /2\n00:01:01\.500 --> 00:01:02\.750\nBook your visit today\.\n$/);
  });
});

describe("Narration in the renderers", () => {
  const img = { bytes: new Uint8Array([1]), mimeType: "image/jpeg" as const, width: 1080, height: 1920 };
  const timeline: VideoTimeline = {
    width: 1080,
    height: 1920,
    fps: 30,
    transitionSec: 0.5,
    scenes: [
      { id: "a", durationSec: 4, background: img, motion: "zoom-in", overlay: null, overlayInSec: 0, overlayFadeSec: 0 },
      { id: "b", durationSec: 4, background: img, motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0 },
    ],
    audio: { bytes: new Uint8Array([1]), mimeType: "audio/wav", durationSec: 7.5 },
  };

  it("ffmpeg maps the narration as AAC, cut to the video's length", () => {
    const args = buildFfmpegArgs(timeline, [{ background: "/t/a.jpg", overlay: null }, { background: "/t/b.jpg", overlay: null }], "/t/out.mp4", { audio: "/t/n.wav" });
    assert.deepEqual(args.slice(args.indexOf("-i", args.indexOf("/t/b.jpg")), args.indexOf("-filter_complex")), ["-i", "/t/n.wav"]);
    const at = args.indexOf("-map", args.indexOf("[v]"));
    assert.deepEqual(args.slice(at, at + 10), ["-map", "2:a", "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-t", "7.5"]);
  });

  it("shotstack plays the narration on its own track from the start", () => {
    const edit = buildShotstackEdit(timeline, [{ background: "https://s/a", overlay: null }, { background: "https://s/b", overlay: null }], "https://s/n.wav");
    assert.deepEqual(edit.timeline.tracks.at(-1), { clips: [{ asset: { type: "audio", src: "https://s/n.wav", volume: 1 }, start: 0, length: 7.5 }] });
  });
});

/* ---------------------------------- pipeline ---------------------------------- */

async function setupWorkspace(): Promise<Workspace> {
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

describe("Video with voiceover (offline)", () => {
  it("narrates every scene, times scenes to the voice, and ships subtitles", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const requests = stubTts();
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");

    const c = compositionSchema.parse(done!.stages.composition?.output);
    const v = c.video!;
    assert.ok(v.voiceover, v.voiceoverError);
    assert.equal(v.voiceover.voice, GEMINI_TONE_VOICES.friendly);
    assert.equal(v.voiceover.lines.length, v.scenes.length + 1, "every scene and the closing card are spoken");
    assert.equal(requests.length, v.voiceover.lines.length);
    v.scenes.forEach((s, i) => {
      const line = v.voiceover!.lines[i];
      assert.ok(line.startSec >= s.startSec && line.startSec + line.durationSec <= s.startSec + s.durationSec, `scene ${i + 1} speaks inside its scene`);
    });
    assert.match(v.captions ?? "", /^WEBVTT/);

    const bytes = await (await getStorage()).get((await repo.getAsset(ws.id, c.assetId))!.storagePath);
    const file = path.join(tmp, "voiced.mp4");
    writeFileSync(file, bytes!);
    const streams = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name:format=duration", "-of", "json", file]).toString()) as { streams: { codec_type: string; codec_name: string }[]; format: { duration: string } };
    assert.deepEqual(streams.streams.map((s) => `${s.codec_type}:${s.codec_name}`).sort(), ["audio:aac", "video:h264"]);
    assert.ok(Math.abs(Number(streams.format.duration) - v.durationSec) < 0.15);

    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((x) => x.id === "voiceover")?.status, "pass");
    assert.equal(qc.passed, true, JSON.stringify(qc.checks.filter((x) => x.status === "fail")));

    // Editing a line re-speaks it as edited.
    const vs = videoScriptSchema.parse(done!.stages.script?.output);
    const v2 = (await runGeneration(ws.id, (await createRegeneration(ws.id, done!.id, { fromStage: "composition", edits: { beats: ["Floss gently every night", ...vs.beats.slice(1)] } })).id))!;
    assert.equal(v2.status, "completed", v2.error ?? "");
    assert.equal(compositionSchema.parse(v2.stages.composition?.output).video?.voiceover?.lines[1].text, "Floss gently every night");
  });

  it("stays silent and says why when the voice fails", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    stubTts(() => dailyQuota429());
    const repo = await getRepository();
    const ws = await setupWorkspace();
    const gen = await repo.createGeneration(ws.id, { format: "video", input: { topic: "Why gums bleed while brushing", platform: "instagram" } });
    const done = await runGeneration(ws.id, gen.id);
    assert.equal(done?.status, "completed", done?.error ?? "");
    const v = compositionSchema.parse(done!.stages.composition?.output).video!;
    assert.equal(v.voiceover, null);
    assert.match(v.voiceoverError ?? "", /daily quota/);
    assert.equal(v.captions, null);
    const qc = qualityReportSchema.parse(done!.stages.quality_check?.output);
    assert.equal(qc.checks.find((x) => x.id === "voiceover")?.status, "warn");
  });
});
