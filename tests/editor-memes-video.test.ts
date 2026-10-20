/**
 * Memes in the video as parts of their own, between the clips: the plan's rules, putting one in (into a gap between
 * two parts, or where the player is, which cuts the clip in two), how it joins its neighbours, the cards stepping
 * aside while it shows, the full-frame drawing, a real ffmpeg render where the meme comes between two clips and covers
 * neither, and the caption action. Runs on the in-memory dataset, a temporary storage folder and the deterministic
 * mock (no key, no network).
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
import { setAllJoins, splitPart } from "../src/lib/editor/cut";
import { defaultPlan } from "../src/lib/editor/default-plan";
import { drawMemeScene } from "../src/lib/editor/meme-draw";
import { SNAP_SEC, houseJoin, insertMeme, memeGaps, memePartsOf, spotAt, type MemeSpec } from "../src/lib/editor/meme-parts";
import { handleMemeRequest } from "../src/lib/editor/meme-route";
import { MemeError, drawMemeFrame } from "../src/lib/editor/meme-service";
import { composeMeme } from "../src/lib/editor/meme-templates";
import { fitOverlays, setCard } from "../src/lib/editor/overlays";
import { planToTimeline } from "../src/lib/editor/plan";
import { overlaysAt, partSpans } from "../src/lib/editor/preview";
import { EditorRenderError, renderEditPlan } from "../src/lib/editor/render";
import { EDITOR_MAX_SEC, MAX_MEMES, MEME_PART_SEC, editPlanSchema, planDuration, type EditPlan } from "../src/lib/editor/types";
import { getStorage } from "../src/lib/storage";
import { DEFAULT_BRAND } from "../src/lib/types";
import { findFfmpeg, timelineDuration, type TimelineImage } from "../src/lib/video";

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
const pov: MemeSpec = { templateId: "pov", fields: { situation: "the last jalebi is gone" } };

const video = (assetId: string, durationSec: number) => ({ assetId, kind: "video" as const, durationSec });
/** Two 6 s clips joined with the default fade, as a new edit starts. */
const two = () => defaultPlan([video("a", 6), video("b", 6)]);
const valid = (p: EditPlan) => assert.ok(editPlanSchema.safeParse(p).success, JSON.stringify(editPlanSchema.safeParse(p).error?.issues));
const kinds = (p: EditPlan) => p.segments.map((s) => p.sources.find((src) => src.id === s.sourceId)!.kind);
const joins = (p: EditPlan) => p.segments.map((s) => s.transitionIn?.kind ?? "cut");
const ranges = (p: EditPlan) => p.segments.map((s) => [s.sourceId, s.startSec, s.endSec]);
const added = (r: ReturnType<typeof insertMeme>) => {
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};

