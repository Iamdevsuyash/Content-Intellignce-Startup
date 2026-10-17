/** Drawing the editor's cards: a frame-sized transparent PNG with the panel where the layout puts it. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { drawOverlayCard, headlineSize } from "../src/lib/editor/overlay-draw";
import { planToTimeline } from "../src/lib/editor/plan";
import { setCard } from "../src/lib/editor/overlays";
import { composeCard, type CardBusiness } from "../src/lib/editor/templates";
import { editPlanSchema } from "../src/lib/editor/types";
import { DEFAULT_BRAND } from "../src/lib/types";
import { ffmpegRenderer } from "../src/lib/video/ffmpeg";
import { findFfmpeg } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-editor-cards-"));
process.env.VIDEO_RENDER_PRESET = "ultrafast";
after(async () => rm(tmp, { recursive: true, force: true }));
const FF = process.env.FFMPEG_PATH?.trim() || "ffmpeg";

const shop: CardBusiness = { name: "Sharma Sweets", handle: "sharmasweets", place: "Gokulpuri, Delhi", language: "en" };
const brand = { ...DEFAULT_BRAND, colors: ["#1f6f43", "#f2b134"] };

async function alphaAt(png: Buffer, x: number, y: number) {
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  return data[(y * info.width + x) * info.channels + 3];
}
async function opaqueRows(png: Buffer) {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const rows: number[] = [];
  for (let y = 0; y < info.height; y++) if (data[(y * info.width + 540) * 4 + 3] > 0) rows.push(y);
  return { first: rows[0], last: rows.at(-1)!, count: rows.length };
}

describe("headlineSize", () => {
  it("keeps full size for ordinary words and shrinks only for one very long word", () => {
    assert.equal(headlineSize("Just in: Kesar jalebi"), 76);
    assert.equal(headlineSize("Follow @sharmasweets"), 76);
    const long = headlineSize("Follow @smilecare.varanasi");
    assert.ok(long < 76 && long >= 48, `shrunk to ${long}`);
    assert.equal(headlineSize("x".repeat(80)), 48, "never below the floor");
    assert.equal(headlineSize(""), 76);
  });
});

describe("drawOverlayCard", () => {
  it("draws the hook as a transparent 1080x1920 PNG with a panel in the upper part", async () => {
    const card = composeCard("hook-stock-drop", { item: "Kesar jalebi", count: "12" }, shop)!;
    const img = await drawOverlayCard(card, "hook", brand);
    assert.equal(img.mimeType, "image/png");
    assert.deepEqual([img.width, img.height], [1080, 1920]);
    const png = Buffer.from(img.bytes);
    assert.equal(await alphaAt(png, 5, 5), 0, "corners stay clear");
    assert.equal(await alphaAt(png, 540, 1900), 0, "the foot stays clear of the platform buttons");
    const rows = await opaqueRows(png);
    assert.ok(rows.first >= 250 && rows.last < 900, `panel at ${rows.first}-${rows.last}`);
    assert.ok(rows.count > 150, "the panel has body");
  });

  it("draws the follow-up card above the foot of the frame, clear of the bottom 20 %", async () => {
    const card = composeCard("followup-follow", { line: "for daily fresh batches" }, shop)!;
    const rows = await opaqueRows(Buffer.from((await drawOverlayCard(card, "followup", brand)).bytes));
    assert.ok(rows.last <= 1920 - 384, `panel ends at ${rows.last}`);
    assert.ok(rows.first > 960, "sits in the lower half");
  });

  it("draws Hindi cards without failing", async () => {
    const card = composeCard("hook-stock-drop", { item: "केसर जलेबी", count: "12" }, { ...shop, language: "hi" })!;
    const img = await drawOverlayCard(card, "hook", brand);
    assert.ok(img.bytes.length > 1000);
  });

  it("grows the panel for longer text instead of cutting it", async () => {
    const short = await opaqueRows(Buffer.from((await drawOverlayCard(composeCard("hook-text", { line: "Hi" }, shop)!, "hook", brand)).bytes));
    const long = await opaqueRows(Buffer.from((await drawOverlayCard(composeCard("hook-text", { line: "Three reasons our fresh paneer sells out before noon every day" }, shop)!, "hook", brand)).bytes));
    assert.ok(long.count > short.count);
  });
});

describe("Cards in a rendered video", () => {
  it("shows the hook only at the start and the closing card only at the end", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const clip = path.join(tmp, "red.mp4");
    execFileSync(FF, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=360x640:r=30:d=8", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", clip]);
    let plan = editPlanSchema.parse({ version: 1, sources: [{ id: "v1", assetId: "a1", kind: "video", durationSec: 8 }], segments: [{ id: "s1", sourceId: "v1", startSec: 0, endSec: 8 }] });
    plan = setCard(plan, "hook", { templateId: "hook-stock-drop", fields: { item: "Kesar jalebi", count: "12" } });
    plan = setCard(plan, "followup", { templateId: "followup-follow", fields: {} });

    const images = new Map(
      await Promise.all(plan.overlays.map(async (o) => [o.id, await drawOverlayCard(composeCard(o.templateId, o.fields, shop)!, o.kind, brand)] as const)),
    );
    const still = { bytes: new Uint8Array(await sharp({ create: { width: 360, height: 640, channels: 3, background: "#0000ff" } }).jpeg().toBuffer()), mimeType: "image/jpeg" as const, width: 360, height: 640 };
    const timeline = planToTimeline({ plan, media: { v1: { storagePath: "red", still } }, renderOverlay: (o) => images.get(o.id) ?? null });
    const out = path.join(tmp, "cards.mp4");
    writeFileSync(out, (await ffmpegRenderer.render(timeline, { clipSource: async () => clip })).bytes);

    const pixel = (atSec: number, x: number, y: number) => [...execFileSync(FF, ["-v", "error", "-ss", String(atSec), "-i", out, "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).subarray(0, 3)];
    const firstOpaque = async (img: { bytes: Uint8Array }, x: number) => {
      const { data, info } = await sharp(Buffer.from(img.bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      for (let y = 0; y < info.height; y++) if (data[(y * info.width + x) * 4 + 3] > 200) return y;
      throw new Error("no panel");
    };
    const hookY = (await firstOpaque(images.get("hook")!, 100)) + 6;
    const followY = (await firstOpaque(images.get("followup")!, 100)) + 6;

    const [hr] = pixel(1, 100, hookY);
    assert.ok(hr < 100, `the hook panel covers the red footage at 1 s: r=${hr}`);
    assert.ok(pixel(5, 100, hookY)[0] > 200, "the hook is gone by 5 s");
    assert.ok(pixel(2, 100, followY)[0] > 200, "the closing card is not there yet at 2 s");
    assert.ok(pixel(7, 100, followY)[0] < 100, "the closing card covers the footage at 7 s");
  });
});
