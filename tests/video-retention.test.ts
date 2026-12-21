/** Keeping only the newest generated videos: env parsing, which ones go, and the cleanup after a save. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { saveGeneratedAsset } from "../src/lib/assets/service";
import { pruneOldVideos, videoKeepLast, videosToPrune } from "../src/lib/assets/video-retention";
import { getRepository } from "../src/lib/data";
import type { Asset } from "../src/lib/types";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-video-retention-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");

const asset = (id: string, day: number, over: Partial<Asset> = {}): Asset => ({
  id, workspaceId: "w", type: "generated", source: "generated", storagePath: `w/${id}.mp4`, mimeType: "video/mp4",
  width: 1080, height: 1920, bytes: 1, durationSec: 20, posterPath: null, description: "", tags: [], attribution: null,
  usageCount: 0, lastUsedAt: null, createdAt: new Date(Date.UTC(2026, 0, day)).toISOString(), ...over,
});

describe("video retention", () => {
  it("is off unless VIDEO_KEEP_LAST is a positive whole number", () => {
    assert.equal(videoKeepLast({}), null);
    assert.equal(videoKeepLast({ VIDEO_KEEP_LAST: "" }), null);
    assert.equal(videoKeepLast({ VIDEO_KEEP_LAST: "off" }), null);
    assert.equal(videoKeepLast({ VIDEO_KEEP_LAST: "0" }), null);
    assert.equal(videoKeepLast({ VIDEO_KEEP_LAST: " 5 " }), 5);
  });

  it("drops only generated videos older than the newest N, never uploads, images or published ones", () => {
    const list = [
      ...[1, 2, 3, 4, 5, 6, 7].map((d) => asset(`v${d}`, d)),
      asset("upload", 1, { source: "upload" }),
      asset("image", 1, { mimeType: "image/png" }),
    ];
    assert.deepEqual(videosToPrune(list, 5).map((a) => a.id), ["v2", "v1"]);
    assert.deepEqual(videosToPrune(list, 5, new Set(["v1"])).map((a) => a.id), ["v2"]);
    assert.deepEqual(videosToPrune(list, 10), []);
  });

  it("deletes the rows and files of the older videos after a new one is saved", async () => {
    const repo = await getRepository();
    const workspaceId = "ws-retention";
    const file = { bytes: new Uint8Array([1, 2, 3]), mimeType: "video/mp4", width: 1080, height: 1920 };
    const ids: string[] = [];
    for (let i = 0; i < 4; i++) {
      ids.push((await saveGeneratedAsset(workspaceId, `${workspaceId}/video-${i}.mp4`, file, { description: "v", tags: [] })).id);
      await new Promise((r) => setTimeout(r, 5));
    }
    assert.equal(await pruneOldVideos(workspaceId, 2), 2);
    const left = (await repo.listAssets(workspaceId)).map((a) => a.id);
    assert.deepEqual(ids.filter((id) => left.includes(id)), ids.slice(2));
  });
});