describe("meme parts in the plan schema", () => {
  const withMeme = (meme: Record<string, unknown>, part: Record<string, unknown> = {}) =>
    editPlanSchema.safeParse({
      version: 1,
      sources: [{ id: "v1", assetId: "a1", kind: "video", durationSec: 30 }, { id: "m1", kind: "meme", templateId: "pov", fields: { situation: "x" }, ...meme }],
      segments: [{ id: "s1", sourceId: "v1", startSec: 0, endSec: 5 }, { id: "s2", sourceId: "m1", startSec: 0, endSec: 2.5, ...part }, { id: "s3", sourceId: "v1", startSec: 5, endSec: 10 }],
    });

  it("accepts a meme between two clips with up to two of the owner's pictures, and refuses a third", () => {
    assert.ok(withMeme({ images: ["a", "b"] }).success);
    assert.equal(withMeme({ images: ["a", "b", "c"] }).success, false);
  });

  it("refuses a meme part that does not start at 0, or stays under 1 s or over 6 s", () => {
    assert.equal(withMeme({}, { startSec: 1, endSec: 3 }).success, false);
    assert.equal(withMeme({}, { endSec: 0.6 }).success, false);
    assert.equal(withMeme({}, { endSec: 6.5 }).success, false);
    assert.ok(withMeme({}, { endSec: MEME_PART_SEC.max }).success);
  });

  it("holds at most two memes, each shown once", () => {
    const meme = (id: string) => ({ id, kind: "meme", templateId: "pov", fields: { situation: "x" } });
    const part = (id: string, sourceId: string) => ({ id, sourceId, startSec: 0, endSec: 2 });
    const parse = (sources: unknown[], segments: unknown[]) => editPlanSchema.safeParse({ version: 1, sources: [{ id: "v", assetId: "a", kind: "video", durationSec: 30 }, ...sources], segments: [{ id: "c", sourceId: "v", startSec: 0, endSec: 4 }, ...segments] });
    assert.ok(parse([meme("m1"), meme("m2")], [part("a", "m1"), part("b", "m2")]).success);
    assert.equal(parse([meme("m1"), meme("m2"), meme("m3")], [part("a", "m1"), part("b", "m2"), part("c3", "m3")]).success, false, "a third meme");
    assert.equal(parse([meme("m1")], [part("a", "m1"), part("b", "m1")]).success, false, "one meme twice");
  });
});

describe("insertMeme into a gap", () => {
  it("puts the meme between the two parts, joined on both sides in the video's fade, and keeps every second of both clips", () => {
    const before = two();
    const r = added(insertMeme(before, pov, { kind: "gap", index: 1 }));
    assert.deepEqual(kinds(r.plan), ["video", "meme", "video"]);
    assert.deepEqual(joins(r.plan), ["cut", "fade", "fade"]);
    assert.deepEqual(ranges(r.plan).filter((_, i) => i !== 1), ranges(before), "nothing filmed is cut away or covered");
    assert.equal(r.plan.segments[1].endSec, MEME_PART_SEC.default);
    assert.equal(planDuration(r.plan), planDuration(before) + MEME_PART_SEC.default - 0.4, "longer by the meme, less the one extra fade");
    valid(r.plan);
  });

  it("keeps only the card's own blanks and as many pictures as it shows", () => {
    const r = added(insertMeme(two(), { templateId: "pov", fields: { situation: " the last jalebi ", junk: "x" }, images: ["a", "b", "c"] }, { kind: "gap", index: 1 }));
    const meme = memePartsOf(r.plan)[0].source;
    assert.deepEqual([meme.templateId, meme.fields, meme.images], ["pov", { situation: " the last jalebi " }, ["a"]]);
    const split = added(insertMeme(two(), { templateId: "this-vs-that", fields: { this: "a", that: "b" }, images: ["a", "b", "c"] }, { kind: "gap", index: 1 }));
    assert.deepEqual(memePartsOf(split.plan)[0].source.images, ["a", "b"], "a split card takes two pictures");
  });

  it("goes in at the very start or the very end too, joined only where it has a neighbour", () => {
    const first = added(insertMeme(two(), pov, { kind: "gap", index: 0 }));
    assert.deepEqual([kinds(first.plan), joins(first.plan)], [["meme", "video", "video"], ["cut", "fade", "fade"]]);
    const last = added(insertMeme(two(), pov, { kind: "gap", index: 2 }));
    assert.deepEqual([kinds(last.plan), joins(last.plan)], [["video", "video", "meme"], ["cut", "fade", "fade"]]);
    valid(first.plan);
    valid(last.plan);
    assert.deepEqual(kinds(added(insertMeme(two(), pov, { kind: "gap", index: 99 })).plan), ["video", "video", "meme"], "a gap past the end is the end");
  });

  it("joins in the video's own style: the owner's slide, or hard cuts when that is what they chose", () => {
    const slid = added(insertMeme(setAllJoins(two(), "slide"), pov, { kind: "gap", index: 1 }));
    assert.deepEqual(joins(slid.plan), ["cut", "slide", "slide"]);
    const cut = added(insertMeme(setAllJoins(two(), "cut"), pov, { kind: "gap", index: 1 }));
    assert.deepEqual(joins(cut.plan), ["cut", "cut", "cut"]);
    assert.equal(planDuration(cut.plan), 6 + MEME_PART_SEC.default + 6);
  });

  it("does not take a clip that was only split as the style", () => {
    const split = splitPart(splitPart(two(), "p0", 2), "p0", 1);
    assert.deepEqual(joins(split), ["cut", "cut", "cut", "fade"], "two splits, one real change of shot");
    assert.equal(houseJoin(split).kind, "fade");
    assert.deepEqual(houseJoin(defaultPlan([video("a", 5)])), { kind: "fade", durationSec: 0.4 }, "one shot: the default");
  });

  it("refuses an unknown card, an empty blank and a third meme, and says why", () => {
    assert.deepEqual(insertMeme(two(), { templateId: "drake", fields: {} }, { kind: "gap", index: 1 }), { ok: false, reason: "unknown" });
    assert.deepEqual(insertMeme(two(), { templateId: "pov", fields: { situation: "  " } }, { kind: "gap", index: 1 }), { ok: false, reason: "blanks" });
    let p = two();
    for (let i = 0; i < MAX_MEMES; i++) p = added(insertMeme(p, pov, { kind: "gap", index: 1 })).plan;
    assert.deepEqual(insertMeme(p, pov, { kind: "gap", index: 1 }), { ok: false, reason: "full" });
    assert.deepEqual(insertMeme(two(), pov, { kind: "split", segmentId: "nope", atSec: 2 }), { ok: false, reason: "unknown" });
  });
});

