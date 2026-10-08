import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { readImageInfo } from "../src/lib/assets/image-info";
import { isNetworkError } from "../src/lib/errors";
import { assetMetadataSchema, assetUpdateSchema, MAX_UPLOAD_BYTES, UploadError, validateImageUpload } from "../src/lib/assets/upload";
import { LocalStorage } from "../src/lib/storage/local";
import { SupabaseStorage } from "../src/lib/storage/supabase";
import { assertSafePath, type StorageBackend } from "../src/lib/storage/types";
import { parseWorkspaceProfileForm, profileToWorkspaceUpdate } from "../src/lib/workspace/profile";

/* Minimal headers: enough bytes for the parser, not decodable images. */

function png(width: number, height: number) {
  const b = new Uint8Array(33);
  const v = new DataView(b.buffer);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  v.setUint32(8, 13);
  b.set([...Buffer.from("IHDR")], 12);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return b;
}

function jpeg(width: number, height: number) {
  // SOI, APP0 (16-byte JFIF segment), SOF2 (progressive) with height then width.
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [0xff, 0xc2, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
}

function webpVp8x(width: number, height: number) {
  const b = new Uint8Array(30);
  b.set([...Buffer.from("RIFF")], 0);
  b.set([...Buffer.from("WEBPVP8X")], 8);
  const w = width - 1;
  const h = height - 1;
  b.set([w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff, h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff], 24);
  return b;
}

function webpVp8l(width: number, height: number) {
  const b = new Uint8Array(30);
  b.set([...Buffer.from("RIFF")], 0);
  b.set([...Buffer.from("WEBPVP8L")], 8);
  const bits = (width - 1) | ((height - 1) << 14);
  b.set([0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >> 24) & 0xff], 20);
  return b;
}

