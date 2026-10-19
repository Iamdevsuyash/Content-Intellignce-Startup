/**
 * Draws the trend header strip: a band across the top of an image post that names the trend the
 * post is about ("TRENDING NOW  ·  Diwali"), so the post reads as trend-related at a glance. Built
 * like the facts strip under the post: typeset by sharp/Pango (shapes Hindi, falls back to the
 * system font) and placed by the composer, which plans the design in the canvas left below it.
 */
import "server-only";
import sharp from "sharp";
import type { TrendBadge } from "../trend-style";
import type { PostPalette } from "./colors";
import { footerFont, type RenderedFooter } from "./footer-render";
import { renderShapedText } from "./shaped-text";

const PAD_X = 72;
const HEIGHT = 96;
const KICKER_SIZE = 22;
const NAME_SIZE = 40;
const CHIP_PAD = { x: 20, y: 9 };
const GAP = 22;

/** Height of the strip; the composer reserves it before planning the layout. */
export const TREND_HEADER_HEIGHT = HEIGHT;

export async function renderTrendHeader(badge: TrendBadge, opts: { width: number; palette: PostPalette; bodyFont: string }): Promise<RenderedFooter> {
  const { width, palette } = opts;
  const kickerText = badge.kicker.toUpperCase();
  const font = await footerFont(`${kickerText} ${badge.name}`, opts.bodyFont);

  const kicker = await renderShapedText({ ...font(700), text: kickerText, fontSize: KICKER_SIZE, lineHeight: 1, width: 520, align: "left", color: palette.accentText });
  const chipW = kicker.width + 2 * CHIP_PAD.x;
  const chipH = kicker.height + 2 * CHIP_PAD.y;
  const nameWidth = width - 2 * PAD_X - chipW - GAP;
  const name = await renderShapedText({ ...font(700), text: badge.name, fontSize: NAME_SIZE, lineHeight: 1, width: nameWidth, align: "left", color: palette.accentText });

  // The chip is an outlined pill on the accent band; the name sits to its right, vertically centred.
  const chip = `<svg xmlns="http://www.w3.org/2000/svg" width="${chipW}" height="${chipH}"><rect x="1.5" y="1.5" width="${chipW - 3}" height="${chipH - 3}" rx="${Math.round(chipH / 2)}" fill="none" stroke="${palette.accentText}" stroke-width="3"/></svg>`;
  const centre = (h: number) => Math.round((HEIGHT - h) / 2);
  const png = await sharp({ create: { width, height: HEIGHT, channels: 4, background: palette.accent } })
    .composite([
      { input: Buffer.from(chip), left: PAD_X, top: centre(chipH) },
      { input: kicker.png, left: PAD_X + CHIP_PAD.x, top: centre(chipH) + CHIP_PAD.y },
      { input: name.png, left: PAD_X + chipW + GAP, top: centre(name.height) },
    ])
    .png()
    .toBuffer();
  return { png, width, height: HEIGHT };
}
