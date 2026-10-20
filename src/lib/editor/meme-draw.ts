/**
 * Draws a meme card (see `meme-templates.ts`) as an image post: text on a brand gradient, two panels, a caption
 * over a picture, or a caption bar above one; and the same card as a part of a video (`drawMemeScene`). Colours
 * and fonts are the brand's; text is typeset by sharp/Pango like the hook and follow-up cards (`overlay-draw.ts`),
 * so Hindi is shaped correctly. The owner's pictures come in as bytes already read server-side; this file touches
 * no storage. A card on a flat colour is a PNG, one over a picture a JPEG (a photographic PNG is several MB, over
 * what a serverless response can carry). Server-only.
 */
import "server-only";
import sharp, { type OverlayOptions, type Sharp } from "sharp";
import { INK, PAPER, blend, parseHex, scenePalette, toHex } from "@/lib/pipeline/compose/colors";
import { complexScriptFamily, type FontWeight } from "@/lib/pipeline/compose/fonts";
import { renderShapedText, type ShapedImage } from "@/lib/pipeline/compose/shaped-text";
import { VIDEO_SIZE } from "@/lib/pipeline/schemas";
import type { BrandProfile } from "@/lib/types";
import type { TimelineImage } from "@/lib/video";
import { MEME_SIZES, type MemeCard, type MemeSize } from "./meme-templates";
import { fontFor } from "./overlay-draw";

type Brand = Pick<BrandProfile, "colors" | "headingFont" | "bodyFont">;
export interface MemeDrawOptions {
  size: MemeSize;
  /** The owner's pictures, in order (panel 1, panel 2, or the one background). Already checked to be images. */
  images: Uint8Array[];
  /** The background when there is no picture. */
  background: "gradient" | "solid";
}

const MARGIN = 84;
const FOOTER_H = 96;
const DIVIDER_H = 16;
const BIG = { max: 124, min: 44 };
const LABEL_SIZE = 54;

const rgb = (hex: string) => parseHex(hex) ?? [0, 0, 0];

async function shaped(text: string, brand: Brand, o: { heading?: boolean; weight?: FontWeight; size: number; width: number; color: string }): Promise<ShapedImage> {
  const font = await fontFor(text, o.heading === false ? brand.bodyFont : brand.headingFont, o.weight ?? 700);
  return renderShapedText({ ...font, text, fontSize: o.size, lineHeight: complexScriptFamily(text) ? 1.1 : 1, width: o.width, align: "center", color: o.color });
}

/** The largest size, from `max` down, at which the text wraps to no more than `maxH`; the smallest size when none does. */
async function fitted(text: string, brand: Brand, width: number, maxH: number, color: string, max = BIG.max): Promise<{ img: ShapedImage; size: number }> {
  let size = max;
  for (;;) {
    const img = await shaped(text, brand, { size, width, color });
    if (img.height <= maxH || size <= BIG.min) return { img, size };
    size = Math.max(BIG.min, Math.floor(size * 0.88));
  }
}

const svg = (w: number, h: number, body: string) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);

/** A picture covering `w`×`h`, or the brand gradient (or flat colour) when there is none. */
async function fill(w: number, h: number, image: Uint8Array | undefined, bg: { from: string; to: string }, mode: "gradient" | "solid"): Promise<Buffer> {
  if (image) return sharp(image).rotate().resize(w, h, { fit: "cover" }).png().toBuffer();
  const paint = mode === "solid" ? bg.from : "url(#g)";
  const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg.from}"/><stop offset="1" stop-color="${bg.to}"/></linearGradient></defs>`;
  return sharp(svg(w, h, `${defs}<rect width="${w}" height="${h}" fill="${paint}"/>`)).png().toBuffer();
}

/** White text with a dark outline: readable over any picture. */
async function outlined(text: string, brand: Brand, width: number, maxH: number): Promise<{ layers: (o: { left: number; top: number }) => OverlayOptions[]; width: number; height: number }> {
  const { img, size } = await fitted(text, brand, width, maxH, PAPER, 112);
  const edge = await shaped(text, brand, { size, width, color: INK });
  const r = Math.max(3, Math.round(size / 18));
  const offsets = [...Array(8)].map((_, i) => [Math.round(Math.cos((i * Math.PI) / 4) * r), Math.round(Math.sin((i * Math.PI) / 4) * r)]);
  return {
    width: img.width,
    height: img.height,
    layers: ({ left, top }) => [...offsets.map(([dx, dy]) => ({ input: edge.png, left: left + dx, top: top + dy })), { input: img.png, left, top }],
  };
}

