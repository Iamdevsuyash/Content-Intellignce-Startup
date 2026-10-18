/**
 * The editor's lighting preview must look like the export. `lookMatrix` restates the renderer's ffmpeg
 * filters as a colour matrix; this renders swatches with real ffmpeg under many looks and checks each
 * measured colour against the matrix applied to the same swatch rendered with no look. Skipped without
 * ffmpeg.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { LOOK_PRESETS, applyLookMatrix, lookMatrix } from "../src/lib/editor/looks";
import type { Look } from "../src/lib/editor/types";
import { ffmpegRenderer } from "../src/lib/video/ffmpeg";
import { findFfmpeg, type VideoTimeline } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-look-fidelity-"));
process.env.VIDEO_RENDER_PRESET = "ultrafast";
after(async () => rm(tmp, { recursive: true, force: true }));
const FF = process.env.FFMPEG_PATH?.trim() || "ffmpeg";

/**
 * Measured on ffmpeg 9 (x86): mean error about 4 levels of 255, worst 12 (a saturated blue with every slider
 * moved, where limited-range chroma clips). The rest is ffmpeg's integer eq path and its colour
 * conversions, which differ slightly between CPUs, so the bounds leave a little room. A wrong sign or
 * scale in the model is off by tens of levels.
 */
const MAX_ERROR = 12;
const MEAN_ERROR = 5;
const SWATCHES: [number, number, number][] = [
  [64, 64, 64],
  [128, 128, 128],
  [192, 192, 192],
  [200, 120, 90],
  [70, 140, 210],
];
const BAND = 128;

const look = (over: Partial<Look>): Look => ({ brightness: 0, contrast: 0, saturation: 0, warmth: 0, ...over });
const LOOKS: [string, Look][] = [
  ...LOOK_PRESETS.filter((p) => p.id !== "natural").map((p) => [p.id, { ...p.look }] as [string, Look]),
  ["brightness +1", look({ brightness: 1 })],
  ["brightness -1", look({ brightness: -1 })],
  ["contrast +1", look({ contrast: 1 })],
  ["contrast -1", look({ contrast: -1 })],
  ["saturation +1", look({ saturation: 1 })],
  ["saturation -1", look({ saturation: -1 })],
  ["warmth +1", look({ warmth: 1 })],
  ["warmth -1", look({ warmth: -1 })],
  ["all +0.5", look({ brightness: 0.5, contrast: 0.5, saturation: 0.5, warmth: 0.5 })],
];

async function swatchImage() {
  const bands = SWATCHES.map(([r, g, b], i) => ({ input: { create: { width: 360, height: BAND, channels: 3 as const, background: { r, g, b } } }, top: i * BAND, left: 0 }));
  const png = await sharp({ create: { width: 360, height: 640, channels: 3, background: "#000" } }).composite(bands).png().toBuffer();
  return { bytes: new Uint8Array(png), mimeType: "image/png" as const, width: 360, height: 640 };
}

async function renderColours(name: string, l: Look | null): Promise<[number, number, number][]> {
  const background = await swatchImage();
  const t: VideoTimeline = { width: 360, height: 640, fps: 30, transitionSec: 0, look: l, scenes: [{ id: "a", durationSec: 1, background, motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0 }] };
  const out = path.join(tmp, `${name.replace(/[^a-z0-9]+/gi, "_")}.mp4`);
  writeFileSync(out, (await ffmpegRenderer.render(t)).bytes);
  return SWATCHES.map((_, i) => {
    const raw = execFileSync(FF, ["-v", "error", "-ss", "0.5", "-i", out, "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:180:${i * BAND + BAND / 2}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    return [raw[0], raw[1], raw[2]];
  });
}

describe("Lighting preview matches the export", () => {
  it("predicts every swatch under every look to within the tolerance", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const base = await renderColours("base", null);
    const errors: number[] = [];
    const report: string[] = [];
    for (const [name, l] of LOOKS) {
      const measured = await renderColours(name, l);
      const m = lookMatrix(l);
      measured.forEach((got, i) => {
        const want = applyLookMatrix(m, base[i]);
        const err = Math.max(...got.map((v, c) => Math.abs(v - want[c])));
        errors.push(err);
        report.push(`${name.padEnd(14)} swatch ${i}: base ${base[i].join(",").padEnd(12)} export ${got.join(",").padEnd(12)} preview ${want.join(",").padEnd(12)} err ${err}`);
      });
    }
    const worst = Math.max(...errors);
    const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
    if (process.env.LOOK_REPORT) console.log(`${report.join("\n")}\nmean ${mean.toFixed(2)}, worst ${worst}`);
    assert.ok(worst <= MAX_ERROR, `worst error ${worst} levels:\n${report.filter((r) => Number(r.split("err ")[1]) > MAX_ERROR).join("\n")}`);
    assert.ok(mean <= MEAN_ERROR, `mean error ${mean.toFixed(2)} levels`);
  });
});
