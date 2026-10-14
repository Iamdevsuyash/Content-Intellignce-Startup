/**
 * Turns a business's brand colours into the app's colour tokens, so the whole workspace (buttons,
 * active navigation, focus rings, charts, even the greys) takes on the business's own colour.
 * The result is a stylesheet that overrides the defaults in `globals.css` for light and dark mode.
 *
 * Only the primary colour decides the hue; it is nudged in lightness until text on it (and it as
 * text on the page) stays readable, so a pale yellow or near-black brand colour still produces a
 * usable interface. Every value comes from numbers, never from the stored string, so a malformed
 * colour cannot reach the stylesheet.
 */
import { contrast, css, hexToOklch, isHexColor, type Oklch } from "./color";

export type ThemeMode = "light" | "dark";

export const THEME_COOKIE = "sitare-theme";

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === "light" || value === "dark";
}

const WHITE: Oklch = { l: 1, c: 0, h: 0 };
const LIGHT_PAGE: Oklch = { l: 0.985, c: 0, h: 0 };
const MIN_TEXT_CONTRAST = 4.5;

/** Stored colours that are usable, in order (primary first). */
export function validColors(colors: readonly string[]): string[] {
  return colors.filter(isHexColor);
}

/** The colour as the interface's primary: readable as text on the page and as a button under its label. */
export function fitPrimary(base: Oklch, mode: ThemeMode): Oklch {
  const c = Math.min(base.c, 0.2);
  if (mode === "dark") return { l: Math.min(0.82, Math.max(0.66, base.l)), c: c * 0.92, h: base.h };
  let l = Math.min(0.58, base.l);
  while (l > 0.3 && contrast({ l, c, h: base.h }, LIGHT_PAGE) < MIN_TEXT_CONTRAST) l -= 0.01;
  return { l, c, h: base.h };
}

/** Whichever of white or near-black reads better on `bg`. */
export function readableOn(bg: Oklch): Oklch {
  const dark: Oklch = { l: 0.15, c: 0.02, h: bg.h };
  return contrast(bg, WHITE) >= contrast(bg, dark) ? { l: 0.99, c: 0, h: 0 } : dark;
}

/** Colour tokens for one mode, keyed by CSS variable name (without `--`). */
export function brandTokens(colors: readonly string[], mode: ThemeMode): Record<string, string> {
  const [primaryHex, , accentHex] = validColors(colors);
  const base = primaryHex ? hexToOklch(primaryHex) : null;
  if (!base) return {};

  const primary = fitPrimary(base, mode);
  const onPrimary = readableOn(primary);
  const hue = base.h;
  // A grey or black brand colour must not tint the page; a strong colour tints it a little.
  const tint = base.c < 0.02 ? 0.004 : 1;
  const n = (l: number, c: number): Oklch => ({ l, c: c * tint, h: hue });
  const light = mode === "light";

  const tokens: Record<string, Oklch> = light
    ? {
        background: n(0.985, 0.006),
        foreground: n(0.2, 0.02),
        card: { l: 1, c: 0, h: 0 },
        "card-foreground": n(0.2, 0.02),
        popover: { l: 1, c: 0, h: 0 },
        "popover-foreground": n(0.2, 0.02),
        secondary: n(0.955, 0.01),
        "secondary-foreground": n(0.27, 0.025),
        muted: n(0.955, 0.01),
        "muted-foreground": n(0.5, 0.025),
        accent: { l: 0.94, c: Math.min(0.035, primary.c * 0.3), h: hue },
        "accent-foreground": { l: 0.3, c: Math.min(0.07, primary.c * 0.5), h: hue },
        border: n(0.9, 0.012),
        input: n(0.9, 0.012),
        surface: n(0.975, 0.008),
        "surface-raised": { l: 1, c: 0, h: 0 },
        sidebar: n(0.975, 0.01),
        "sidebar-foreground": n(0.2, 0.02),
        "sidebar-accent": { l: 0.94, c: Math.min(0.04, primary.c * 0.32), h: hue },
        "sidebar-accent-foreground": { l: 0.3, c: Math.min(0.07, primary.c * 0.5), h: hue },
        "sidebar-border": n(0.9, 0.012),
      }
    : {
        background: n(0.16, 0.014),
        foreground: n(0.96, 0.006),
        card: n(0.195, 0.016),
        "card-foreground": n(0.96, 0.006),
        popover: n(0.21, 0.016),
        "popover-foreground": n(0.96, 0.006),
        secondary: n(0.25, 0.018),
        "secondary-foreground": n(0.93, 0.006),
        muted: n(0.25, 0.018),
        "muted-foreground": n(0.67, 0.02),
        accent: { l: 0.28, c: Math.min(0.05, primary.c * 0.3), h: hue },
        "accent-foreground": n(0.95, 0.012),
        surface: n(0.175, 0.015),
        "surface-raised": n(0.225, 0.017),
        sidebar: n(0.14, 0.014),
        "sidebar-foreground": n(0.9, 0.006),
        "sidebar-accent": { l: 0.23, c: Math.min(0.045, primary.c * 0.28), h: hue },
        "sidebar-accent-foreground": n(0.96, 0.012),
      };

  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(tokens)) out[name] = css(value);
  for (const name of ["primary", "sidebar-primary", "ring", "sidebar-ring", "chart-1"]) out[name] = css(primary);
  for (const name of ["primary-foreground", "sidebar-primary-foreground"]) out[name] = css(onPrimary);

  // Dark borders stay the defaults' neutral translucent white. Restated here because the light
  // value above would otherwise win in dark mode (`:root:root` outranks the `.dark` defaults).
  if (!light) {
    out.border = "oklch(1 0 0 / 9%)";
    out["sidebar-border"] = "oklch(1 0 0 / 8%)";
    out.input = "oklch(1 0 0 / 12%)";
  }
  const accent = accentHex ? hexToOklch(accentHex) : null;
  if (accent) out["chart-2"] = css(fitPrimary(accent, mode));
  return out;
}

const declarations = (tokens: Record<string, string>) =>
  Object.entries(tokens)
    .map(([name, value]) => `--${name}:${value};`)
    .join("");

/**
 * The override stylesheet, or "" when the business has no usable colour. `:root:root` outranks the
 * defaults in `globals.css` wherever the stylesheet is placed; `:root.dark` outranks it in turn.
 */
export function brandThemeCss(colors: readonly string[]): string {
  const light = brandTokens(colors, "light");
  if (Object.keys(light).length === 0) return "";
  return `:root:root{${declarations(light)}}:root.dark{${declarations(brandTokens(colors, "dark"))}}`;
}
