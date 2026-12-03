/**
 * Local renderer: one ffmpeg run turns the timeline into an H.264 MP4 (yuv420p, +faststart, so
 * every platform and browser plays it). Free, and ~1× real time on a single CPU core for 1080×1920.
 *
 * Per scene: `zoompan` moves over the (supersampled) picture, the overlay is looped for the
 * scene's length and faded in, and `xfade` cross-fades consecutive scenes.
 */
import "server-only";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { availableParallelism, tmpdir } from "node:os";
import path from "node:path";
import type { Motion } from "@/lib/pipeline/schemas";
import { LOOK_SCALE, VideoRenderError, hasPerJoin, joinOverlap, round3, sceneFrames, timelineDuration, type JoinKind, type RenderContext, type TimelineLook, type VideoRenderer, type VideoTimeline } from "./types";

/**
 * Every picture is converted once, before motion, to what players expect from HD video: BT.709,
 * limited range. JPEGs decode as full range and PNGs as RGB; left as is, the file plays with
 * washed-out or crushed colours on some players.
 */
const TO_YUV = "scale=out_color_matrix=bt709:out_range=tv,format=";
/** How far the camera zooms (or how far a pan is zoomed in) over a scene. */
export const MOTION_ZOOM = 0.1;
const DEFAULT_TIMEOUT_MS = 180_000;
/** Most of the time goes to x264; more threads mostly cost memory. */
const MAX_THREADS = 4;

const available = new Map<string, Promise<boolean>>();

/**
 * The ffmpeg binary to use: `FFMPEG_PATH`, else `ffmpeg` on PATH, else the static build bundled
 * with `ffmpeg-static` (what serverless hosts such as Vercel have). Null when none runs.
 */
export async function findFfmpeg(): Promise<string | null> {
  const candidates = [process.env.FFMPEG_PATH?.trim() || "ffmpeg"];
  // `FFMPEG_NO_BUNDLED=1` (the test script) keeps the bundled build out, so a machine without a real ffmpeg skips the render tests as before.
  if (!process.env.FFMPEG_PATH?.trim() && process.env.FFMPEG_NO_BUNDLED !== "1") candidates.push("bundled");
  for (const candidate of candidates) {
    const bin = candidate === "bundled" ? await bundledFfmpeg() : candidate;
    if (bin && (await runs(bin))) return bin;
  }
  return null;
}

/**
 * Whether videos can be rendered, for pages deciding to offer them. Unlike `findFfmpeg` it does not run
 * the bundled build: on Vercel that binary is only shipped with the render routes, not with the pages,
 * so running it there would always fail and hide the video option. The render route itself still
 * fails with a clear message if the binary turns out to be missing.
 */
export async function ffmpegAvailable(): Promise<boolean> {
  if (await findFfmpeg()) return true;
  if (process.env.FFMPEG_PATH?.trim() || process.env.FFMPEG_NO_BUNDLED === "1") return false;
  return Boolean(await bundledFfmpeg());
}

function runs(bin: string): Promise<boolean> {
  if (!available.has(bin)) {
    available.set(
      bin,
      run(bin, ["-hide_banner", "-version"], 10_000).then(
        (r) => r.code === 0,
        () => false,
      ),
    );
  }
  return available.get(bin)!;
}

async function bundledFfmpeg(): Promise<string | null> {
  return (await loadBundled()).path;
}

