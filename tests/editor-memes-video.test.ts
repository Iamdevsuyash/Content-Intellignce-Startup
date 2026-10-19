/**
 * Memes in the video and the caption of an image post: the plan's rules (schema and placement), the frame-sized
 * drawing, a real ffmpeg render that shows a meme appearing and disappearing on time, and the caption action. Runs on
 * the in-memory dataset, a temporary storage folder and the deterministic mock (no key, no network).
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import type { resolveWorkspaceFromRequest } from "../src/lib/api";
import { uploadImageAsset } from "../src/lib/assets/service";
import { getRepository } from "../src/lib/data";
import { drawMemeOverlay } from "../src/lib/editor/meme-draw";
import { handleMemeRequest } from "../src/lib/editor/meme-route";
import { MemeError, drawMemeFrame } from "../src/lib/editor/meme-service";
import { composeMeme } from "../src/lib/editor/meme-templates";
import { MEME_DEFAULT_SEC, MEME_MAX_SEC, addMeme, fitOverlays, fitOverlaysReport, memesOf, removeMeme, setCard } from "../src/lib/editor/overlays";
import { EditorRenderError, renderEditPlan } from "../src/lib/editor/render";
import { MAX_MEMES, editPlanSchema, type EditPlan } from "../src/lib/editor/types";
import { getStorage } from "../src/lib/storage";
import { DEFAULT_BRAND } from "../src/lib/types";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-editor-memes-video-"));
process.env.SITARE_FORCE_STATIC = "true";
process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_LOCAL_DIR = path.join(tmp, "storage");
process.env.FONT_CACHE_DIR = path.join(tmp, "fonts");
process.env.VIDEO_RENDER_PRESET = "ultrafast";
delete process.env.AI_PROVIDER;
delete process.env.VIDEO_RENDERER;
delete process.env.SHOTSTACK_API_KEY;
after(async () => rm(tmp, { recursive: true, force: true }));
const FF = process.env.FFMPEG_PATH?.trim() || "ffmpeg";

const brand = { ...DEFAULT_BRAND, colors: ["#1f6f43", "#f2b134"] };
const shop = { name: "Sharma Sweets", handle: "sharmasweets", place: "Delhi", language: "en" as const };

const plan = (seconds = 20, over: Record<string, unknown> = {}): EditPlan =>
  editPlanSchema.parse({ version: 1, sources: [{ id: "v1", assetId: "a1", kind: "video", durationSec: 30 }], segments: [{ id: "s1", sourceId: "v1", startSec: 0, endSec: seconds }], ...over });
const pov = { templateId: "pov", fields: { situation: "the last jalebi is gone" } };
const spans = (p: EditPlan) => memesOf(p).map((o) => [o.startSec, o.startSec + o.durationSec]);

describe("meme rules in the plan schema", () => {
  const withOverlays = (overlays: unknown[]) => editPlanSchema.safeParse({ ...plan(), overlays });
  const meme = (id: string, startSec: number, durationSec = 2) => ({ id, kind: "meme", templateId: "pov", startSec, durationSec, fields: { situation: "x" } });

  it("accepts a meme with up to two of the owner's pictures and refuses a third", () => {
    assert.ok(withOverlays([{ ...meme("m", 1), images: ["a", "b"] }]).success);
    assert.equal(withOverlays([{ ...meme("m", 1), images: ["a", "b", "c"] }]).success, false);
  });

  it("holds at most two memes, which cannot overlap each other, the hook or the closing card", () => {
    assert.ok(withOverlays([meme("m1", 1), meme("m2", 5)]).success);
    assert.equal(withOverlays([meme("m1", 1), meme("m2", 5), meme("m3", 9)]).success, false, "a third meme");
    assert.equal(withOverlays([meme("m1", 1, 3), meme("m2", 3)]).success, false, "two memes overlapping");
    const hook = { id: "hook", kind: "hook", templateId: "hook-text", startSec: 0, durationSec: 3, fields: { line: "Hi" } };
    assert.equal(withOverlays([hook, meme("m1", 2)]).success, false, "a meme over the hook");
    assert.ok(withOverlays([hook, meme("m1", 3)]).success, "touching is fine");
    const closing = { id: "followup", kind: "followup", templateId: "followup-follow", startSec: 17, durationSec: 3, fields: {} };
    assert.equal(withOverlays([closing, meme("m1", 16)]).success, false, "a meme over the closing card");
  });
});

describe("addMeme, removeMeme and fitOverlays", () => {
  it("adds a meme where the owner asked, for the default time, with only the template's blanks and pictures", () => {
    const added = addMeme(plan(), { ...pov, fields: { situation: " the last jalebi ", junk: "x" }, images: ["a", "b", "c"], startSec: 4 });
    assert.ok(added.ok);
    assert.deepEqual(
      { id: added.overlay.id, kind: added.overlay.kind, start: added.overlay.startSec, length: added.overlay.durationSec, fields: added.overlay.fields, images: added.overlay.images },
      { id: "meme-1", kind: "meme", start: 4, length: MEME_DEFAULT_SEC, fields: { situation: " the last jalebi " }, images: ["a"] },
    );
    assert.ok(editPlanSchema.safeParse(added.plan).success);
    const two = addMeme(plan(), { templateId: "this-vs-that", fields: { this: "a", that: "b" }, images: ["a", "b", "c"] });
    assert.ok(two.ok);
    assert.deepEqual(two.overlay.images, ["a", "b"], "a split card takes two pictures");
  });

  it("refuses an unknown card, an empty blank and a third meme, and says why", () => {
    const base = plan();
    assert.deepEqual(addMeme(base, { templateId: "drake", fields: {} }), { ok: false, reason: "unknown" });
    assert.deepEqual(addMeme(base, { templateId: "pov", fields: { situation: "  " } }), { ok: false, reason: "blanks" });
    let p = base;
    for (let i = 0; i < MAX_MEMES; i++) {
      const r = addMeme(p, { ...pov, startSec: i * 6 });
      assert.ok(r.ok);
      p = r.plan;
    }
    assert.deepEqual(addMeme(p, pov), { ok: false, reason: "full" });
    assert.deepEqual(memesOf(p).map((o) => o.id), ["meme-1", "meme-2"]);
    assert.equal(memesOf(removeMeme(p, "meme-1")).length, 1);
    assert.equal(addMeme(removeMeme(p, "meme-1"), pov).ok, true, "removing one makes room");
    assert.equal(removeMeme(p, "nope"), p);
  });

  it("clamps the stay to 0.5-6 s and to the video", () => {
    const long = addMeme(plan(), { ...pov, durationSec: 30 });
    assert.ok(long.ok && long.overlay.durationSec === MEME_MAX_SEC);
    const short = addMeme(plan(), { ...pov, durationSec: 0.1 });
    assert.ok(short.ok && short.overlay.durationSec === 0.5);
    const tiny = addMeme(plan(1), { ...pov, durationSec: 5 });
    assert.ok(tiny.ok && tiny.overlay.durationSec === 1 && tiny.overlay.startSec === 0);
  });

  it("moves a meme to the nearest free spot instead of covering the hook or the closing card", () => {
    let p = setCard(plan(10), "hook", { templateId: "hook-text", fields: { line: "Hi" } });
    p = setCard(p, "followup", { templateId: "followup-follow", fields: {} });
    const added = addMeme(p, { ...pov, startSec: 1, durationSec: 2 });
    assert.ok(added.ok);
    assert.equal(added.overlay.startSec, 3, "pushed past the hook (0-3 s)");
    const late = addMeme(p, { ...pov, startSec: 9, durationSec: 2 });
    assert.ok(late.ok);
    assert.equal(late.overlay.startSec + late.overlay.durationSec, 7, "pulled back before the closing card (7-10 s)");
    assert.ok(editPlanSchema.safeParse(late.plan).success);
  });

  it("shrinks a meme into a smaller gap and refuses one when no half second is free", () => {
    let p = setCard(plan(6), "hook", { templateId: "hook-text", fields: { line: "Hi" } });
    p = setCard(p, "followup", { templateId: "followup-follow", fields: {} });
    assert.equal(addMeme(p, { ...pov, durationSec: 4 }).ok, false, "0-3 and 3-6 s are both taken");
    const gap = setCard(plan(7), "hook", { templateId: "hook-text", fields: { line: "Hi" } });
    const fits = addMeme(setCard(gap, "followup", { templateId: "followup-follow", fields: {} }), { ...pov, durationSec: 4 });
    assert.ok(fits.ok && fits.overlay.startSec === 3 && fits.overlay.durationSec === 1, "a 1 s gap between the cards");
    assert.deepEqual(addMeme(p, pov), { ok: false, reason: "no-room" });
  });

  it("keeps memes inside the video after a cut: earlier first, then shorter, and drops one that cannot fit", () => {
    const first = addMeme(plan(20), { ...pov, startSec: 4, durationSec: 3 });
    assert.ok(first.ok);
    const two = addMeme(first.plan, { ...pov, startSec: 15, durationSec: 3 });
    assert.ok(two.ok);
    const cut = { ...two.plan, segments: [{ ...two.plan.segments[0], endSec: 10 }] };
    assert.equal(editPlanSchema.safeParse(cut).success, false, "stale times run past the end");
    const fitted = fitOverlays(cut);
    assert.ok(editPlanSchema.safeParse(fitted).success);
    assert.deepEqual(spans(fitted), [[4, 7], [7, 10]], "the second moved earlier, the first stayed");

    const tiny = { ...two.plan, segments: [{ ...two.plan.segments[0], endSec: 1 }] };
    const report = fitOverlaysReport(tiny);
    assert.equal(memesOf(report.plan).length, 1, "only one half-second-plus gap is left");
    assert.equal(report.dropped.length, 1);
    assert.equal(report.dropped[0].id, "meme-2");
    assert.ok(editPlanSchema.safeParse(report.plan).success);
  });

  it("returns the same plan when nothing moves", () => {
    const p = addMeme(plan(), { ...pov, startSec: 5 });
    assert.ok(p.ok);
    assert.equal(fitOverlays(p.plan), p.plan);
  });
});

describe("drawMemeOverlay", () => {
  it("draws the card as a rounded, transparent 1080x1920 frame that stays clear of the platform's buttons", async () => {
    const img = await drawMemeOverlay(composeMeme("pov", pov.fields, shop)!, brand, []);
    assert.equal(img.mimeType, "image/png");
    assert.deepEqual([img.width, img.height], [1080, 1920]);
    const { data, info } = await sharp(Buffer.from(img.bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
    assert.equal(alpha(2, 2), 0, "corners are clear");
    assert.equal(alpha(540, 100), 0, "clear above the card");
    assert.equal(alpha(540, 1900), 0, "clear below the card, over the platform's buttons");
    assert.equal(alpha(540, 875), 255, "the card is opaque");
    const rows: number[] = [];
    for (let y = 0; y < info.height; y++) if (alpha(540, y) > 0) rows.push(y);
    assert.ok(rows[0] >= 288 && rows.at(-1)! <= 1920 - 460, `card at ${rows[0]}-${rows.at(-1)}`);
    assert.equal(alpha(82, rows[0] + 1), 0, "the card's corner is rounded");
  });

  it("puts the owner's picture on a card when one is given, and draws Hindi", async () => {
    const photo = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
    const img = await drawMemeOverlay(composeMeme("top-bottom", { top: "Wait for it" }, shop)!, brand, [photo]);
    const { data, info } = await sharp(Buffer.from(img.bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 3)];
    const [r, , b] = at(540, 1000);
    assert.ok(b > 150 && r < 100, `blue picture at the middle: ${at(540, 1000)}`);
    const hindi = await drawMemeOverlay(composeMeme("pov", { situation: "आखिरी जलेबी खत्म" }, { ...shop, language: "hi" })!, brand, []);
    assert.ok(hindi.bytes.length > 1000);
  });
});

async function setup(longClip = false) {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "Sharma Sweets", industry: "restaurant", location: "Delhi, India", description: "Sweet shop", handle: "@sharmasweets", followers: 1000, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
  const storage = await getStorage();
  const jpeg = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
  const photo = await uploadImageAsset(ws.id, jpeg, { type: "photo", description: "blue picture", tags: [] });
  let video = null;
  if (await findFfmpeg()) {
    const file = path.join(tmp, `red-${Math.random()}.mp4`);
    execFileSync(FF, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=red:s=360x640:r=30:d=${longClip ? 6 : 3}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", file]);
    const storagePath = `${ws.id}/uploads/00000000-0000-0000-0000-000000000002.mp4`;
    await storage.put(storagePath, new Uint8Array(readFileSync(file)), "video/mp4");
    const poster = new Uint8Array(await sharp({ create: { width: 360, height: 640, channels: 3, background: "#ff0000" } }).jpeg().toBuffer());
    await storage.put(storagePath.replace(".mp4", "-poster.jpg"), poster, "image/jpeg");
    video = await repo.createAsset(ws.id, { type: "video", source: "upload", storagePath, mimeType: "video/mp4", width: 360, height: 640, bytes: 1000, durationSec: longClip ? 6 : 3, posterPath: storagePath.replace(".mp4", "-poster.jpg"), description: "clip", tags: [], attribution: null });
  }
  return { repo, ws, photo, video, storage };
}

describe("drawMemeFrame", () => {
  it("returns nothing for an unknown card or an empty blank, and refuses pictures that are not the workspace's images", async () => {
    const a = await setup();
    const b = await setup();
    assert.equal(await drawMemeFrame(a.ws, { templateId: "drake", fields: {}, images: [] }), null);
    assert.equal(await drawMemeFrame(a.ws, { templateId: "pov", fields: {}, images: [] }), null);
    assert.ok(await drawMemeFrame(a.ws, { ...pov, images: [a.photo.id] }));
    await assert.rejects(drawMemeFrame(a.ws, { ...pov, images: [b.photo.id] }), (e: unknown) => e instanceof MemeError && e.status === 404);
    await assert.rejects(drawMemeFrame(a.ws, { ...pov, images: ["nope"] }), (e: unknown) => e instanceof MemeError && e.status === 404);
    if (a.video) await assert.rejects(drawMemeFrame(a.ws, { ...pov, images: [a.video.id] }), (e: unknown) => e instanceof MemeError && /Only pictures/.test(e.message));
  });
});

describe("a meme in a rendered video", () => {
  it("shows the meme only between its start and end, and uses the owner's picture", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const { ws, photo, video, storage } = await setup(true);
    const base = editPlanSchema.parse({ version: 1, sources: [{ id: "v", assetId: video!.id, kind: "video", durationSec: 6 }], segments: [{ id: "a", sourceId: "v", startSec: 0, endSec: 6 }] });
    const added = addMeme(base, { templateId: "top-bottom", fields: { top: "Wait for it" }, images: [photo.id], startSec: 2, durationSec: 2 });
    assert.ok(added.ok);

    const result = await renderEditPlan(ws.id, added.plan);
    assert.equal(result.skippedOverlays, 0, "the meme is drawn now, not skipped");
    const out = path.join(tmp, "meme-render.mp4");
    writeFileSync(out, (await storage.get(result.asset.storagePath))!);
    const pixel = (atSec: number, x: number, y: number) => [...execFileSync(FF, ["-v", "error", "-ss", String(atSec), "-i", out, "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).subarray(0, 3)];
    const isRed = ([r, g, b]: number[]) => r > 200 && g < 80 && b < 80;
    const isBlue = ([r, , b]: number[]) => b > 150 && r < 100;

    assert.ok(isRed(pixel(1, 540, 1000)), "red footage before the meme");
    assert.ok(isBlue(pixel(3, 540, 1000)), `the picture covers the footage at 3 s: ${pixel(3, 540, 1000)}`);
    assert.ok(isRed(pixel(5, 540, 1000)), "red footage again after it");
    assert.ok(isRed(pixel(3, 20, 1000)), "the footage still shows beside the card");
  });

  it("stops the render with a message when a meme's picture belongs to another workspace", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const a = await setup();
    const b = await setup();
    const base = editPlanSchema.parse({ version: 1, sources: [{ id: "v", assetId: a.video!.id, kind: "video", durationSec: 3 }], segments: [{ id: "a", sourceId: "v", startSec: 0, endSec: 3 }] });
    const added = addMeme(base, { templateId: "top-bottom", fields: { top: "Hi" }, images: [b.photo.id], startSec: 0.5, durationSec: 1 });
    assert.ok(added.ok);
    await assert.rejects(renderEditPlan(a.ws.id, added.plan), (e: unknown) => e instanceof EditorRenderError && e.status === 404 && /pictures could not be found/.test(e.message));
  });
});

describe("POST /api/editor/meme caption and post", () => {
  type Resolve = typeof resolveWorkspaceFromRequest;
  const call = (body: unknown, resolve: Resolve) => handleMemeRequest(new Request("http://localhost/api/editor/meme", { method: "POST", body: JSON.stringify(body) }), { enabled: true, resolve });
  const reader = (workspaceId: string): Resolve => async (_req, options) => {
    if (options?.requireWrite) throw new MemeError("Forbidden: Viewer role cannot modify workspace resources", 403);
    return { workspaceId, userId: null, role: "VIEWER", isDemo: true };
  };
  const member = (workspaceId: string): Resolve => async () => ({ workspaceId, userId: "u", role: "MEMBER", isDemo: false });
  const body = { templateId: "pov", fields: { situation: "the last jalebi is gone" } };

  it("writes the caption with the generator's script stage (the mock offline) and adds hashtags", async () => {
    const { ws } = await setup();
    const res = await call({ action: "caption", ...body }, member(ws.id));
    assert.equal(res.status, 200);
    const { data } = (await res.json()) as { data: { caption: string; warnings: string[] } };
    assert.ok(data.caption.length > 40, data.caption);
    assert.match(data.caption, /\n\n#\w+/, "hashtags follow the caption");
    assert.ok(data.caption.includes("Sharma Sweets"), "written for this business");
    assert.ok(Array.isArray(data.warnings));
  });

  it("needs write access (it spends AI quota) and complete blanks", async () => {
    const { ws } = await setup();
    assert.equal((await call({ action: "caption", ...body }, reader(ws.id))).status, 403);
    assert.equal((await call({ action: "caption", templateId: "pov", fields: {} }, member(ws.id))).status, 422);
  });

  it("saves the post with the caption the owner kept, in the asset's description, and works without one", async () => {
    const { ws, repo } = await setup();
    const kept = await call({ action: "post", ...body, caption: "  Gone by noon.\n\n#jalebi  " }, member(ws.id));
    assert.equal(kept.status, 201);
    const { data } = (await kept.json()) as { data: { asset: { id: string; description: string }; caption: string | null } };
    assert.equal(data.caption, "Gone by noon.\n\n#jalebi");
    assert.ok((await repo.getAsset(ws.id, data.asset.id))!.description.endsWith("Gone by noon.\n\n#jalebi"));

    const bare = await call({ action: "post", ...body }, member(ws.id));
    assert.equal(bare.status, 201);
    assert.equal(((await bare.json()) as { data: { caption: string | null } }).data.caption, null);
    assert.equal((await call({ action: "post", ...body, caption: "x".repeat(2201) }, member(ws.id))).status, 400);
  });
});
