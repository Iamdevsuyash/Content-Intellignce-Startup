/**
 * Reading video files with ffprobe/ffmpeg: size, length, codec, audio, and a poster frame. Server
 * only. Sources are local paths or signed URLs (`StorageBackend.mediaSource`), so large clips are
 * never loaded into memory. Without ffprobe the caller falls back to what the browser measured.
 */
import "server-only";
import { spawn } from "node:child_process";
import path from "node:path";

export interface VideoMeta {
  /** As displayed: a phone clip tagged "rotated 90°" has its sides swapped here. */
  width: number;
  height: number;
  durationSec: number;
  codec: string;
  hasAudio: boolean;
  fps: number;
}

interface ProbeJson {
  streams?: {
    codec_type?: string;
    codec_name?: string;
    width?: number;
    height?: number;
    duration?: string;
    avg_frame_rate?: string;
    r_frame_rate?: string;
    tags?: { rotate?: string };
    side_data_list?: { rotation?: number }[];
  }[];
  format?: { duration?: string };
}

/** Pure: turns ffprobe's JSON into `VideoMeta`, or null when there is no usable video stream. */
export function parseProbe(json: ProbeJson): VideoMeta | null {
  const video = json.streams?.find((s) => s.codec_type === "video" && s.width && s.height);
  if (!video?.width || !video.height) return null;
  const rotation = Math.abs(Number(video.side_data_list?.find((d) => typeof d.rotation === "number")?.rotation ?? video.tags?.rotate ?? 0)) % 180;
  const turned = rotation === 90;
  const duration = Number(json.format?.duration ?? video.duration);
  const [num, den] = (video.avg_frame_rate && video.avg_frame_rate !== "0/0" ? video.avg_frame_rate : (video.r_frame_rate ?? "0/1")).split("/").map(Number);
  return {
    width: turned ? video.height : video.width,
    height: turned ? video.width : video.height,
    durationSec: Number.isFinite(duration) && duration > 0 ? duration : 0,
    codec: video.codec_name ?? "unknown",
    hasAudio: Boolean(json.streams?.some((s) => s.codec_type === "audio")),
    fps: den ? Math.round((num / den) * 100) / 100 : 0,
  };
}

function binary(name: "ffmpeg" | "ffprobe"): string {
  const own = process.env[name === "ffmpeg" ? "FFMPEG_PATH" : "FFPROBE_PATH"]?.trim();
  if (own) return own;
  // FFMPEG_PATH=/opt/ff/ffmpeg implies /opt/ff/ffprobe.
  const sibling = process.env.FFMPEG_PATH?.trim();
  return name === "ffprobe" && sibling ? path.join(path.dirname(sibling), "ffprobe") : name;
}

function exec(bin: string, args: string[], timeoutMs: number): Promise<{ code: number | null; stdout: Buffer; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.stdout.on("data", (c: Buffer) => out.push(c));
    child.stderr.on("data", (c: Buffer) => (stderr = (stderr + c.toString()).slice(-4_000)));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: Buffer.concat(out), stderr });
    });
  });
}

const checked = new Map<string, Promise<boolean>>();

/** Whether ffprobe runs here (it ships with ffmpeg). Cached per binary. */
export async function hasFfprobe(): Promise<boolean> {
  const bin = binary("ffprobe");
  if (!checked.has(bin)) checked.set(bin, exec(bin, ["-version"], 10_000).then((r) => r.code === 0, () => false));
  return checked.get(bin)!;
}

/** Probes a file or URL. Throws when ffprobe cannot read it as a video. */
export async function probeVideo(source: string): Promise<VideoMeta> {
  const r = await exec(binary("ffprobe"), ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,duration,avg_frame_rate,r_frame_rate:stream_tags=rotate:stream_side_data=rotation:format=duration", "-of", "json", source], 30_000);
  if (r.code !== 0) throw new Error(`This file could not be read as a video${r.stderr ? ` (${r.stderr.trim().split("\n").pop()?.slice(0, 120)})` : ""}.`);
  const meta = parseProbe(JSON.parse(r.stdout.toString()) as ProbeJson);
  if (!meta) throw new Error("This file has no video track.");
  return meta;
}

/** One frame as a JPEG, at most `maxSide` px on the long side (ffmpeg applies phone rotation itself). */
export async function extractPoster(source: string, atSec: number, maxSide = 1280): Promise<Uint8Array> {
  const scale = `scale='if(gt(iw,ih),min(${maxSide},iw),-2)':'if(gt(iw,ih),-2,min(${maxSide},ih))'`;
  const r = await exec(binary("ffmpeg"), ["-v", "error", "-ss", String(Math.max(0, atSec)), "-i", source, "-frames:v", "1", "-vf", scale, "-q:v", "3", "-f", "image2pipe", "-vcodec", "mjpeg", "-"], 60_000);
  if (r.code !== 0 || r.stdout.length < 100) throw new Error(`Could not take a frame from the video${r.stderr ? ` (${r.stderr.trim().split("\n").pop()?.slice(0, 120)})` : ""}.`);
  return new Uint8Array(r.stdout);
}