describe("readImageInfo", () => {
  it("reads PNG, JPEG and WebP dimensions from the header", () => {
    assert.deepEqual(readImageInfo(png(1080, 1350)), { mimeType: "image/png", width: 1080, height: 1350 });
    assert.deepEqual(readImageInfo(jpeg(4032, 3024)), { mimeType: "image/jpeg", width: 4032, height: 3024 });
    assert.deepEqual(readImageInfo(webpVp8x(2000, 1500)), { mimeType: "image/webp", width: 2000, height: 1500 });
    assert.deepEqual(readImageInfo(webpVp8l(301, 77)), { mimeType: "image/webp", width: 301, height: 77 });
  });

  it("ignores the file name and rejects other formats", () => {
    assert.equal(readImageInfo(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>")), null);
    assert.equal(readImageInfo(new TextEncoder().encode("GIF89a.........................")), null);
    assert.equal(readImageInfo(png(1080, 1350).subarray(0, 12)), null);
  });
});

describe("validateImageUpload", () => {
  it("accepts a normal photo", () => {
    assert.equal(validateImageUpload(jpeg(1600, 1200)).mimeType, "image/jpeg");
  });

  it("rejects empty, oversized, unsupported, tiny and huge images", () => {
    assert.throws(() => validateImageUpload(new Uint8Array()), UploadError);
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(png(100, 100));
    assert.throws(() => validateImageUpload(big), /8 MB/);
    assert.throws(() => validateImageUpload(new TextEncoder().encode("not an image at all, sorry")), /PNG, JPEG and WebP/);
    assert.throws(() => validateImageUpload(png(16, 400)), /at least/);
    assert.throws(() => validateImageUpload(png(8001, 100)), /at most/);
    assert.throws(() => validateImageUpload(png(7000, 7000)), /at most/);
  });
});

describe("asset metadata", () => {
  it("normalises tags and rejects the reserved generated type", () => {
    const parsed = assetMetadataSchema.parse({ type: "product", tags: "Cakes, cakes\nDiwali , " });
    assert.deepEqual(parsed, { type: "product", description: "", tags: ["cakes", "diwali"] });
    assert.equal(assetMetadataSchema.safeParse({ type: "generated" }).success, false);
  });

  it("leaves omitted fields out of updates", () => {
    assert.deepEqual(assetUpdateSchema.parse({ description: "Shop front" }), { description: "Shop front" });
    assert.equal(assetUpdateSchema.safeParse({}).success, false);
  });
});

describe("LocalStorage", () => {
  let root = "";
  after(() => rm(root, { recursive: true, force: true }));

  it("stores, reads and deletes files", async () => {
    root = await mkdtemp(path.join(tmpdir(), "sitare-storage-"));
    const storage: StorageBackend = new LocalStorage(root);
    const data = png(64, 64);
    await storage.put("ws_1/abc.png", data, "image/png");
    assert.deepEqual(await storage.get("ws_1/abc.png"), data);
    await storage.delete("ws_1/abc.png");
    assert.equal(await storage.get("ws_1/abc.png"), null);
    await storage.delete("ws_1/abc.png"); // missing is not an error
    assert.equal(await storage.signedUrl("ws_1/abc.png", 60), null);
  });

  it("rejects paths that could escape the storage root", async () => {
    const storage = new LocalStorage(root || tmpdir());
    for (const bad of ["../etc/passwd", "/abs.png", "ws/../../x.png", "ws\\x.png", "ws//x.png", ""]) {
      assert.throws(() => assertSafePath(bad), /Invalid storage path/, bad);
      await assert.rejects(storage.get(bad), /Invalid storage path/);
    }
  });
});

describe("Network failures", () => {
  it("tells a dropped connection from a rejected request", () => {
    assert.equal(isNetworkError(new TypeError("fetch failed", { cause: Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }) })), true);
    assert.equal(isNetworkError(Object.assign(new Error("Invalid `prisma.contentGeneration.updateMany()` invocation: Server has closed the connection."), { code: "P1017" })), true);
    assert.equal(isNetworkError(new Error("Invalid `prisma.user.upsert()` invocation: getaddrinfo EAI_AGAIN db.example.com")), true);
    assert.equal(isNetworkError(Object.assign(new Error("Unique constraint failed on the fields: (`id`)"), { code: "P2002" })), false);
    assert.equal(isNetworkError(new Error("Storage upload failed: The resource already exists")), false);
  });

  it("SupabaseStorage retries an upload that failed on the network, overwriting on the retry", async () => {
    // storage-js returns (not throws) a StorageUnknownError around the fetch error.
    const dropped = Object.assign(new Error("fetch failed"), { originalError: new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }) });
    const uploads: boolean[] = [];
    const bucket = {
      upload: async (_key: string, _data: Uint8Array, opts: { upsert: boolean }) => {
        uploads.push(opts.upsert);
        return uploads.length === 1 ? { data: null, error: dropped } : { data: { path: _key }, error: null };
      },
      remove: async () => ({ data: null, error: Object.assign(new Error("Bucket not found"), { status: 404 }) }),
    };
    const client = { storage: { getBucket: async () => ({ data: {}, error: null }), from: () => bucket } };
    const storage = new SupabaseStorage(client as never, "assets");

    await storage.put("ws_1/video.mp4", new Uint8Array([1, 2, 3]), "video/mp4");
    assert.deepEqual(uploads, [false, true], "the retry overwrites in case the first upload landed");
    await assert.rejects(storage.delete("ws_1/video.mp4"), /^Error: Storage delete failed: Bucket not found$/, "a rejected request is not retried");
  });
});

describe("Logo selection in the brand form", () => {
  const form = (logo?: string) => {
    const fd = new FormData();
    const fields = { name: "Asha Bakery", industry: "restaurant", location: "Pune", description: "Bakery", tone: "friendly", headingFont: "Poppins", bodyFont: "Inter" };
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    if (logo !== undefined) fd.set("logoAssetId", logo);
    const parsed = parseWorkspaceProfileForm(fd);
    assert.ok(parsed.success);
    return profileToWorkspaceUpdate(parsed.data).brand!;
  };

  it("sets, clears or leaves the logo unchanged", () => {
    assert.equal(form("asset_1").logoAssetId, "asset_1");
    assert.equal(form("").logoAssetId, null);
    assert.equal("logoAssetId" in form(), false);
  });
});
