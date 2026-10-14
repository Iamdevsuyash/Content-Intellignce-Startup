/**
 * Draws the facts strip (see `footer.ts`) as one image the composer places under the post. Text is
 * typeset by sharp/Pango, which shapes Hindi correctly and falls back to the system font when the
 * brand font cannot be loaded: a mandatory strip is never dropped because a font is missing.
 */
import "server-only";
import sharp, { type OverlayOptions } from "sharp";
import type { PostPalette } from "./colors";
import type { FooterContent } from "./footer";
import { complexScriptFamily, loadFontFile, type FontWeight } from "./fonts";
import { renderShapedText } from "./shaped-text";

const PAD_X = 72;
const PAD_Y = 26;
const LINE_GAP = 6;
const ACCENT = 5;
const MARK_SIZE = 22;
const MARK_PAD = { x: 16, y: 8 };
const MARK_GAP = 28;
const MIN_HEIGHT = 92;

export interface RenderedFooter {
  png: Buffer;
  width: number;
  height: number;
}

export async function renderFooter(content: FooterContent, opts: { width: number; palette: PostPalette; bodyFont: string }): Promise<RenderedFooter> {
  const { width, palette } = opts;
  const all = [...content.lines.map((l) => l.text), content.mark ?? ""].join(" ");
  const family = complexScriptFamily(all) ?? opts.bodyFont;
  const file = async (weight: FontWeight) => (await loadFontFile(family, weight)) ?? undefined;
  const [regular, bold] = await Promise.all([file(400), file(700)]);
  const font = (weight: FontWeight) => ({ family: regular || bold ? family : "sans", weight, fontFile: weight === 700 ? bold : regular });

  // The mark sits at the right; the lines take the remaining width.
  const mark = content.mark
    ? await renderShapedText({ ...font(700), text: content.mark, fontSize: MARK_SIZE, lineHeight: 1, width: 420, align: "left", color: palette.text })
    : null;
  const pill = mark ? { width: mark.width + 2 * MARK_PAD.x, height: mark.height + 2 * MARK_PAD.y } : null;
  const full = width - 2 * PAD_X;

  const lines = await Promise.all(content.lines.map((l) => renderShapedText({ ...font(l.weight), text: l.text, fontSize: l.size, lineHeight: 1, width: full, align: "left", color: palette.text })));
  const textHeight = lines.reduce((h, l) => h + l.height, 0) + LINE_GAP * Math.max(0, lines.length - 1);
  // The mark shares the last line's row when it fits beside it; otherwise it gets its own row, right-aligned.
  const last = lines.at(-1);
  const inline = Boolean(pill && last && last.width + MARK_GAP + pill.width <= full);
  const contentHeight = inline ? Math.max(textHeight, pill!.height + (textHeight - last!.height) + 0) : textHeight + (pill ? (lines.length ? LINE_GAP : 0) + pill.height : 0);
  const height = Math.max(MIN_HEIGHT, ACCENT + 2 * PAD_Y + contentHeight);

  const layers: OverlayOptions[] = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${ACCENT}"><rect width="${width}" height="${ACCENT}" fill="${palette.accent}"/></svg>`), left: 0, top: 0 }];
  let y = ACCENT + Math.round((height - ACCENT - contentHeight) / 2);
  let lastTop = y;
  for (const l of lines) {
    lastTop = y;
    layers.push({ input: l.png, left: PAD_X, top: y });
    y += l.height + LINE_GAP;
  }
  if (mark && pill) {
    const left = width - PAD_X - pill.width;
    // Inline: centred on the last line. Own row: just below the lines.
    const top = inline ? lastTop + Math.round(((last?.height ?? pill.height) - pill.height) / 2) : y;
    layers.push({
      input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${pill.width}" height="${pill.height}"><rect x="1" y="1" width="${pill.width - 2}" height="${pill.height - 2}" rx="${Math.round(pill.height / 2)}" fill="none" stroke="${palette.text}" stroke-opacity="0.6" stroke-width="2"/></svg>`),
      left,
      top,
    });
    layers.push({ input: mark.png, left: left + MARK_PAD.x, top: top + MARK_PAD.y });
  }

  const png = await sharp({ create: { width, height, channels: 4, background: palette.background } }).composite(layers).png().toBuffer();
  return { png, width, height };
}