describe("insertMeme where the player is", () => {
  it("inside a clip, cuts it in two there and puts the meme between the halves, keeping every second", () => {
    const p = two();
    const spot = spotAt(p, 3);
    assert.deepEqual(spot, { kind: "split", segmentId: "p0", atSec: 3 });
    const r = added(insertMeme(p, pov, spot!));
    assert.deepEqual(kinds(r.plan), ["video", "meme", "video", "video"]);
    assert.deepEqual(ranges(r.plan).filter((_, i) => i !== 1), [["s0", 0, 3], ["s0", 3, 6], ["s1", 0, 6]]);
    assert.deepEqual(joins(r.plan), ["cut", "fade", "fade", "fade"]);
    valid(r.plan);
  });

  it("with a single clip, puts the meme between its two halves", () => {
    const one = defaultPlan([video("a", 12)]);
    const r = added(insertMeme(one, pov, spotAt(one, 7)!));
    assert.deepEqual(kinds(r.plan), ["video", "meme", "video"]);
    assert.deepEqual(ranges(r.plan).filter((_, i) => i !== 1), [["s0", 0, 7], ["s0", 7, 12]]);
    valid(r.plan);
  });

  it(`near either end of a clip (within ${SNAP_SEC} s) it goes beside the clip instead of cutting it`, () => {
    const p = two();
    const spans = partSpans(p);
    assert.deepEqual(spotAt(p, 0.1), { kind: "gap", index: 0 });
    assert.deepEqual(spotAt(p, 5.55), { kind: "gap", index: 1 }, "0.45 s before part 1 ends");
    assert.deepEqual(spotAt(p, 5.4), { kind: "split", segmentId: "p0", atSec: 5.4 }, "0.6 s before it ends there is room to cut");
    assert.deepEqual(spotAt(p, spans[1].startSec + 0.1), { kind: "gap", index: 1 }, "while part 2 fades in");
    assert.deepEqual(spotAt(p, planDuration(p)), { kind: "gap", index: 2 });
    assert.equal(spotAt({ sources: [], segments: [] }, 0), null, "no parts, no spot");
  });

  it("never cuts a photo: it goes to the nearer end of it", () => {
    const p = defaultPlan([video("a", 6), { assetId: "b", kind: "photo" }]);
    const photo = partSpans(p)[1];
    assert.deepEqual(spotAt(p, photo.startSec + 1), { kind: "gap", index: 1 });
    assert.deepEqual(spotAt(p, photo.endSec - 0.5), { kind: "gap", index: 2 });
  });
});

