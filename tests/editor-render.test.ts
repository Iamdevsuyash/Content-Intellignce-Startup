/**
 * Editor rendering: per-join transitions and lighting in the ffmpeg renderer. The filter-graph tests are
 * pure; the render tests run a real ffmpeg (skipped when it is not installed) and look at pixels.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import sharp from "sharp";
import { planToTimeline } from "../src/lib/editor/plan";
import { editPlanSchema } from "../src/lib/editor/types";
import { ffmpegRenderer } from "../src/lib/video/ffmpeg";
import { buildFfmpegArgs, findFfmpeg, lookFilter, sceneStarts, timelineDuration, type TimelineImage, type TimelineScene, type VideoTimeline } from "../src/lib/video";

const tmp = mkdtempSync(path.join(tmpdir(), "sitare-editor-render-"));
process.env.VIDEO_RENDER_PRESET = "ultrafast";
after(async () => rm(tmp, { recursive: true, force: true }));
const FF = process.env.FFMPEG_PATH?.trim() || "ffmpeg";

const still: TimelineImage = { bytes: new Uint8Array([1]), mimeType: "image/jpeg", width: 360, height: 640 };
const scene = (id: string, durationSec: number, transitionIn?: TimelineScene["transitionIn"]): TimelineScene => ({ id, durationSec, transitionIn, background: still, motion: "none", overlay: null, overlayInSec: 0, overlayFadeSec: 0 });
const files = (n: number) => Array.from({ length: n }, (_, k) => ({ background: `bg${k}.jpg`, overlay: null }));
const graphOf = (t: VideoTimeline, layers: { file: string; startSec: number; durationSec: number; fadeSec: number }[] = []) => {
  const args = buildFfmpegArgs(t, files(t.scenes.length), "out.mp4", { layers });
  return args[args.indexOf("-filter_complex") + 1];
};
const timeline = (scenes: TimelineScene[], extra: Partial<VideoTimeline> = {}): VideoTimeline => ({ width: 360, height: 640, fps: 30, transitionSec: 0, scenes, ...extra });

describe("Per-join timeline maths", () => {
  it("keeps the old uniform cross-fade when no scene sets its own join", () => {
    const t = timeline([scene("a", 4), scene("b", 4), scene("c", 4)], { transitionSec: 0.5 });
    assert.deepEqual(sceneStarts(t), [0, 3.5, 7]);
    assert.equal(timelineDuration(t), 11);
  });

  it("overlaps each scene by its own join and not at all for a cut", () => {
    const t = timeline([scene("a", 4), scene("b", 4, { kind: "slide", durationSec: 0.5 }), scene("c", 4, { kind: "cut", durationSec: 0.4 }), scene("d", 4, { kind: "fade", durationSec: 1 })]);
    assert.deepEqual(sceneStarts(t), [0, 3.5, 7.5, 10.5]);
    assert.equal(timelineDuration(t), 14.5);
  });
});

describe("ffmpeg graph for per-join timelines", () => {
  it("uses the xfade kind of each join, offset from the chain built so far, and concat for a cut", () => {
    const g = graphOf(timeline([scene("a", 4), scene("b", 4, { kind: "slide", durationSec: 0.5 }), scene("c", 4, { kind: "cut", durationSec: 0.4 }), scene("d", 4, { kind: "whip", durationSec: 0.3 })]));
    assert.match(g, /\[s0\]\[s1\]xfade=transition=slideleft:duration=0\.5:offset=3\.5\[x1\]/);
    assert.match(g, /\[x1\]\[s2\]concat=n=2:v=1:a=0\[x2\]/);
    // chain so far: 4 + 3.5 + 4 = 11.5 s; the whip starts 0.3 s before its end.
    assert.match(g, /\[x2\]\[s3\]xfade=transition=smoothleft:duration=0\.3:offset=11\.2\[v\]/);
  });

  it("maps every kind to an ffmpeg transition", () => {
    for (const [kind, name] of [["fade", "fade"], ["slide", "slideleft"], ["wipe", "wipeleft"], ["zoom", "zoomin"], ["whip", "smoothleft"]] as const) {
      assert.match(graphOf(timeline([scene("a", 3), scene("b", 3, { kind, durationSec: 0.4 })])), new RegExp(`xfade=transition=${name}:`));
    }
  });

  it("leaves the uniform graph unchanged", () => {
    const g = graphOf(timeline([scene("a", 4), scene("b", 4)], { transitionSec: 0.5 }));
    assert.match(g, /\[s0\]\[s1\]xfade=transition=fade:duration=0\.5:offset=3\.5\[v\]/);
  });
});

describe("Lighting filter", () => {
  it("is nothing for no look or a neutral one", () => {
    assert.equal(lookFilter(null), null);
    assert.equal(lookFilter({ brightness: 0, contrast: 0, saturation: 0, warmth: 0 }), null);
  });

  it("maps the sliders to eq and colorbalance and clamps", () => {
    assert.equal(lookFilter({ brightness: 0.5, contrast: 0, saturation: 0, warmth: 0 }), "eq=brightness=0.1:contrast=1:saturation=1");
    assert.equal(lookFilter({ brightness: 0, contrast: 1, saturation: -1, warmth: 0 }), "eq=brightness=0:contrast=1.4:saturation=0.4");
    assert.equal(lookFilter({ brightness: 0, contrast: 0, saturation: 0, warmth: 0.5 }), "colorbalance=rs=0.1:bs=-0.1:rm=0.1:bm=-0.1:rh=0.1:bh=-0.1");
    assert.equal(lookFilter({ brightness: 9, contrast: 0, saturation: 0, warmth: 0 }), "eq=brightness=0.2:contrast=1:saturation=1");
  });

  it("is applied to the footage before the layers, which keep their colours", () => {
    const t = timeline([scene("a", 3)], { look: { brightness: 0.4, contrast: 0, saturation: 0, warmth: 0 } });
    const g = graphOf(t, [{ file: "layer.png", startSec: 0, durationSec: 2, fadeSec: 0 }]);
    assert.match(g, /\[vbase\]eq=brightness=0\.08:contrast=1:saturation=1\[vlook\]/);
    assert.match(g, /\[vlook\]\[l0\]overlay/);
    assert.match(graphOf(t), /\[vbase\]eq=.*\[v\]/);
    assert.doesNotMatch(graphOf(timeline([scene("a", 3)])), /eq=/);
  });
});

/* ---------------------------------- real renders ---------------------------------- */

