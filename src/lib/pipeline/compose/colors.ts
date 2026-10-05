/**
 * Colour maths for the composer and quality check: brand palette resolution, WCAG contrast and
 * readable text colours. Pure functions, no dependencies.
 */
import type { Scene } from "../schemas";

export type RGB = [number, number, number];

/** Used when the brand has no colours: a calm navy with a warm accent. */
const DEFAULT_PALETTE = ["#1f2a44", "#f2b134"];
export const INK = "#14161c";
export const PAPER = "#ffffff";

export function parseHex(hex: string): RGB | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
}

export function toHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance([r, g, b]: RGB): number {
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrastRatio(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Alpha-blend `top` over `bottom`. */
export function blend(top: RGB, bottom: RGB, alpha: number): RGB {
  return top.map((v, i) => v * alpha + bottom[i] * (1 - alpha)) as RGB;
}

/** Mix towards black (`amount` < 0) or white (`amount` > 0). */
export function shade(c: RGB, amount: number): RGB {
  return amount < 0 ? blend([0, 0, 0], c, -amount) : blend([255, 255, 255], c, amount);
}

/** White or near-black, whichever reads better on `bg`. */
export function readableOn(bg: RGB): string {
  return contrastRatio(parseHex(PAPER)!, bg) >= contrastRatio(parseHex(INK)!, bg) ? PAPER : INK;
}

/**
 * Mid-tones (e.g. #6666ff) reach 4.5:1 with neither white nor ink. Nudge such a colour darker
 * (or lighter, if dark text already wins) in small steps until its best text colour does.
 */
export function ensureReadable(bg: RGB, min = 4.6): RGB {
  let c = bg;
  for (let i = 0; i < 12; i++) {
    const white = contrastRatio(parseHex(PAPER)!, c);
    const ink = contrastRatio(parseHex(INK)!, c);
    if (Math.max(white, ink) >= min) break;
    c = white >= ink ? shade(c, -0.1) : shade(c, 0.1);
  }
  return c;
}

export interface PostPalette {
  /** Panel / background colour behind the text. */
  background: string;
  /** Headline and supporting text. */
  text: string;
  /** CTA button fill and small accents. */
  accent: string;
  /** CTA label on the accent. */
  accentText: string;
  /** Colour of the full-bleed scrim (gradient behind text on photos). */
  scrim: string;
}

/**
 * Colours for one scene from the brand palette (primary first) and the storyboard's colour scheme.
 * The text colour is always picked for contrast, so a pale brand colour never yields pale text.
 */
export function scenePalette(brandColors: string[], scheme: Scene["colorScheme"]): PostPalette {
  const colors = brandColors.map(parseHex).filter((c): c is RGB => c !== null);
  const [primary, secondary] = colors.length ? [colors[0], colors[1] ?? colors[0]] : DEFAULT_PALETTE.map((h) => parseHex(h)!);

  let background: RGB;
  if (scheme === "dark") background = luminance(primary) < 0.08 ? primary : shade(primary, -0.82);
  else if (scheme === "light") background = luminance(primary) > 0.8 ? primary : shade(primary, 0.9);
  else background = primary;
  background = ensureReadable(background);

  // Accent: the most contrasting of the brand colours against the background, else a tint.
  const candidates = [secondary, primary, ...colors];
  let accent = candidates.reduce((best, c) => (contrastRatio(c, background) > contrastRatio(best, background) ? c : best), candidates[0]);
  if (contrastRatio(accent, background) < 2) accent = luminance(background) < 0.4 ? shade(accent, 0.75) : shade(accent, -0.6);
  accent = ensureReadable(accent);

  // Scrim behind white text on photos: the brand colour, darkened until white on it reaches ~9:1,
  // so a partly transparent scrim can still reach AA over bright photos (9.5 leaves room for hex rounding).
  let scrim = scheme === "light" ? background : scheme === "dark" ? background : primary;
  if (scheme !== "light") {
    const white = parseHex(PAPER)!;
    for (let i = 0; i < 12 && contrastRatio(white, scrim) < 9.5; i++) scrim = shade(scrim, -0.2);
  }

  return {
    background: toHex(background),
    text: readableOn(background),
    accent: toHex(accent),
    accentText: readableOn(accent),
    scrim: toHex(scrim),
  };
}