describe("insertMeme length", () => {
  it("stays 2.5 s unless asked, between 1 and 6 s", () => {
    const len = (sec?: number) => added(insertMeme(two(), pov, { kind: "gap", index: 1 }, sec)).plan.segments[1].endSec;
    assert.deepEqual([len(), len(30), len(0.2)], [MEME_PART_SEC.default, MEME_PART_SEC.max, MEME_PART_SEC.min]);
  });

  it("near the limit, shortens the meme to what is left, and refuses when not even a second is", () => {
    const near = defaultPlan([video("a", 29), video("b", 30)]);
    assert.equal(planDuration(near), 58.6);
    const r = added(insertMeme(near, pov, { kind: "gap", index: 1 }));
    assert.equal(planDuration(r.plan), EDITOR_MAX_SEC);
    assert.equal(r.plan.segments[1].endSec, 1.8);
    valid(r.plan);
    const full = defaultPlan([video("a", 30), video("b", 30)]);
    assert.deepEqual(insertMeme(full, pov, { kind: "gap", index: 1 }), { ok: false, reason: "too-long" });
  });

  it("lists the gaps between parts with the moment each comes", () => {
    assert.deepEqual(memeGaps(two()), [{ index: 1, sec: 5.6 }]);
    assert.deepEqual(memeGaps(defaultPlan([video("a", 6)])), []);
  });
});

describe("cards around a meme", () => {
  /** A 2 s clip, a 2.5 s meme, an 8 s clip, fades between; with a hook on 0-3 s. */
  const withHook = (hookSec = 3) => {
    const r = added(insertMeme(defaultPlan([video("a", 2), video("b", 8)]), pov, { kind: "gap", index: 1 }));
    return setCard(r.plan, "hook", { templateId: "hook-text", fields: { line: "Fresh today" }, durationSec: hookSec });
  };

  it("the hook and closing card step aside while a meme is on screen, in the preview and in the export", () => {
    const p = withHook();
    const spans = partSpans(p);
    assert.deepEqual([spans[1].kind, spans[1].startSec, spans[1].endSec], ["meme", 1.6, 4.1]);
    assert.deepEqual(overlaysAt(p.overlays, 1, spans).map((o) => o.kind), ["hook"]);
    assert.deepEqual(overlaysAt(p.overlays, 2.5, spans).map((o) => o.kind), [], "the meme sits alone on screen");
    const timeline = planToTimeline({ plan: p, media: media(p), renderOverlay: () => still });
    assert.deepEqual(timeline.layers!.map((l) => [l.id, l.startSec, l.durationSec]), [["hook", 0, 1.6]]);
  });

  it("a card longer than the clip before the meme shows on both sides of it", () => {
    const p = withHook(6);
    const timeline = planToTimeline({ plan: p, media: media(p), renderOverlay: () => still });
    assert.deepEqual(timeline.layers!.map((l) => [l.id, l.startSec, l.durationSec]), [["hook", 0, 1.6], ["hook-2", 4.1, 1.9]]);
  });

  it("the closing card moves to the new end when a meme makes the video longer", () => {
    const p = setCard(two(), "followup", { templateId: "followup-follow", fields: {}, durationSec: 3 });
    const r = added(insertMeme(p, pov, { kind: "gap", index: 1 }));
    const fitted = fitOverlays(r.plan);
    const card = fitted.overlays[0];
    assert.equal(card.startSec + card.durationSec, planDuration(fitted));
    valid(fitted);
  });
});

