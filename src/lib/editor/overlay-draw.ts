/**
 * Draws a hook or follow-up card (see `templates.ts`) as one frame-sized transparent PNG that the ffmpeg
 * renderer lays over the footage. Text is typeset by sharp/Pango, which shapes Hindi correctly and falls
 * back to the system font when a brand font cannot be loaded, so a card is never dropped for a missing
 * font. The panel is a dark tint of the brand colour so the words read over any footage. Server-only.
 */
import "server-only";
import sharp, { type OverlayOptions } from "sharp";
import { scenePalette } from "@/lib/pipeline/compose/colors";
import { complexScriptFamily, loadFontFile, type FontWeight } from "@/lib/pipeline/compose/fonts";
import { renderShapedText, type ShapedImage } from "@/lib/pipeline/compose/shaped-text";
import { VIDEO_SIZE } from "@/lib/pipeline/schemas";
import type { BrandProfile } from "@/lib/types";
import type { TimelineImage } from "@/lib/video";
import type { CardText } from "./templates";
import type { OverlayKind } from "./types";

/** Platform buttons and captions cover the top and bottom of a reel; cards stay clear of them. */
const MARGIN_X = 72;
const PANEL_PAD = { x: 48, y: 40 };
const ACCENT_W = 14;
const GAP = 14;
const HOOK_TOP = 300;
/** Distance from the frame's foot to the follow-up panel's lower edge. */
const FOLLOWUP_BOTTOM = 460;
const SIZES = { headline: 76, sub: 44, tag: 34 } as const;
/** Longest unbroken word (a handle, a long name) the headline size fits on one line; longer ones shrink the line. */
const FIT_WORD_CHARS = 15;
const MIN_HEADLINE = 48;
const PANEL_ALPHA = 0.86;

type Role = keyof typeof SIZES;

async function fontFor(text: string, family: string, weight: FontWeight) {
  const script = complexScriptFamily(text);
  const name = script ?? family;
  const file = await loadFontFile(name, weight);
  return { family: file ? name : "sans", weight, fontFile: file ?? undefined };
}

/** The headline's size: full size unless one word is too long to fit the panel, then smaller so it is not broken mid-word. */
export function headlineSize(text: string): number {
  const longest = Math.max(1, ...text.split(/\s+/).map((w) => [...w].length));
  return Math.max(MIN_HEADLINE, Math.min(SIZES.headline, Math.floor((SIZES.headline * FIT_WORD_CHARS) / longest)));
}

async function line(text: string, role: Role, brand: Pick<BrandProfile, "headingFont" | "bodyFont">, color: string, width: number, opacity?: number): Promise<ShapedImage> {
  const family = role === "headline" ? brand.headingFont : brand.bodyFont;
  const font = await fontFor(text, family, role === "sub" ? 400 : 700);
  const fontSize = role === "headline" ? headlineSize(text) : SIZES[role];
  return renderShapedText({ ...font, text, fontSize, lineHeight: 1, width, align: "left", color, opacity });
}

export async function drawOverlayCard(card: CardText, kind: OverlayKind, brand: Pick<BrandProfile, "colors" | "headingFont" | "bodyFont">): Promise<TimelineImage> {
  const { width: W, height: H } = VIDEO_SIZE;
  const palette = scenePalette(brand.colors, "dark");
  const panelW = W - 2 * MARGIN_X;
  const textW = panelW - ACCENT_W - 2 * PANEL_PAD.x;

  const parts: ShapedImage[] = [];
  if (kind === "followup" && card.tag) parts.push(await line(card.tag, "tag", brand, palette.accent, textW));
  parts.push(await line(card.headline, "headline", brand, palette.text, textW));
  if (card.sub) parts.push(await line(card.sub, "sub", brand, palette.text, textW, 0.92));
  if (kind === "hook" && card.tag) parts.push(await line(card.tag, "tag", brand, palette.accent, textW));

  const contentH = parts.reduce((h, p) => h + p.height, 0) + GAP * (parts.length - 1);
  const panelH = contentH + 2 * PANEL_PAD.y;
  const top = kind === "hook" ? HOOK_TOP : H - FOLLOWUP_BOTTOM - panelH;

  const panel = `<svg xmlns="http://www.w3.org/2000/svg" width="${panelW}" height="${panelH}"><rect width="${panelW}" height="${panelH}" rx="28" fill="${palette.background}" fill-opacity="${PANEL_ALPHA}"/><rect width="${ACCENT_W}" height="${panelH}" rx="7" fill="${palette.accent}"/></svg>`;
  const layers: OverlayOptions[] = [{ input: Buffer.from(panel), left: MARGIN_X, top }];
  let y = top + PANEL_PAD.y;
  for (const p of parts) {
    layers.push({ input: p.png, left: MARGIN_X + ACCENT_W + PANEL_PAD.x, top: y });
    y += p.height + GAP;
  }

  const png = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .png()
    .toBuffer();
  return { bytes: new Uint8Array(png), mimeType: "image/png", width: W, height: H };
}

const MEME = { top: HOOK_TOP, padX: 44, padY: 30, fontSize: 60, lineHeight: 1.12, ink: "#111111", paper: "#ffffff" } as const;

/**
 * A meme caption in the common reel-meme layout: black bold words on a white strip across the upper
 * part of the frame, drawn by us (no borrowed picture). The strip is opaque so the words read over any
 * footage. Server-only, like `drawOverlayCard`.
 */
export async function drawMemeCard(text: string, brand: Pick<BrandProfile, "headingFont">): Promise<TimelineImage> {
  const { width: W, height: H } = VIDEO_SIZE;
  const stripW = W - 2 * MARGIN_X;
  const textW = stripW - 2 * MEME.padX;
  const font = await fontFor(text, brand.headingFont, 700);
  const words = await renderShapedText({ ...font, text, fontSize: MEME.fontSize, lineHeight: MEME.lineHeight, width: textW, align: "center", color: MEME.ink });
  const stripH = words.height + 2 * MEME.padY;
  const strip = `<svg xmlns="http://www.w3.org/2000/svg" width="${stripW}" height="${stripH}"><rect width="${stripW}" height="${stripH}" rx="22" fill="${MEME.paper}"/></svg>`;
  const png = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([
      { input: Buffer.from(strip), left: MARGIN_X, top: MEME.top },
      { input: words.png, left: MARGIN_X + MEME.padX, top: MEME.top + MEME.padY },
    ])
    .png()
    .toBuffer();
  return { bytes: new Uint8Array(png), mimeType: "image/png", width: W, height: H };
}
