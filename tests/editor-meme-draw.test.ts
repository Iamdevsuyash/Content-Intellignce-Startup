/**
 * Drawing meme cards, the service that joins profile, words and drawing, and the route's rules. Runs on the
 * in-memory dataset and a temporary storage folder: no .env, no network, nothing real is written.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import type { resolveWorkspaceFromRequest } from "../src/lib/api";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { drawMeme } from "../src/lib/editor/meme-draw";
import { handleMemeRequest } from "../src/lib/editor/meme-route";
import { MemeError, drawMemePost, saveMemePost } from "../src/lib/editor/meme-service";
import { MEME_SIZES, composeMeme, memeBodySchema, type MemeSize } from "../src/lib/editor/meme-templates";
import { scenePalette } from "../src/lib/pipeline/compose/colors";
import { getStorage } from "../src/lib/storage";
import { DEFAULT_BRAND } from "../src/lib/types";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-editor-memes-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
after(async () => rm(tmp, { recursive: true, force: true }));

const brand = { ...DEFAULT_BRAND, colors: ["#1f6f43", "#f2b134"] };
const shop = { name: "Sharma Sweets", handle: "sharmasweets", place: "Delhi", language: "en" as const };
const palette = scenePalette(brand.colors, "dark");
const hexToRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

async function raw(bytes: Uint8Array) {
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
  /** Pixels in a band of rows that are clearly lighter than the dark brand background. */
  const light = (y0: number, y1: number) => {
    let n = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * 3] > 200 && data[(y * info.width + x) * 3 + 1] > 200 && data[(y * info.width + x) * 3 + 2] > 200) n++;
    return n;
  };
  return { px, light, width: info.width, height: info.height };
}
const solid = async (hex: string, width = 900, height = 700) => new Uint8Array(await sharp({ create: { width, height, channels: 3, background: hex } }).jpeg({ quality: 95 }).toBuffer());
const near = (a: number[], b: number[], tol = 24) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

describe("drawMeme", () => {
  it("draws every card at each image-post size", async () => {
    const card = composeMeme("pov", { situation: "the last jalebi is gone" }, shop)!;
    for (const size of Object.keys(MEME_SIZES) as MemeSize[]) {
      const img = await drawMeme(card, brand, { size, images: [], background: "gradient" });
      const meta = await sharp(img.bytes).metadata();
      assert.deepEqual([img.width, img.height, meta.width, meta.height, meta.format], [MEME_SIZES[size].width, MEME_SIZES[size].height, MEME_SIZES[size].width, MEME_SIZES[size].height, "png"], size);
    }
    for (const id of ["me-vs-me", "this-vs-that", "expectation-reality", "top-bottom", "caption-bar"]) {
      const fields = { a: "one", b: "two", this: "A", that: "B", expectation: "C", reality: "D", top: "up", bottom: "down", caption: "words" };
      const img = await drawMeme(composeMeme(id, fields, shop)!, brand, { size: "story", images: [], background: "solid" });
      assert.deepEqual([img.width, img.height], [1080, 1920], id);
    }
  });

  it("paints the brand colours and the words, with the business name in the footer", async () => {
    const img = await drawMeme(composeMeme("pov", { situation: "the last jalebi is gone" }, shop)!, brand, { size: "portrait", images: [], background: "solid" });
    const { px, light, height } = await raw(img.bytes);
    assert.ok(near(px(10, 10), hexToRgb(palette.background), 4), "solid background is the brand's dark colour");
    assert.ok(light(300, 1000) > 1500, "the words are drawn in a readable colour");
    assert.ok(near(px(10, height - 50), hexToRgb(palette.background), 4), "the footer keeps the brand colour");
  });

  it("shades a gradient between the brand colours", async () => {
    const img = await drawMeme(composeMeme("pov", { situation: "x" }, shop)!, brand, { size: "square", images: [], background: "gradient" });
    const { px } = await raw(img.bytes);
    assert.notDeepEqual(px(5, 5), px(1070, 980), "the two corners differ");
  });

  it("draws Hindi (not blank) with the words typeset", async () => {
    const hi = { ...shop, language: "hi" as const };
    const img = await drawMeme(composeMeme("pov", { situation: "आख़िरी जलेबी भी बिक गई" }, hi)!, brand, { size: "portrait", images: [], background: "solid" });
    const { light } = await raw(img.bytes);
    assert.ok(light(300, 1000) > 1500, `Hindi text pixels: ${light(300, 1000)}`);
    const empty = await drawMeme({ layout: "stack", lines: [], tag: null }, brand, { size: "portrait", images: [], background: "solid" });
    assert.equal((await raw(empty.bytes)).light(0, 1350), 0, "a card without words has no light pixels");
  });

  it("uses the owner's picture as the background and as each panel", async () => {
    const red = await solid("#ff0000");
    const blue = await solid("#0000ff");
    const topBottom = await drawMeme(composeMeme("top-bottom", { top: "Wait", bottom: "" }, shop)!, brand, { size: "square", images: [red], background: "gradient" });
    assert.equal(topBottom.mimeType, "image/jpeg", "a card over a photo is a JPEG");
    const a = await raw(topBottom.bytes);
    assert.ok(near(a.px(540, 540), [255, 0, 0], 40), `centre is red: ${a.px(540, 540)}`);

    const split = await drawMeme(composeMeme("this-vs-that", { this: "A", that: "B" }, shop)!, brand, { size: "portrait", images: [red, blue], background: "gradient" });
    const b = await raw(split.bytes);
    assert.ok(b.px(980, 200)[0] > 150 && b.px(980, 200)[2] < 60, "panel 1 shows the first picture");
    assert.ok(b.px(980, 900)[2] > 100 && b.px(980, 900)[0] < 60, "panel 2 shows the second picture");

    const bar = await drawMeme(composeMeme("caption-bar", { caption: "The team" }, shop)!, brand, { size: "portrait", images: [blue], background: "gradient" });
    const c = await raw(bar.bytes);
    assert.ok(near(c.px(20, 5), [255, 255, 255], 6), "the caption bar is light");
    assert.ok(c.px(540, 800)[2] > 150, "the picture sits under the bar");
  });
});