const still: TimelineImage = { bytes: new Uint8Array([1]), mimeType: "image/jpeg", width: 1080, height: 1920 };
const media = (p: EditPlan) => Object.fromEntries(p.sources.map((s) => [s.id, { storagePath: s.kind === "meme" ? "" : `x/${s.id}.mp4`, still }]));

describe("planToTimeline with a meme", () => {
  it("makes the meme a still scene of its own: no clip, no zoom, its own length, and the timeline as long as the plan", () => {
    const r = added(insertMeme(two(), pov, { kind: "gap", index: 1 }));
    const timeline = planToTimeline({ plan: r.plan, media: media(r.plan), renderOverlay: () => null });
    const scene = timeline.scenes[1];
    assert.deepEqual([scene.clip, scene.motion, scene.durationSec, scene.transitionIn], [null, "none", MEME_PART_SEC.default, { kind: "fade", durationSec: 0.4 }]);
    assert.ok(timeline.scenes[0].clip && timeline.scenes[2].clip, "the clips still play");
    assert.equal(timelineDuration(timeline), planDuration(r.plan));
  });
});

describe("drawMemeScene", () => {
  it("draws the meme as a full, opaque 1080x1920 frame: the card in the safe area on a blurred, darker copy of itself", async () => {
    const photo = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
    const img = await drawMemeScene(composeMeme("top-bottom", { top: "Wait for it" }, shop)!, brand, [photo]);
    assert.equal(img.mimeType, "image/jpeg");
    assert.deepEqual([img.width, img.height], [1080, 1920]);
    const { data, info } = await sharp(Buffer.from(img.bytes)).raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.channels, 3, "opaque");
    const at = (x: number, y: number) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)];
    const [, , cardBlue] = at(540, 1000);
    const [, , sideBlue] = at(30, 1000);
    assert.ok(cardBlue > 150, `the owner's picture shows on the card: ${at(540, 1000)}`);
    assert.ok(sideBlue < cardBlue * 0.7 && sideBlue > 20, `beside the card, the same picture darker: ${at(30, 1000)}`);
    assert.ok(Math.max(...at(540, 1850)) < 140, "below the card, over the platform's buttons, it stays dark and quiet");
  });

  it("draws text-only cards and Hindi too", async () => {
    const plain = await drawMemeScene(composeMeme("pov", pov.fields, shop)!, brand, []);
    const hindi = await drawMemeScene(composeMeme("pov", { situation: "आखिरी जलेबी खत्म" }, { ...shop, language: "hi" })!, brand, []);
    assert.ok(plain.bytes.length > 1000 && hindi.bytes.length > 1000);
  });
});

async function setup() {
  const repo = await getRepository();
  const ws = await repo.createWorkspace(`usr_${Math.random()}`, { name: "Sharma Sweets", industry: "restaurant", location: "Delhi, India", description: "Sweet shop", handle: "@sharmasweets", followers: 1000, platforms: ["instagram"], timezone: "Asia/Kolkata" } as never);
  const storage = await getStorage();
  const jpeg = new Uint8Array(await sharp({ create: { width: 800, height: 600, channels: 3, background: "#0000ff" } }).jpeg().toBuffer());
  const photo = await uploadImageAsset(ws.id, jpeg, { type: "photo", description: "blue picture", tags: [] });
  /** A solid-colour clip in the workspace, when ffmpeg is installed. */
  const clip = async (color: string, seconds: number) => {
    const file = path.join(tmp, `${color}-${Math.random()}.mp4`);
    execFileSync(FF, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${color}:s=360x640:r=30:d=${seconds}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", file]);
    const storagePath = `${ws.id}/uploads/${Math.random().toString(16).slice(2)}.mp4`;
    await storage.put(storagePath, new Uint8Array(readFileSync(file)), "video/mp4");
    const poster = new Uint8Array(await sharp({ create: { width: 360, height: 640, channels: 3, background: color === "red" ? "#ff0000" : "#00ff00" } }).jpeg().toBuffer());
    await storage.put(storagePath.replace(".mp4", "-poster.jpg"), poster, "image/jpeg");
    return repo.createAsset(ws.id, { type: "video", source: "upload", storagePath, mimeType: "video/mp4", width: 360, height: 640, bytes: 1000, durationSec: seconds, posterPath: storagePath.replace(".mp4", "-poster.jpg"), description: `${color} clip`, tags: [], attribution: null });
  };
  return { repo, ws, photo, storage, clip };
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
    if (await findFfmpeg()) {
      const clip = await a.clip("red", 1);
      await assert.rejects(drawMemeFrame(a.ws, { ...pov, images: [clip.id] }), (e: unknown) => e instanceof MemeError && /Only pictures/.test(e.message));
    }
  });
});

