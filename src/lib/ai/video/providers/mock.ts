/**
 * Offline stand-in: a slow push-in over the still, made with ffmpeg (no network, no key, no cost).
 * Used by tests and for trying the pipeline without a clip provider; it is never picked unless
 * `VIDEO_CLIP_PROVIDER=mock`.
 */
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { findFfmpeg } from "@/lib/video/ffmpeg";
import { VideoClipProviderError, type VideoClip, type VideoClipProvider, type VideoClipRequest } from "../types";

export const MOCK_CLIP_LICENCE = "Synthesized locally; no third-party rights.";
const FPS = 24;
const SIZES: Record<VideoClipRequest["aspect"], [number, number]> = { "9:16": [270, 480], "16:9": [480, 270], "1:1": [360, 360] };

export const mockVideoClipProvider: VideoClipProvider = {
  name: "mock",
  async generate(req: VideoClipRequest): Promise<VideoClip> {
    const started = Date.now();
    const bin = await findFfmpeg();
    if (!bin) throw new VideoClipProviderError("The mock clip needs ffmpeg; install it or set FFMPEG_PATH.", "mock");
    const [w, h] = SIZES[req.aspect];
    const frames = Math.max(1, Math.round(req.durationSec * FPS));
    const dir = await mkdtemp(path.join(tmpdir(), "sitare-clip-"));
    try {
      const input = path.join(dir, req.image.mimeType === "image/png" ? "in.png" : "in.jpg");
      const output = path.join(dir, "out.mp4");
      await writeFile(input, req.image.bytes);
      const filter = `scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase,crop=${w * 2}:${h * 2},zoompan=z='1+0.15*on/${frames}':d=${frames}:s=${w}x${h}:fps=${FPS},format=yuv420p`;
      await run(bin, ["-y", "-loglevel", "error", "-i", input, "-vf", filter, "-frames:v", String(frames), "-an", "-c:v", "libx264", "-preset", "ultrafast", "-movflags", "+faststart", output]);
      return { bytes: new Uint8Array(await readFile(output)), mimeType: "video/mp4", durationSec: frames / FPS, provider: "mock", model: "mock-push-in", latencyMs: Date.now() - started, costUsd: 0, licence: MOCK_CLIP_LICENCE };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
};

function run(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new VideoClipProviderError(`ffmpeg failed: ${stderr.slice(-200)}`, "mock"))));
  });
}
