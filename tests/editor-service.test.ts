/**
 * Editor render service: a real edit of an uploaded clip and photo is rendered, saved as a generated
 * asset, and refused cleanly when the plan does not match the workspace's files. Needs ffmpeg (skipped
 * without it) and no API keys.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { EditorRenderError, renderEditPlan } from "../src/lib/editor/render";
import { editPlanSchema } from "../src/lib/editor/types";
import { getStorage } from "../src/lib/storage";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-editor-service-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.VIDEO_RENDER_PRESET = "ultrafast";
delete process.env.VIDEO_RENDERER;
delete process.env.SHOTSTACK_API_KEY;
after(async () => rm(tmp, { recursive: true, force: true }));
const FF = process.env.FFMPEG_PATH?.trim() || "ffmpeg";

async function setup() {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "SmileCare Dental", industry: "dental", location: "Varanasi, Uttar Pradesh", description: "Family dental clinic", handle: "@smilecare", followers: 1000, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);

  const file = path.join(tmp, "clip.mp4");
  execFileSync(FF, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=360x640:r=30:d=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", file]);
  const storage = await getStorage();
  const storagePath = `${ws.id}/uploads/00000000-0000-0000-0000-000000000001.mp4`;
  await storage.put(storagePath, new Uint8Array(readFileSync(file)), "video/mp4");
  const poster = new Uint8Array(await sharp({ create: { width: 360, height: 640, channels: 3, background: "#ff0000" } }).jpeg().toBuffer());
  await storage.put(storagePath.replace(".mp4", "-poster.jpg"), poster, "image/jpeg");
  const video = await repo.createAsset(ws.id, { type: "video", source: "upload", storagePath, mimeType: "video/mp4", width: 360, height: 640, bytes: 1000, durationSec: 3, posterPath: storagePath.replace(".mp4", "-poster.jpg"), description: "clip", tags: [], attribution: null });
  const jpeg = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
  const photo = await uploadImageAsset(ws.id, jpeg, { type: "photo", description: "photo", tags: [] });
  return { repo, ws, video, photo, storage };
}

const planFor = (videoId: string, photoId: string, over: Record<string, unknown> = {}) =>
  editPlanSchema.parse({
    version: 1,
    sources: [
      { id: "v", assetId: videoId, kind: "video", durationSec: 3 },
      { id: "p", assetId: photoId, kind: "photo" },
    ],
    context: { description: "Our new clinic video", tags: ["Dental"] },
    segments: [
      { id: "a", sourceId: "v", startSec: 0, endSec: 2 },
      { id: "b", sourceId: "p", startSec: 0, endSec: 2, transitionIn: { kind: "fade", durationSec: 0.4 } },
    ],
    look: { brightness: 0.2 },
    overlays: [{ id: "o", kind: "hook", templateId: "hook-number", startSec: 0, durationSec: 2 }],
    ...over,
  });

describe("renderEditPlan", () => {
  it("renders the edit, saves it as a generated video asset and reports what it skipped", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const { repo, ws, video, photo, storage } = await setup();
    const result = await renderEditPlan(ws.id, planFor(video.id, photo.id));

    assert.equal(result.durationSec, 3.6);
    assert.equal(result.skippedOverlays, 1);
    assert.equal(result.asset.mimeType, "video/mp4");
    assert.equal(result.asset.type, "generated");
    assert.deepEqual([result.asset.width, result.asset.height], [1080, 1920]);
    assert.deepEqual(result.asset.tags.slice(0, 2), ["edited", "dental"]);
    assert.ok((await repo.getAsset(ws.id, result.asset.id)) !== null);
    const bytes = await storage.get(result.asset.storagePath);
    assert.ok(bytes && bytes.length > 1000, "an MP4 is in storage");
    assert.equal(Buffer.from(bytes.subarray(4, 8)).toString(), "ftyp");
  });

  it("refuses files that are missing, belong to another workspace, are the wrong kind or too short", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const a = await setup();
    const b = await setup();
    const rejects = (p: ReturnType<typeof planFor>, ws: string, status: number, message: RegExp) =>
      assert.rejects(renderEditPlan(ws, p), (e: unknown) => e instanceof EditorRenderError && e.status === status && message.test(e.message));

    await rejects(planFor("nope", a.photo.id), a.ws.id, 404, /could not be found/);
    await rejects(planFor(b.video.id, b.photo.id), a.ws.id, 404, /could not be found/);
    await rejects(planFor(a.photo.id, a.photo.id), a.ws.id, 422, /not a video/);
    await rejects(planFor(a.video.id, a.video.id), a.ws.id, 422, /could not be read/);
    const longer = planFor(a.video.id, a.photo.id, { sources: [{ id: "v", assetId: a.video.id, kind: "video", durationSec: 6 }, { id: "p", assetId: a.photo.id, kind: "photo" }] });
    await rejects(longer, a.ws.id, 422, /shorter than the plan/);
  });
});
