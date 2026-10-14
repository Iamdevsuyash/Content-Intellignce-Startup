/** Lighting presets, slider edits and the preview colour matrix (its match with ffmpeg is in editor-look-fidelity). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultPlan } from "../src/lib/editor/default-plan";
import { LOOK_KEYS, LOOK_PRESETS, applyLookMatrix, applyPreset, isNeutralLook, lookMatrix, presetOf, setLookValue } from "../src/lib/editor/looks";
import { NEUTRAL_LOOK, editPlanSchema, lookSchema } from "../src/lib/editor/types";

const plan = () => defaultPlan([{ assetId: "a", kind: "video", durationSec: 10 }]);
const luma = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe("presets", () => {
  it("are valid looks with unique ids, and natural is the neutral look", () => {
    assert.equal(new Set(LOOK_PRESETS.map((p) => p.id)).size, LOOK_PRESETS.length);
    for (const p of LOOK_PRESETS) assert.ok(lookSchema.safeParse(p.look).success, p.id);
    assert.deepEqual(LOOK_PRESETS.find((p) => p.id === "natural")?.look, NEUTRAL_LOOK);
    assert.ok(LOOK_PRESETS.filter((p) => p.id !== "natural").every((p) => !isNeutralLook(p.look)));
  });

  it("apply to the plan and are recognised until a slider moves", () => {
    const warm = applyPreset(plan(), "warm");
    assert.equal(presetOf(warm.look), "warm");
    assert.ok(editPlanSchema.safeParse(warm).success);
    assert.equal(presetOf(setLookValue(warm, "warmth", 0.51).look), null);
    assert.equal(presetOf(applyPreset(warm, "natural").look), "natural");
  });

  it("leave the rest of the plan alone", () => {
    const before = plan();
    const after = applyPreset(before, "punchy");
    assert.deepEqual(after.segments, before.segments);
    assert.notEqual(after.look, LOOK_PRESETS.find((p) => p.id === "punchy")?.look, "a copy, so later slider moves cannot change the preset");
  });
});

describe("sliders", () => {
  it("clamp to -1..1, round to hundredths and ignore bad numbers", () => {
    assert.equal(setLookValue(plan(), "brightness", 0.12345).look.brightness, 0.12);
    assert.equal(setLookValue(plan(), "contrast", 4).look.contrast, 1);
    assert.equal(setLookValue(plan(), "saturation", -9).look.saturation, -1);
    assert.equal(setLookValue(plan(), "warmth", Number.NaN).look.warmth, 0);
    for (const k of LOOK_KEYS) assert.ok(editPlanSchema.safeParse(setLookValue(plan(), k, 1)).success);
  });
});

describe("preview matrix", () => {
  it("is nothing for the neutral look, so the preview is untouched", () => {
    assert.equal(lookMatrix(NEUTRAL_LOOK), null);
    assert.deepEqual(applyLookMatrix(null, [10, 20, 30]), [10, 20, 30]);
  });

  it("brightens and darkens every channel by the same amount", () => {
    const up = applyLookMatrix(lookMatrix({ ...NEUTRAL_LOOK, brightness: 1 }), [100, 100, 100]);
    const down = applyLookMatrix(lookMatrix({ ...NEUTRAL_LOOK, brightness: -1 }), [100, 100, 100]);
    assert.ok(up[0] > 150 && up[0] === up[1] && up[1] === up[2], `${up}`);
    assert.ok(down[0] < 50 && down[0] === down[1] && down[1] === down[2], `${down}`);
  });

  it("spreads tones apart with contrast and keeps mid grey", () => {
    const m = lookMatrix({ ...NEUTRAL_LOOK, contrast: 1 });
    assert.ok(applyLookMatrix(m, [60, 60, 60])[0] < 60 && applyLookMatrix(m, [200, 200, 200])[0] > 200);
    assert.ok(Math.abs(applyLookMatrix(m, [128, 128, 128])[0] - 128) <= 1);
  });

  it("changes colourfulness without changing brightness", () => {
    const orange = [220, 120, 40];
    const more = applyLookMatrix(lookMatrix({ ...NEUTRAL_LOOK, saturation: 1 }), orange as [number, number, number]);
    const less = applyLookMatrix(lookMatrix({ ...NEUTRAL_LOOK, saturation: -1 }), orange as [number, number, number]);
    assert.ok(more[0] - more[2] > orange[0] - orange[2] && less[0] - less[2] < orange[0] - orange[2]);
    assert.ok(Math.abs(luma(more) - luma(orange)) < 3 && Math.abs(luma(less) - luma(orange)) < 3, `${luma(orange)} ${luma(more)} ${luma(less)}`);
  });

  it("warms by moving red up and blue down, and cools the other way", () => {
    const warm = applyLookMatrix(lookMatrix({ ...NEUTRAL_LOOK, warmth: 1 }), [128, 128, 128]);
    const cool = applyLookMatrix(lookMatrix({ ...NEUTRAL_LOOK, warmth: -1 }), [128, 128, 128]);
    assert.ok(warm[0] > 128 && warm[1] === 128 && warm[2] < 128, `${warm}`);
    assert.ok(cool[0] < 128 && cool[1] === 128 && cool[2] > 128, `${cool}`);
  });

  it("is laid out as SVG feColorMatrix values with an untouched alpha row", () => {
    const m = lookMatrix({ ...NEUTRAL_LOOK, brightness: 0.3 })!;
    assert.equal(m.length, 20);
    assert.deepEqual(m.slice(15), [0, 0, 0, 1, 0]);
    assert.ok(m.every(Number.isFinite));
  });
});
