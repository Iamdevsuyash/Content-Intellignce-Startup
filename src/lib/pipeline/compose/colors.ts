/** Colour helpers for the composer and quality check (WCAG relative luminance / contrast). */

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(hex: string): string | null {
  const m = HEX.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

function channels(hex: string): [number, number, number] {
  const h = normalizeHex(hex) ?? "#000000";
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

/** Whichever of near-white / near-black reads better on `bg`. */
export function readableOn(bg: string): string {
  return contrastRatio(bg, "#ffffff") >= contrastRatio(bg, "#111111") ? "#ffffff" : "#111111";
}

/** Mix towards black (amount < 0) or white (amount > 0), amount in [-1, 1]. */
export function shade(hex: string, amount: number): string {
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  return `#${channels(hex)
    .map((c) => Math.round(c + (target - c) * t).toString(16).padStart(2, "0"))
    .join("")}`;
}

export function withAlpha(hex: string, alpha: number): string {
  const [r, g, b] = channels(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export interface BrandPalette {
  primary: string;
  secondary: string;
  /** CTA button colour: the secondary brand colour when it contrasts with its text, else a shade of primary. */
  accent: string;
}

const DEFAULT_PRIMARY = "#1f3a5f";
const DEFAULT_SECONDARY = "#f4b942";

export function brandPalette(colors: string[]): BrandPalette {
  const valid = colors.map(normalizeHex).filter((c): c is string => !!c);
  const primary = valid[0] ?? DEFAULT_PRIMARY;
  const secondary = valid.find((c) => c !== primary && contrastRatio(c, primary) >= 1.5) ?? (valid[0] ? shade(primary, luminance(primary) > 0.4 ? -0.5 : 0.6) : DEFAULT_SECONDARY);
  const others = valid.filter((c) => c !== primary);
  const accent = others.length ? others.reduce((best, c) => (saturation(c) > saturation(best) ? c : best)) : secondary;
  return { primary, secondary, accent };
}

/** Chroma in [0, 1]: how colourful a colour is (near-whites and greys score low). */
export function saturation(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => c / 255);
  return Math.max(r, g, b) - Math.min(r, g, b);
}
