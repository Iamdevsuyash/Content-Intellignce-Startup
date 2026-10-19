/**
 * Lighting for the editor: one-tap presets, slider edits, and the preview model.
 *
 * The preview must show what the export will look like, so `lookMatrix` restates the renderer's filters
 * (`lookFilter` in src/lib/video/ffmpeg.ts) as one colour matrix the browser applies with an SVG filter:
 * - ffmpeg `eq` works on limited-range BT.709 video. Contrast and brightness change luma only (a raw-level
 *   lookup table), saturation scales chroma. In display RGB that is "add the luma change to every
 *   channel" and "move each channel towards or away from its luma".
 * - ffmpeg `colorbalance` with the same shift in shadows, midtones and highlights moves red and blue by
 *   70 % of the shift at every brightness (its range weights add up to one).
 * tests/editor-look-fidelity.test.ts checks the matrix against real ffmpeg renders.
 */
import { LOOK_SCALE } from "@/lib/video/types";
import { NEUTRAL_LOOK, type EditPlan, type Look } from "./types";

export const LOOK_KEYS = ["brightness", "contrast", "saturation", "warmth"] as const;
export type LookKey = (typeof LOOK_KEYS)[number];

/** One-tap looks. "natural" puts everything back. */
export const LOOK_PRESETS = [
  { id: "natural", look: NEUTRAL_LOOK },
  { id: "brighter", look: { brightness: 0.45, contrast: 0.1, saturation: 0.05, warmth: 0 } },
  { id: "warm", look: { brightness: 0.1, contrast: 0.05, saturation: 0.15, warmth: 0.5 } },
  { id: "punchy", look: { brightness: 0, contrast: 0.45, saturation: 0.4, warmth: 0 } },
  { id: "cool", look: { brightness: 0.05, contrast: 0.1, saturation: 0, warmth: -0.45 } },
] as const satisfies readonly { id: string; look: Look }[];
export type LookPresetId = (typeof LOOK_PRESETS)[number]["id"];

const clamp1 = (v: number) => Math.max(-1, Math.min(1, Number.isFinite(v) ? v : 0));
const round2 = (n: number) => Math.round(n * 100) / 100;

export function isNeutralLook(look: Look): boolean {
  return LOOK_KEYS.every((k) => look[k] === 0);
}

/** The preset the look is exactly at, or null once the user has moved a slider away from it. */
export function presetOf(look: Look): LookPresetId | null {
  return LOOK_PRESETS.find((p) => LOOK_KEYS.every((k) => p.look[k] === look[k]))?.id ?? null;
}

export function applyPreset(plan: EditPlan, id: LookPresetId): EditPlan {
  const preset = LOOK_PRESETS.find((p) => p.id === id);
  return preset ? { ...plan, look: { ...preset.look } } : plan;
}

/** Sets one slider, kept between -1 and 1 and rounded to hundredths. */
export function setLookValue(plan: EditPlan, key: LookKey, value: number): EditPlan {
  return { ...plan, look: { ...plan.look, [key]: round2(clamp1(value)) } };
}

/** BT.709 luma weights: what ffmpeg's luma-only changes add to each channel in display RGB. */
const LUMA = [0.2126, 0.7152, 0.0722] as const;
/** Limited-range video: raw luma 16–235 shows as RGB 0–1, so one raw level is 1/219 of display range. */
const RAW_RANGE = 219;
/** colorbalance applies 70 % of its shift in each tonal range. */
const BALANCE_WEIGHT = 0.7;

/**
 * The renderer's change as a 4×5 colour matrix (row-major, the layout of SVG `feColorMatrix` values), or
 * null when the renderer leaves the picture alone. Offsets are in 0..1 display units.
 */
export function lookMatrix(look: Look): number[] | null {
  const [b, k, s, w] = [clamp1(look.brightness), clamp1(look.contrast), clamp1(look.saturation), clamp1(look.warmth)];
  if (!b && !k && !s && !w) return null;
  let slope = 1;
  let lift = 0;
  let sat = 1;
  // eq runs only when one of its three sliders is moved, exactly as `lookFilter` builds it.
  if (b || k || s) {
    const contrast = 1 + LOOK_SCALE.contrast * k;
    const brightness = LOOK_SCALE.brightness * b;
    // eq's table maps raw luma y to 256 × (contrast × (y/255 − 0.5) + 0.5 + brightness); in display units
    // that is v' = slope × v + lift.
    slope = (256 * contrast) / 255;
    lift = (112 - (128 - (256 * 16) / 255) * contrast + 256 * brightness) / RAW_RANGE;
    sat = 1 + LOOK_SCALE.saturation * s;
  }
  const tint = BALANCE_WEIGHT * LOOK_SCALE.warmth * w;
  // Saturation keeps luma; the luma change then lands on every channel: M = sat·I + (slope − sat)·1·lumaᵀ.
  const row = (i: number, offset: number) => [...LUMA.map((l, j) => (slope - sat) * l + (i === j ? sat : 0)), 0, offset];
  return [...row(0, lift + tint), ...row(1, lift), ...row(2, lift - tint), 0, 0, 0, 1, 0];
}

/** Applies a `lookMatrix` to one 0–255 RGB colour, clamped like a display would. For tests and swatches. */
export function applyLookMatrix(matrix: number[] | null, [r, g, b]: readonly [number, number, number]): [number, number, number] {
  if (!matrix) return [r, g, b];
  const v = [r / 255, g / 255, b / 255];
  const out = [0, 1, 2].map((i) => {
    const m = matrix.slice(i * 5, i * 5 + 5);
    const x = m[0] * v[0] + m[1] * v[1] + m[2] * v[2] + m[4];
    return Math.round(Math.max(0, Math.min(1, x)) * 255);
  });
  return [out[0], out[1], out[2]];
}