describe("a meme between two clips in a rendered video", () => {
  const pixel = (file: string, atSec: number, x: number, y: number) => [...execFileSync(FF, ["-v", "error", "-ss", String(atSec), "-i", file, "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).subarray(0, 3)];
  const isRed = ([r, g, b]: number[]) => r > 200 && g < 80 && b < 80;
  // ffmpeg's "green" is #008000.
  const isGreen = ([r, g, b]: number[]) => g > 100 && r < 60 && b < 60;
  const isBlue = ([r, , b]: number[]) => b > 150 && r < 100;

  it("plays all of the first clip, then the meme on its own, then all of the second clip", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const { ws, photo, storage, clip } = await setup();
    const red = await clip("red", 3);
    const green = await clip("green", 3);
    const base = setAllJoins(defaultPlan([video(red.id, 3), video(green.id, 3)]), "cut");
    const r = added(insertMeme(base, { templateId: "top-bottom", fields: { top: "Wait for it" }, images: [photo.id] }, { kind: "gap", index: 1 }, 2));
    assert.equal(planDuration(r.plan), 8);

    const result = await renderEditPlan(ws.id, r.plan);
    assert.equal(result.durationSec, 8);
    const out = path.join(tmp, "meme-between.mp4");
    writeFileSync(out, (await storage.get(result.asset.storagePath))!);
    assert.ok(isRed(pixel(out, 1.5, 540, 1000)), "the first clip");
    assert.ok(isRed(pixel(out, 2.8, 540, 1000)), "the first clip plays to its end: the meme covers none of it");
    assert.ok(isBlue(pixel(out, 4, 540, 1000)), `the meme with the owner's picture: ${pixel(out, 4, 540, 1000)}`);
    assert.ok(!isRed(pixel(out, 4, 20, 1000)) && !isGreen(pixel(out, 4, 20, 1000)), "the meme fills the frame; no footage shows around it");
    assert.ok(isGreen(pixel(out, 5.3, 540, 1000)), "the second clip from its start");
    assert.ok(isGreen(pixel(out, 7.5, 540, 1000)), "and to its end");
  });

  it("refuses a meme without its words, and one whose picture belongs to another workspace", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const a = await setup();
    const b = await setup();
    const red = await a.clip("red", 3);
    const base = defaultPlan([video(red.id, 3)]);
    const empty: EditPlan = { ...base, sources: [...base.sources, { id: "m1", kind: "meme", templateId: "pov", fields: {} }], segments: [...base.segments, { id: "mm", sourceId: "m1", startSec: 0, endSec: 2 }] };
    valid(empty);
    await assert.rejects(renderEditPlan(a.ws.id, empty), (e: unknown) => e instanceof EditorRenderError && e.status === 422 && /Part 2 is a meme without its words/.test(e.message));
    const theirs = added(insertMeme(base, { templateId: "top-bottom", fields: { top: "Hi" }, images: [b.photo.id] }, { kind: "gap", index: 1 }, 1));
    await assert.rejects(renderEditPlan(a.ws.id, theirs.plan), (e: unknown) => e instanceof EditorRenderError && e.status === 404 && /pictures could not be found/.test(e.message));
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