async function loadBundled(): Promise<{ path: string | null; error: string | null }> {
  try {
    const mod = (await import("ffmpeg-static")) as { default?: string | null };
    return { path: mod.default ?? null, error: null };
  } catch (err) {
    return { path: null, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Everything that decides whether videos can be made here, for the status route and the logs. No secrets. */
export async function inspectFfmpeg() {
  const bundled = await loadBundled();
  const configured = process.env.FFMPEG_PATH?.trim() || "ffmpeg";
  return {
    configuredBinary: configured,
    configuredBinaryRuns: await runs(configured),
    bundledDisabledByEnv: process.env.FFMPEG_NO_BUNDLED === "1",
    bundledPath: bundled.path,
    bundledFileExists: bundled.path ? existsSync(bundled.path) : false,
    bundledImportError: bundled.error,
    platform: `${process.platform}/${process.arch}`,
  };
}

export const ffmpegRenderer: VideoRenderer = {
  name: "ffmpeg",
  async render(timeline: VideoTimeline, ctx: RenderContext = {}) {
    const bin = await findFfmpeg();
    if (!bin) throw new VideoRenderError("ffmpeg is not installed; install it or set FFMPEG_PATH.", "ffmpeg");
    if (!timeline.scenes.length) throw new VideoRenderError("The video has no scenes.", "ffmpeg");

    const dir = await mkdtemp(path.join(tmpdir(), "sitare-video-"));
    try {
      const files = await Promise.all(
        timeline.scenes.map(async (scene, k) => {
          const background = path.join(dir, `scene-${k}-bg.${scene.background.mimeType === "image/png" ? "png" : "jpg"}`);
          await writeFile(background, scene.background.bytes);
          let overlay: string | null = null;
          if (scene.overlay) {
            overlay = path.join(dir, `scene-${k}-overlay.png`);
            await writeFile(overlay, scene.overlay.bytes);
          }
          // A clip plays instead of the still when storage can hand ffmpeg something to open; otherwise the still stands in.
          const source = scene.clip ? await ctx.clipSource?.(scene.clip.storagePath) : null;
          return { background, overlay, clip: scene.clip && source ? { source, trimStartSec: scene.clip.trimStartSec, durationSec: scene.clip.durationSec } : null };
        }),
      );
      // Layers (AI mark, doctor strip) are frame-sized PNGs drawn over the finished scenes.
      const layers = await Promise.all(
        (timeline.layers ?? []).map(async (layer, k) => {
          const file = path.join(dir, `layer-${k}.png`);
          await writeFile(file, layer.overlay.bytes);
          return { file, startSec: layer.startSec, durationSec: layer.durationSec, fadeSec: layer.fadeSec };
        }),
      );
      let audio: string | null = null;
      if (timeline.audio) {
        audio = path.join(dir, "narration.wav");
        await writeFile(audio, timeline.audio.bytes);
      }
      const output = path.join(dir, "video.mp4");
      const started = Date.now();
      const timeoutMs = ctx.deadline ? Math.max(5_000, ctx.deadline - Date.now()) : DEFAULT_TIMEOUT_MS;
      const args = buildFfmpegArgs(timeline, files, output, {
        preset: process.env.VIDEO_RENDER_PRESET?.trim() || "veryfast",
        threads: Math.min(MAX_THREADS, availableParallelism()),
        audio,
        layers,
      });
      const result = await run(bin, args, timeoutMs);
      if (result.timedOut) throw new VideoRenderError(`ffmpeg did not finish within ${Math.round(timeoutMs / 1000)} s.`, "ffmpeg");
      if (result.code !== 0) throw new VideoRenderError(`ffmpeg failed (exit ${result.code}): ${result.stderr.trim().slice(-600)}`, "ffmpeg");

      return {
        bytes: new Uint8Array(await readFile(output)),
        mimeType: "video/mp4" as const,
        width: timeline.width,
        height: timeline.height,
        durationSec: timelineDuration(timeline),
        renderer: "ffmpeg" as const,
        renderMs: Date.now() - started,
        costUsd: 0,
      };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
};

/**
 * ffmpeg arguments for a timeline whose scene files are on disk. Pure, so the filter graph can be
 * tested without running ffmpeg. Expressions are single-quoted for the filtergraph parser.
 */
export function buildFfmpegArgs(
  t: VideoTimeline,
  files: { background: string; overlay: string | null; /** A video to play instead of the picture: a path or URL, and the part of it to use. */ clip?: { source: string; trimStartSec: number; durationSec: number } | null }[],
  output: string,
  opts: {
    preset?: string;
    threads?: number;
    /** Narration WAV on disk, when the timeline has audio. */
    audio?: string | null;
    /** The timeline's layers as files on disk, in the same order. */
    layers?: { file: string; startSec: number; durationSec: number; fadeSec: number }[];
  } = {},
): string[] {
  const { width: W, height: H, fps } = t;
  const inputs: string[] = [];
  const graph: string[] = [];
  let input = 0;

  t.scenes.forEach((scene, k) => {
    const frames = sceneFrames(scene, fps);
    const clip = files[k].clip;
    if (clip) {
      // Cover-crop to the frame, hold the last frame if the clip runs out, and cut to exactly the scene's frames.
      const available = Math.max(0.1, clip.durationSec - clip.trimStartSec);
      const hold = Math.max(0, frames - Math.round(available * fps)) + 2;
      inputs.push("-ss", String(round3(clip.trimStartSec)), "-t", String(round3(Math.min(frames / fps, available) + 0.25)), "-i", clip.source);
      graph.push(
        `[${input++}:v]fps=${fps},scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},${TO_YUV}yuv420p,setsar=1,tpad=stop_mode=clone:stop=${hold},trim=end_frame=${frames},setpts=PTS-STARTPTS[b${k}]`,
      );
    } else {
      inputs.push("-i", files[k].background);
      graph.push(`[${input++}:v]${TO_YUV}yuv420p,zoompan=${zoompan(scene.motion, frames)}:d=${frames}:s=${W}x${H}:fps=${fps},setsar=1[b${k}]`);
    }
    if (files[k].overlay) {
      inputs.push("-i", files[k].overlay!);
      const fadeSec = Math.max(0, Math.min(scene.overlayFadeSec, frames / fps));
      const fadeAt = round3(Math.max(0, Math.min(scene.overlayInSec, frames / fps - fadeSec)));
      const fade = fadeSec > 0 ? `,fade=t=in:st=${fadeAt}:d=${fadeSec}:alpha=1` : "";
      graph.push(
        `[${input++}:v]${TO_YUV}yuva420p,loop=loop=${frames - 1}:size=1:start=0,setpts=N/${fps}/TB${fade}[o${k}]`,
        `[b${k}][o${k}]overlay=0:0:format=yuv420:eof_action=pass[s${k}]`,
      );
    } else {
      graph.push(`[b${k}]null[s${k}]`);
    }
  });

  const n = t.scenes.length;
  const layers = opts.layers ?? [];
  const look = lookFilter(t.look);
  // With layers or a look, the scenes end in `vbase` and each step is drawn over the one before.
  const joined = layers.length || look ? "vbase" : "v";
  if (n === 1) {
    graph.push(`[s0]null[${joined}]`);
  } else if (hasPerJoin(t)) {
    // Each join has its own kind and length: `acc` is how long the chain built so far plays, and an xfade
    // starts `overlap` seconds before its end. A cut joins with concat, which keeps that arithmetic exact.
    let prev = "s0";
    let acc = sceneFrames(t.scenes[0], fps) / fps;
    for (let k = 1; k < n; k++) {
      const label = k === n - 1 ? joined : `x${k}`;
      const overlap = joinOverlap(t, k);
      const own = sceneFrames(t.scenes[k], fps) / fps;
      if (overlap > 0) {
        graph.push(`[${prev}][s${k}]xfade=transition=${XFADE[t.scenes[k].transitionIn!.kind]}:duration=${overlap}:offset=${round3(acc - overlap)}[${label}]`);
      } else {
        graph.push(`[${prev}][s${k}]concat=n=2:v=1:a=0[${label}]`);
      }
      acc += own - overlap;
      prev = label;
    }
  } else if (t.transitionSec > 0) {
    let prev = "s0";
    let offset = 0;
    for (let k = 1; k < n; k++) {
      offset += sceneFrames(t.scenes[k - 1], fps) / fps - t.transitionSec;
      const label = k === n - 1 ? joined : `x${k}`;
      graph.push(`[${prev}][s${k}]xfade=transition=${XFADE[t.transition ?? "fade"]}:duration=${t.transitionSec}:offset=${round3(offset)}[${label}]`);
      prev = label;
    }
  } else {
    graph.push(`${t.scenes.map((_, k) => `[s${k}]`).join("")}concat=n=${n}:v=1:a=0[${joined}]`);
  }

  // Lighting applies to the footage only, so the layers (AI mark, doctor strip, templates) keep their colours.
  let below = joined;
  if (look) {
    const out = layers.length ? "vlook" : "v";
    graph.push(`[${joined}]${look}[${out}]`);
    below = out;
  }

  // Layers last the whole video as a looped still, switched on for their stretch (and faded in).
  const total = Math.round(timelineDuration(t) * fps) + 2;
  layers.forEach((layer, i) => {
    inputs.push("-i", layer.file);
    const fade = layer.fadeSec > 0 ? `,fade=t=in:st=${round3(layer.startSec)}:d=${layer.fadeSec}:alpha=1` : "";
    const out = i === layers.length - 1 ? "v" : `y${i}`;
    graph.push(
      `[${input++}:v]${TO_YUV}yuva420p,loop=loop=${total - 1}:size=1:start=0,setpts=N/${fps}/TB${fade}[l${i}]`,
      `[${below}][l${i}]overlay=0:0:format=yuv420:eof_action=pass:enable='between(t,${round3(layer.startSec)},${round3(layer.startSec + layer.durationSec)})'[${out}]`,
    );
    below = out;
  });

  // Narration: one input after the pictures, AAC in the MP4, cut to the video's length.
  const audio = opts.audio
    ? ["-map", `${input}:a`, "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-t", String(timelineDuration(t))]
    : [];
  if (opts.audio) inputs.push("-i", opts.audio);

  return [
    "-hide_banner",
    "-v",
    "error",
    "-y",
    ...inputs,
    "-filter_complex",
    graph.join(";"),
    "-map",
    "[v]",
    ...audio,
    "-c:v",
    "libx264",
    "-preset",
    opts.preset ?? "veryfast",
    "-crf",
    "21",
    "-pix_fmt",
    "yuv420p",
    ...["-color_range", "tv", "-colorspace", "bt709"],
    "-r",
    String(fps),
    ...(opts.threads ? ["-threads", String(opts.threads)] : []),
    "-movflags",
    "+faststart",
    output,
  ];
}

/** ffmpeg `xfade` transition for each join kind (`cut` never reaches it). */
const XFADE: Record<JoinKind, string> = { cut: "fade", fade: "fade", slide: "slideleft", wipe: "wipeleft", zoom: "zoomin", whip: "smoothleft" };

/**
 * ffmpeg filters for the lighting sliders, or null when nothing is changed. Strengths come from
 * `LOOK_SCALE`; warmth shifts red against blue in the shadows, mids and highlights alike: strong enough
 * to see, not enough to ruin a picture.
 */
export function lookFilter(look: TimelineLook | null | undefined): string | null {
  if (!look) return null;
  const c = (v: number) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
  const [b, k, s, w] = [c(look.brightness), c(look.contrast), c(look.saturation), c(look.warmth)];
  const parts: string[] = [];
  if (b || k || s) parts.push(`eq=brightness=${round3(b * LOOK_SCALE.brightness)}:contrast=${round3(1 + k * LOOK_SCALE.contrast)}:saturation=${round3(1 + s * LOOK_SCALE.saturation)}`);
  if (w) {
    const x = round3(w * LOOK_SCALE.warmth);
    parts.push(`colorbalance=rs=${x}:bs=${-x}:rm=${x}:bm=${-x}:rh=${x}:bh=${-x}`);
  }
  return parts.length ? parts.join(",") : null;
}

/** zoompan zoom and position over `frames` frames; `on` is the output frame number. */
function zoompan(motion: Motion, frames: number): string {
  const p = frames > 1 ? `on/${frames - 1}` : "0";
  const z = MOTION_ZOOM;
  const centreX = "x='iw/2-(iw/zoom/2)'";
  const centreY = "y='ih/2-(ih/zoom/2)'";
  switch (motion) {
    case "zoom-in":
      return `z='1+${z}*${p}':${centreX}:${centreY}`;
    case "zoom-out":
      return `z='${1 + z}-${z}*${p}':${centreX}:${centreY}`;
    case "pan-left":
      return `z='${1 + z}':x='(iw-iw/zoom)*(1-${p})':${centreY}`;
    case "pan-right":
      return `z='${1 + z}':x='(iw-iw/zoom)*${p}':${centreY}`;
    case "none":
      return "z='1':x='0':y='0'";
  }
}

interface RunResult {
  code: number | null;
  stderr: string;
  timedOut: boolean;
}

function run(bin: string, args: string[], timeoutMs: number): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-20_000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr, timedOut });
    });
  });
}