async function setup() {
  const repo = await getRepository();
  const make = (name: string) => repo.createWorkspace(`usr_${Math.random()}`, { name, industry: "restaurant", location: "Delhi", description: "Sweet shop", handle: "@sharma", followers: 10, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
  const [ws, other] = [await make("Sharma Sweets"), await make("Someone Else")];
  const photo = await uploadImageAsset(ws.id, await solid("#00aa00", 800, 600), { type: "photo", description: "shop", tags: [] });
  const foreign = await uploadImageAsset(other.id, await solid("#00aa00", 800, 600), { type: "photo", description: "theirs", tags: [] });
  const logoLike = await repo.createAsset(ws.id, { type: "video", source: "upload", storagePath: `${ws.id}/uploads/x.mp4`, mimeType: "video/mp4", width: 10, height: 10, bytes: 10, durationSec: 1, posterPath: null, description: "", tags: [], attribution: null });
  return { repo, ws, other, photo, foreign, video: logoLike };
}
const request = (over: Record<string, unknown> = {}) => memeBodySchema.parse({ action: "preview", templateId: "top-bottom", fields: { top: "Wait for it" }, ...over });

describe("meme service", () => {
  it("draws with a Brand Assets picture and refuses a foreign, missing or non-image file", async () => {
    const { ws, photo, foreign, video } = await setup();
    const drawn = await drawMemePost(ws, request({ images: [photo.id], size: "square" }));
    assert.ok(drawn);
    assert.equal(drawn.sources[0].id, photo.id);
    const { px } = await raw(drawn.image.bytes);
    assert.ok(px(540, 540)[1] > 120 && px(540, 540)[0] < 60, "the green photo is in the picture");

    await assert.rejects(drawMemePost(ws, request({ images: [foreign.id] })), (e: unknown) => e instanceof MemeError && e.status === 404);
    await assert.rejects(drawMemePost(ws, request({ images: ["nope"] })), (e: unknown) => e instanceof MemeError && e.status === 404);
    await assert.rejects(drawMemePost(ws, request({ images: [video.id] })), (e: unknown) => e instanceof MemeError && e.status === 422);
    assert.equal(await drawMemePost(ws, request({ templateId: "this-vs-that", fields: { this: "only one" } })), null, "empty required blank draws nothing");
  });

  it("saves the post as a generated image asset, marking uploaded sources", async () => {
    const { repo, ws, photo } = await setup();
    const saved = await saveMemePost(ws, request({ action: "post", images: [photo.id] }));
    assert.ok(saved);
    assert.equal(saved.caption, null, "no caption in this step");
    assert.deepEqual(saved.sources, [{ assetId: photo.id, source: "uploaded" }]);
    assert.equal(saved.asset.type, "generated");
    assert.equal(saved.asset.source, "generated");
    assert.deepEqual([saved.asset.width, saved.asset.height], [1080, 1350]);
    assert.ok(saved.asset.tags.includes("source:uploaded") && saved.asset.tags.includes("meme"));
    assert.ok((await repo.getAsset(ws.id, saved.asset.id)) !== null);
    const bytes = await (await getStorage()).get(saved.asset.storagePath);
    assert.ok(bytes && (await sharp(bytes).metadata()).width === 1080);

    const plain = await saveMemePost(ws, request({ action: "post", templateId: "pov", fields: { situation: "x" } }));
    assert.equal(plain?.asset.mimeType, "image/png");
    assert.ok(!plain?.asset.tags.includes("source:uploaded"));
  });
});

describe("POST /api/editor/meme rules", () => {
  type Resolve = typeof resolveWorkspaceFromRequest;
  const call = (body: unknown, deps: { enabled?: boolean; resolve: Resolve }) =>
    handleMemeRequest(new Request("http://localhost/api/editor/meme", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), { enabled: deps.enabled ?? true, resolve: deps.resolve });
  /** A member who may only read, like demo mode and viewers. */
  const reader = (workspaceId: string): Resolve => async (_req, options) => {
    if (options?.requireWrite) throw new MemeError("Forbidden: Viewer role cannot modify workspace resources", 403);
    return { workspaceId, userId: null, role: "VIEWER", isDemo: true };
  };
  const member = (workspaceId: string): Resolve => async () => ({ workspaceId, userId: "u", role: "MEMBER", isDemo: false });
  const body = { action: "preview", templateId: "pov", fields: { situation: "a busy day" } };

  it("is a 404 when the video editor flag is off, before anything else", async () => {
    const res = await call(body, { enabled: false, resolve: async () => assert.fail("must not resolve") });
    assert.equal(res.status, 404);
  });

  it("refuses bad input with 400", async () => {
    const { ws } = await setup();
    for (const bad of ["not json", { ...body, templateId: "drake" }, { ...body, action: "delete" }, { ...body, size: "huge" }, { ...body, images: ["a", "b", "c"] }]) {
      assert.equal((await call(bad, { resolve: member(ws.id) })).status, 400, JSON.stringify(bad));
    }
  });

  it("previews as a read-only member and returns an image", async () => {
    const { ws } = await setup();
    const res = await call(body, { resolve: reader(ws.id) });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/png");
    assert.deepEqual([(await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width], [1080]);
    const blank = await call({ ...body, fields: {} }, { resolve: reader(ws.id) });
    assert.equal(blank.status, 422);
  });

  it("draws the meme as it sits in the video (a full frame of its own) for a read-only member, for the live preview", async () => {
    const { ws } = await setup();
    const res = await call({ ...body, action: "frame" }, { resolve: reader(ws.id) });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.deepEqual([meta.width, meta.height, meta.hasAlpha], [1080, 1920, false]);
    assert.equal((await call({ ...body, action: "frame", fields: {} }, { resolve: reader(ws.id) })).status, 422);
  });

  it("draws a small copy for the card-style picker", async () => {
    const { ws } = await setup();
    const res = await call({ ...body, thumb: true }, { resolve: reader(ws.id) });
    assert.equal(res.status, 200);
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.deepEqual([meta.width, meta.height], [270, 338]);
  });

  it("makes a post for an editor and refuses viewers and demo mode", async () => {
    const { ws, repo } = await setup();
    const before = (await repo.listAssets(ws.id)).length;
    const denied = await call({ ...body, action: "post" }, { resolve: reader(ws.id) });
    assert.equal(denied.status, 403);
    assert.equal((await repo.listAssets(ws.id)).length, before, "nothing was saved");

    const made = await call({ ...body, action: "post", size: "story" }, { resolve: member(ws.id) });
    assert.equal(made.status, 201);
    const json = (await made.json()) as { data: { asset: { id: string; width: number; height: number }; caption: string | null } };
    assert.deepEqual([json.data.asset.width, json.data.asset.height, json.data.caption], [1080, 1920, null]);
    assert.equal((await repo.listAssets(ws.id)).length, before + 1);
  });
});
