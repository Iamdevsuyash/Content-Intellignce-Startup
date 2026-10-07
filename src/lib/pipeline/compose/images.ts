/**
 * Raster work around the composer, done with sharp: Satori embeds only PNG/JPEG (not WebP),
 * ignores EXIF orientation and would inline full-size photos. Everything is normalised here first.
 */
import "server-only";
import sharp from "sharp";
import type { RGB } from "./colors";

export interface PreparedImage {
  /** `data:` URI ready for an `<img>` in a Satori template. */
  src: string;
  width: number;
  height: number;
}

export interface Region {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Upright, cover-cropped to exactly `width`×`height`, keeping the most interesting part (sharp's attention strategy). */
export async function prepareSceneImage(bytes: Uint8Array, width: number, height: number): Promise<PreparedImage & { buffer: Buffer }> {
  const buffer = await sharp(bytes)
    .rotate()
    .resize(width, height, { fit: "cover", position: sharp.strategy.attention })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
  return { src: `data:image/jpeg;base64,${buffer.toString("base64")}`, width, height, buffer };
}

/** Upright logo scaled to fit inside the box, transparency kept. */
export async function prepareLogo(bytes: Uint8Array, maxWidth: number, maxHeight: number): Promise<PreparedImage> {
  const { data, info } = await sharp(bytes)
    .rotate()
    .resize(maxWidth, maxHeight, { fit: "inside", withoutEnlargement: false })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { src: `data:image/png;base64,${data.toString("base64")}`, width: info.width, height: info.height };
}

/**
 * Mean colour of a region, plus the mean of its brightest/darkest areas (the region is downsampled
 * to a coarse grid first, so one bright window or white shirt shows up as its own cell).
 */
export async function regionColors(image: Buffer, region: Region): Promise<{ mean: RGB; brightest: RGB; darkest: RGB }> {
  const meta = await sharp(image).metadata();
  const left = clamp(Math.round(region.left), 0, (meta.width ?? 1) - 1);
  const top = clamp(Math.round(region.top), 0, (meta.height ?? 1) - 1);
  const width = clamp(Math.round(region.width), 1, (meta.width ?? 1) - left);
  const height = clamp(Math.round(region.height), 1, (meta.height ?? 1) - top);

  const { data, info } = await sharp(image)
    .extract({ left, top, width, height })
    .resize(12, 6, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const cells: RGB[] = [];
  for (let i = 0; i < info.width * info.height; i++) cells.push([data[i * 3], data[i * 3 + 1], data[i * 3 + 2]]);
  const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const sorted = [...cells].sort((a, b) => lum(a) - lum(b));
  const avg = (cs: RGB[]) => [0, 1, 2].map((k) => cs.reduce((s, c) => s + c[k], 0) / cs.length) as RGB;
  const tenth = Math.max(1, Math.round(cells.length / 10));
  return { mean: avg(cells), brightest: avg(sorted.slice(-tenth)), darkest: avg(sorted.slice(0, tenth)) };
}

/** Final post as a high-quality JPEG (Instagram re-encodes PNGs anyway and photos compress far better). */
export async function encodePost(png: Uint8Array): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const { data, info } = await sharp(png).jpeg({ quality: 92, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(data), width: info.width, height: info.height };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * A video scene's picture: upright, cover-cropped to the frame's aspect ratio like
 * `prepareSceneImage`, but `scale`× larger so the renderer's slow zoom and pan stay sharp and
 * smooth (moving a crop window over too few pixels shimmers).
 */
export async function prepareMotionBackground(bytes: Uint8Array, width: number, height: number, scale: number): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const data = await sharp(bytes)
    .rotate()
    .resize(w, h, { fit: "cover", position: sharp.strategy.attention, kernel: "lanczos3" })
    // Baseline JPEG: ffmpeg's decoder rejects mozjpeg's progressive scans at this size.
    .jpeg({ quality: 88, progressive: false })
    .toBuffer();
  return { bytes: new Uint8Array(data), width: w, height: h };
}

/** A soft vertical gradient between two colours, as a JPEG (the video's closing card backdrop). */
export async function gradientBackdrop(from: string, to: string, width: number, height: number): Promise<Uint8Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="${width}" height="${height}" fill="url(#g)"/></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer());
}