/** The card composited onto its background, not yet encoded. */
async function memeCanvas(card: MemeCard, brand: Brand, opts: MemeDrawOptions): Promise<{ canvas: Sharp; width: number; height: number }> {
  const { width: W, height: H } = MEME_SIZES[opts.size];
  const palette = scenePalette(brand.colors, "dark");
  const bg = { from: palette.background, to: toHex(blend(rgb(palette.accent), rgb(palette.background), 0.4)) };
  const footerH = card.tag ? FOOTER_H : 0;
  const areaH = H - footerH;
  const layers: OverlayOptions[] = [];
  const centre = (img: ShapedImage) => Math.round((W - img.width) / 2);
  const scrim = (w: number, h: number, alpha: number) => svg(w, h, `<rect width="${w}" height="${h}" fill="${palette.background}" fill-opacity="${alpha}"/>`);

  if (card.layout === "stack") {
    layers.push({ input: await fill(W, areaH, opts.images[0], bg, opts.background), left: 0, top: 0 });
    if (opts.images[0]) layers.push({ input: scrim(W, areaH, 0.62), left: 0, top: 0 });
    const textW = W - 2 * MARGIN;
    const labels = await Promise.all(card.lines.map((l) => (l.role === "label" ? shaped(l.text, brand, { size: LABEL_SIZE, width: textW, color: palette.accent }) : null)));
    const gap = 36;
    const bigs = card.lines.filter((l) => l.role === "big");
    const labelH = labels.reduce((h, l) => h + (l?.height ?? 0), 0);
    const room = areaH - 2 * MARGIN - labelH - gap * (card.lines.length - 1);
    const sizes = await Promise.all(bigs.map((l) => fitted(l.text, brand, textW, room / bigs.length, palette.text).then((r) => r.size)));
    const size = Math.min(...sizes);
    const parts = await Promise.all(card.lines.map((l, i) => labels[i] ?? shaped(l.text, brand, { size, width: textW, color: palette.text })));
    let y = Math.round((areaH - parts.reduce((h, p) => h + p.height, 0) - gap * (parts.length - 1)) / 2);
    for (const p of parts) {
      layers.push({ input: p.png, left: centre(p), top: y });
      y += p.height + gap;
    }
  } else if (card.layout === "split") {
    const panelH = Math.floor((areaH - DIVIDER_H) / 2);
    const tints = [bg.from, toHex(blend(rgb(palette.accent), rgb(palette.background), 0.3))];
    for (const [i, panel] of card.panels.entries()) {
      const top = i * (panelH + DIVIDER_H);
      const image = opts.images[i];
      const flat = { from: tints[i], to: tints[i] };
      layers.push({ input: await fill(W, panelH, image, flat, "solid"), left: 0, top });
      if (image) layers.push({ input: svg(W, panelH, `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0.35" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.75"/></linearGradient></defs><rect width="${W}" height="${panelH}" fill="url(#s)"/>`), left: 0, top });
      const chip = await shaped(panel.label, brand, { size: 40, width: W - 2 * MARGIN, color: palette.accentText });
      layers.push({ input: svg(chip.width + 56, chip.height + 28, `<rect width="${chip.width + 56}" height="${chip.height + 28}" rx="${(chip.height + 28) / 2}" fill="${palette.accent}"/>`), left: 40, top: top + 36 });
      layers.push({ input: chip.png, left: 68, top: top + 50 });
      const chipH = chip.height + 28 + 36;
      const cap = (await fitted(panel.caption, brand, W - 2 * MARGIN, panelH - chipH - 60, image ? PAPER : palette.text, 96)).img;
      layers.push({ input: cap.png, left: centre(cap), top: top + chipH + Math.round((panelH - chipH - cap.height) / 2) });
    }
    layers.push({ input: svg(W, DIVIDER_H, `<rect width="${W}" height="${DIVIDER_H}" fill="${palette.accent}"/>`), left: 0, top: panelH });
    if (card.divider) {
      const t = await shaped(card.divider, brand, { size: 44, width: 200, color: palette.accentText });
      const d = Math.max(120, t.width + 48);
      layers.push({ input: svg(d, d, `<circle cx="${d / 2}" cy="${d / 2}" r="${d / 2}" fill="${palette.accent}"/>`), left: Math.round((W - d) / 2), top: panelH + Math.round(DIVIDER_H / 2 - d / 2) });
      layers.push({ input: t.png, left: centre(t), top: panelH + Math.round(DIVIDER_H / 2 - t.height / 2) });
    }
  } else if (card.layout === "top-bottom") {
    layers.push({ input: await fill(W, areaH, opts.images[0], bg, opts.background), left: 0, top: 0 });
    const width = W - 96;
    const room = Math.floor(areaH * 0.27);
    if (card.top) {
      const t = await outlined(card.top, brand, width, room);
      layers.push(...t.layers({ left: Math.round((W - t.width) / 2), top: 40 }));
    }
    if (card.bottom) {
      const b = await outlined(card.bottom, brand, width, room);
      layers.push(...b.layers({ left: Math.round((W - b.width) / 2), top: areaH - 40 - b.height }));
    }
  } else {
    const cap = (await fitted(card.caption, brand, W - 2 * MARGIN, Math.floor(areaH * 0.3), INK, 92)).img;
    const barH = cap.height + 96;
    layers.push({ input: svg(W, barH, `<rect width="${W}" height="${barH}" fill="${PAPER}"/>`), left: 0, top: 0 });
    layers.push({ input: cap.png, left: centre(cap), top: 48 });
    layers.push({ input: await fill(W, areaH - barH, opts.images[0], bg, opts.background), left: 0, top: barH });
  }

  if (card.tag) {
    const tag = await shaped(card.tag, brand, { size: 36, width: W - 2 * MARGIN, color: palette.accent });
    layers.push({ input: svg(W, FOOTER_H, `<rect width="${W}" height="${FOOTER_H}" fill="${palette.background}"/><rect width="${W}" height="6" fill="${palette.accent}"/>`), left: 0, top: areaH });
    layers.push({ input: tag.png, left: centre(tag), top: areaH + Math.round((FOOTER_H - tag.height) / 2) });
  }

  return { canvas: sharp({ create: { width: W, height: H, channels: 3, background: palette.background } }).composite(layers), width: W, height: H };
}

