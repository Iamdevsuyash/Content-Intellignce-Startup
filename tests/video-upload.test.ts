/**
 * Business video clips, upload side: ffprobe parsing (including phone rotation), the length and size
 * rules, the storage methods behind direct uploads, and the two-step upload (target, then complete)
 * against local storage with real clips made by ffmpeg. Tests that need ffmpeg are skipped without it.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { completeVideoUpload, createVideoUploadTarget, deleteAssetAndFile, readAssetPoster } from "../src/lib/assets/service";
import { UploadError } from "../src/lib/assets/upload";
import { MAX_CLIP_SEC, MAX_VIDEO_UPLOAD_BYTES, validateVideoMeta } from "../src/lib/assets/video-upload";
import { getRepository } from "../src/lib/data";
import { LocalStorage } from "../src/lib/storage/local";
import { getStorage } from "../src/lib/storage";
import { findFfmpeg } from "../src/lib/video";
import { hasFfprobe, parseProbe } from "../src/lib/video/probe";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-video-upload-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
delete process.env.FFPROBE_PATH;
delete process.env.FFMPEG_PATH;
before(() => undefined);
after(async () => rm(tmp, { recursive: true, force: true }));

/** A short coloured test clip (H.264 + silent AAC when `audio`), `seconds` long. */
function makeClip(name: string, { seconds = 3, size = "360x640", audio = false }: { seconds?: number; size?: string; audio?: boolean } = {}): Uint8Array {
  const file = path.join(tmp, name);
  const args = ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=size=${size}:rate=30:duration=${seconds}`];
  if (audio) args.push("-f", "lavfi", "-i", `sine=frequency=440:duration=${seconds}`, "-c:a", "aac");
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", "-movflags", "+faststart", file);
  execFileSync("ffmpeg", args);
  return new Uint8Array(readFileSync(file));
}

async function newWorkspace() {
  const repo = await getRepository();
  return repo.createWorkspace(`usr_${Math.random()}`, { name: "SmileCare", industry: "dental", location: "Varanasi", description: "", handle: "@s", followers: 1, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
}

describe("ffprobe parsing", () => {
  it("reads size, length, codec, audio and frame rate", () => {
    const meta = parseProbe({
      streams: [
        { codec_type: "video", codec_name: "h264", width: 1920, height: 1080, avg_frame_rate: "30000/1001" },
        { codec_type: "audio", codec_name: "aac" },
      ],
      format: { duration: "12.480000" },
    });
    assert.deepEqual(meta, { width: 1920, height: 1080, durationSec: 12.48, codec: "h264", hasAudio: true, fps: 29.97 });
  });

  it("swaps the sides of a phone clip tagged as rotated", () => {
    const side = parseProbe({ streams: [{ codec_type: "video", codec_name: "hevc", width: 1920, height: 1080, side_data_list: [{ rotation: -90 }] }], format: { duration: "5" } });
    assert.deepEqual([side?.width, side?.height], [1080, 1920]);
    const tag = parseProbe({ streams: [{ codec_type: "video", codec_name: "h264", width: 1280, height: 720, tags: { rotate: "270" } }], format: { duration: "5" } });
    assert.deepEqual([tag?.width, tag?.height], [720, 1280]);
    const upside = parseProbe({ streams: [{ codec_type: "video", codec_name: "h264", width: 1280, height: 720, side_data_list: [{ rotation: 180 }] }], format: { duration: "5" } });
    assert.deepEqual([upside?.width, upside?.height], [1280, 720], "180° keeps the sides");
  });

  it("returns null without a video track and zero for an unknown length", () => {
    assert.equal(parseProbe({ streams: [{ codec_type: "audio" }] }), null);
    assert.equal(parseProbe({}), null);
    assert.equal(parseProbe({ streams: [{ codec_type: "video", width: 640, height: 360 }] })?.durationSec, 0);
  });
});

describe("Clip rules", () => {
  const ok = { width: 1080, height: 1920, durationSec: 12 };
  it("accepts a normal clip", () => assert.doesNotThrow(() => validateVideoMeta(ok)));
  it("rejects clips that are too short, too long, too small or too large", () => {
    assert.throws(() => validateVideoMeta({ ...ok, durationSec: 0.4 }), /at least 1 second/);
    assert.throws(() => validateVideoMeta({ ...ok, durationSec: MAX_CLIP_SEC + 1 }), /60 seconds or shorter/);
    assert.throws(() => validateVideoMeta({ ...ok, width: 200 }), /short side/);
    assert.throws(() => validateVideoMeta({ ...ok, height: 8000 }), /long side/);
    assert.throws(() => validateVideoMeta({ ...ok, durationSec: 0 }), UploadError);
  });
});

describe("Local storage for direct uploads", () => {
  it("reports size, a media source ffmpeg can open, and an upload target", async () => {
    const storage = new LocalStorage(path.join(tmp, "local-root"));
    assert.equal(await storage.stat("ws/uploads/a.mp4"), null);
    assert.equal(await storage.mediaSource("ws/uploads/a.mp4"), null);
    await storage.put("ws/uploads/a.mp4", new Uint8Array(1234));
    assert.deepEqual(await storage.stat("ws/uploads/a.mp4"), { bytes: 1234 });
    assert.equal(await storage.mediaSource("ws/uploads/a.mp4"), path.join(tmp, "local-root", "ws/uploads/a.mp4"));
    assert.deepEqual(await storage.createUploadTarget("ws/uploads/b.mp4"), { kind: "local", path: "ws/uploads/b.mp4" });
    await assert.rejects(() => storage.createUploadTarget("../escape.mp4"), /Invalid storage path/);
  });
});

describe("Video upload flow", () => {
  it("hands out a path inside the workspace and refuses files that are too big", async () => {
    const ws = await newWorkspace();
    const { target, path: p, maxBytes } = await createVideoUploadTarget(ws.id, "video/mp4", 5_000_000);
    assert.match(p, new RegExp(`^${ws.id}/uploads/[0-9a-f-]{36}\\.mp4$`));
    assert.deepEqual(target, { kind: "local", path: p });
    assert.equal(maxBytes, MAX_VIDEO_UPLOAD_BYTES);
    await assert.rejects(() => createVideoUploadTarget(ws.id, "video/mp4", MAX_VIDEO_UPLOAD_BYTES + 1), /100 MB or smaller/);
  });

  it("turns an uploaded clip into a video asset with length, size and a poster", async (t) => {
    if (!(await findFfmpeg()) || !(await hasFfprobe())) return t.skip("ffmpeg/ffprobe are not installed");
    const ws = await newWorkspace();
    const storage = await getStorage();
    const { path: p } = await createVideoUploadTarget(ws.id, "video/mp4", 1000);
    await storage.put(p, makeClip("ok.mp4", { seconds: 3, audio: true }), "video/mp4");

    const asset = await completeVideoUpload(ws.id, { path: p, contentType: "video/mp4", description: "Our reception", tags: ["clinic"] });
    assert.equal(asset.type, "video");
    assert.deepEqual([asset.width, asset.height], [360, 640]);
    assert.ok(Math.abs((asset.durationSec ?? 0) - 3) < 0.2);
    assert.ok(asset.bytes > 1000);
    assert.equal(asset.posterPath, p.replace(".mp4", "-poster.jpg"));
    const poster = await readAssetPoster(ws.id, asset.id);
    assert.deepEqual([...poster!.slice(0, 2)], [0xff, 0xd8], "the poster is a JPEG");

    assert.equal(await deleteAssetAndFile(ws.id, asset.id), true);
    assert.equal(await storage.get(p), null, "the clip is removed");
    assert.equal(await storage.get(asset.posterPath!), null, "and its poster");
  });

  it("rejects what is not a video, a clip that is too long, another workspace's path, and a missing upload", async (t) => {
    if (!(await findFfmpeg()) || !(await hasFfprobe())) return t.skip("ffmpeg/ffprobe are not installed");
    const ws = await newWorkspace();
    const other = await newWorkspace();
    const storage = await getStorage();

    const junk = (await createVideoUploadTarget(ws.id, "video/mp4", 10)).path;
    await storage.put(junk, new TextEncoder().encode("this is not a video"), "video/mp4");
    await assert.rejects(() => completeVideoUpload(ws.id, { path: junk, contentType: "video/mp4", description: "", tags: [] }), /could not be read as a video/);
    assert.equal(await storage.get(junk), null, "a rejected upload is removed");

    const long = (await createVideoUploadTarget(ws.id, "video/mp4", 10)).path;
    await storage.put(long, makeClip("long.mp4", { seconds: MAX_CLIP_SEC + 2, size: "320x240" }), "video/mp4");
    await assert.rejects(() => completeVideoUpload(ws.id, { path: long, contentType: "video/mp4", description: "", tags: [] }), /60 seconds or shorter/);
    assert.equal(await storage.get(long), null);

    const theirs = (await createVideoUploadTarget(other.id, "video/mp4", 10)).path;
    await assert.rejects(() => completeVideoUpload(ws.id, { path: theirs, contentType: "video/mp4", description: "", tags: [] }), /does not belong to this workspace/);
    const never = (await createVideoUploadTarget(ws.id, "video/mp4", 10)).path;
    await assert.rejects(() => completeVideoUpload(ws.id, { path: never, contentType: "video/mp4", description: "", tags: [] }), /was not uploaded/);
  });

  it("uses what the browser measured when the server has no ffprobe", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const saved = process.env.FFPROBE_PATH;
    process.env.FFPROBE_PATH = path.join(tmp, "no-such-ffprobe");
    try {
      const ws = await newWorkspace();
      const storage = await getStorage();
      const { path: p } = await createVideoUploadTarget(ws.id, "video/mp4", 10);
      await storage.put(p, makeClip("client.mp4", { seconds: 2 }), "video/mp4");
      await assert.rejects(() => completeVideoUpload(ws.id, { path: p, contentType: "video/mp4", description: "", tags: [] }), /details could not be read/);

      await storage.put(p, makeClip("client.mp4", { seconds: 2 }), "video/mp4");
      const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, 1)]).toString("base64");
      const asset = await completeVideoUpload(ws.id, { path: p, contentType: "video/mp4", description: "", tags: [], client: { durationSec: 2, width: 360, height: 640, posterBase64: jpeg } });
      assert.deepEqual([asset.width, asset.height, asset.durationSec], [360, 640, 2]);
      assert.ok(asset.posterPath);
    } finally {
      if (saved === undefined) delete process.env.FFPROBE_PATH;
      else process.env.FFPROBE_PATH = saved;
    }
  });
});