function makeClip(name: string, color: string, seconds: number): string {
  const file = path.join(tmp, name);
  execFileSync(FF, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${color}:s=360x640:r=30:d=${seconds}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "ultrafast", file]);
  return file;
}

/** The colour (r,g,b) of the pixel at (x, y) of the frame at `atSec`; empty when there is no frame there. */
function pixelAt(video: string, atSec: number, x = 180, y = 320): number[] {
  const raw = execFileSync(FF, ["-v", "error", "-ss", String(atSec), "-i", video, "-frames:v", "1", "-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
  return [...raw.subarray(0, 3)];
}

const solid = async (hex: string): Promise<TimelineImage> => ({ bytes: new Uint8Array(await sharp({ create: { width: 360, height: 640, channels: 3, background: hex } }).jpeg().toBuffer()), mimeType: "image/jpeg", width: 360, height: 640 });

describe("Rendering an edit plan", () => {
  it("joins a clip, a photo and another clip with a transition and a cut, at the length the plan promises", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const red = makeClip("red.mp4", "red", 3);
    const green = makeClip("green.mp4", "green", 3);
    const plan = editPlanSchema.parse({
      version: 1,
      sources: [
        { id: "v1", assetId: "a1", kind: "video", durationSec: 3 },
        { id: "p1", assetId: "a2", kind: "photo" },
        { id: "v2", assetId: "a3", kind: "video", durationSec: 3 },
      ],
      segments: [
        { id: "s1", sourceId: "v1", startSec: 0, endSec: 2 },
        { id: "s2", sourceId: "p1", startSec: 0, endSec: 2, transitionIn: { kind: "slide", durationSec: 0.5 } },
        { id: "s3", sourceId: "v2", startSec: 0, endSec: 2, transitionIn: { kind: "cut" } },
      ],
    });
    const blue = await solid("#0000ff");
    const timeline = planToTimeline({
      plan,
      media: { v1: { storagePath: "red", still: blue }, p1: { storagePath: "photo", still: blue }, v2: { storagePath: "green", still: blue } },
      renderOverlay: () => null,
    });
    const result = await ffmpegRenderer.render(timeline, { clipSource: async (p) => (p === "red" ? red : p === "green" ? green : null) });
    const out = path.join(tmp, "plan.mp4");
    writeFileSync(out, result.bytes);

    assert.equal(result.durationSec, 5.5);
    const [r1, g1] = pixelAt(out, 1);
    assert.ok(r1 > 180 && g1 < 90, `the first clip is red at 1 s: ${r1},${g1}`);
    const [r2, , b2] = pixelAt(out, 2.8);
    assert.ok(b2 > 180 && r2 < 90, `the photo is on screen once the slide is done: ${r2},${b2}`);
    const [r3, g3] = pixelAt(out, 3.9);
    assert.ok(g3 > 90 && r3 < 90, `the cut lands on the second clip: ${r3},${g3}`);
    const [, g4] = pixelAt(out, 5.3);
    assert.ok(g4 > 90, "the second clip plays to the end of the plan");
    assert.equal(pixelAt(out, 5.9).length, 0, "nothing plays past the plan's length");
  });

  it("brightens and warms the footage when the look says so", async (t) => {
    if (!(await findFfmpeg())) return t.skip("ffmpeg is not installed");
    const gray = await solid("#808080");
    const render = async (look: VideoTimeline["look"]) => {
      const out = path.join(tmp, `look-${look ? look.brightness : "none"}-${look?.warmth ?? 0}.mp4`);
      const r = await ffmpegRenderer.render(timeline([{ ...scene("a", 2), background: gray }], { look }));
      writeFileSync(out, r.bytes);
      return pixelAt(out, 1);
    };
    const [r0, , b0] = await render(null);
    const [r1, g1, b1] = await render({ brightness: 0.6, contrast: 0, saturation: 0, warmth: 0 });
    assert.ok(r1 > r0 + 15 && g1 > r0 + 15 && b1 > b0 + 15, `brighter: ${r0} -> ${r1}`);
    const [r2, , b2] = await render({ brightness: 0, contrast: 0, saturation: 0, warmth: 1 });
    assert.ok(r2 > b2 + 10, `warm shifts red above blue: ${r2} vs ${b2}`);
  });
});