export async function drawMeme(card: MemeCard, brand: Brand, opts: MemeDrawOptions): Promise<TimelineImage> {
  const { canvas, width: W, height: H } = await memeCanvas(card, brand, opts);
  if (opts.images.length === 0) return { bytes: new Uint8Array(await canvas.png().toBuffer()), mimeType: "image/png", width: W, height: H };
  return { bytes: new Uint8Array(await canvas.jpeg({ quality: 90 }).toBuffer()), mimeType: "image/jpeg", width: W, height: H };
}

/** Where the card sits on the video frame: the portrait post scaled to fit between the platform's buttons, with rounded corners. */
const FRAME_CARD = { width: 920, top: 300, radius: 36 } as const;
/** How the rest of the frame is filled: the card itself blown up, blurred past reading and dimmed, so it reads as one picture. */
const BACKDROP = { blur: 90, dim: 0.55 } as const;

/**
 * The meme as a part of the video: a full 1080x1920 frame, the portrait post drawn by `drawMeme` in the middle and
 * a blurred, darker copy of it behind. Opaque, so it is a scene of its own between the clips, never laid over
 * them. A JPEG: a photographic PNG this size is several MB.
 */
export async function drawMemeScene(card: MemeCard, brand: Brand, images: Uint8Array[]): Promise<TimelineImage> {
  const { width: W, height: H } = VIDEO_SIZE;
  const { canvas, width, height } = await memeCanvas(card, brand, { size: "portrait", images, background: "gradient" });
  const flat = await canvas.png().toBuffer();
  const w = FRAME_CARD.width;
  const h = Math.round((height * w) / width);
  const mask = svg(w, h, `<rect width="${w}" height="${h}" rx="${FRAME_CARD.radius}" fill="#fff"/>`);
  // Sharp resizes before it composites, so the finished card is encoded first and then scaled.
  const rounded = await sharp(await sharp(flat).resize(w, h).toBuffer()).ensureAlpha().composite([{ input: mask, blend: "dest-in" }]).png().toBuffer();
  const backdrop = await sharp(flat).resize(W, H, { fit: "cover" }).blur(BACKDROP.blur).toBuffer();
  const jpeg = await sharp(backdrop)
    .composite([
      { input: svg(W, H, `<rect width="${W}" height="${H}" fill="#000" fill-opacity="${BACKDROP.dim}"/>`), left: 0, top: 0 },
      { input: rounded, left: Math.round((W - w) / 2), top: FRAME_CARD.top },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
  return { bytes: new Uint8Array(jpeg), mimeType: "image/jpeg", width: W, height: H };
}
