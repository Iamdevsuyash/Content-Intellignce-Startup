import { crc32, deflateSync } from "node:zlib";
import { DEFAULT_IMAGE_MODELS, type GeneratedImage, type ImageGenerationRequest, type ImageProvider } from "../types";

/**
 * Offline provider: a deterministic diagonal gradient PNG at the requested size, coloured from
 * `req.palette` (or a prompt-derived hue). Lets the whole pipeline run without any API key.
 */

const FALLBACK_HUES = [210, 160, 25, 280, 345, 45];

function parseHex(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([len, typed, crc]);
}

/** Minimal 8-bit RGB PNG encoder for the gradient. */
export function gradientPng(width: number, height: number, from: [number, number, number], to: [number, number, number]) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  const span = width + height - 2 || 1;
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter: none
    for (let x = 0; x < width; x++) {
      const t = (x + y) / span;
      const o = y * stride + 1 + x * 3;
      raw[o] = from[0] + (to[0] - from[0]) * t;
      raw[o + 1] = from[1] + (to[1] - from[1]) * t;
      raw[o + 2] = from[2] + (to[2] - from[2]) * t;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 2, 0, 0, 0], 8); // bit depth 8, colour type RGB
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", ihdr),
      chunk("IDAT", deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

export const mockImageProvider: ImageProvider = {
  name: "mock",
  async generate(req: ImageGenerationRequest): Promise<GeneratedImage> {
    const started = Date.now();
    const width = Math.max(1, Math.round(req.width));
    const height = Math.max(1, Math.round(req.height));
    const colours = (req.palette ?? []).map(parseHex).filter((c): c is [number, number, number] => c !== null);
    const hue = FALLBACK_HUES[hash(`${req.prompt}:${req.seed ?? 0}`) % FALLBACK_HUES.length];
    const from = colours[0] ?? hslToRgb(hue, 0.55, 0.35);
    const to = colours[1] ?? hslToRgb((hue + 40) % 360, 0.6, 0.65);
    return {
      bytes: gradientPng(width, height, from, to),
      mimeType: "image/png",
      width,
      height,
      provider: "mock",
      model: DEFAULT_IMAGE_MODELS.mock,
      mock: true,
      latencyMs: Date.now() - started,
      costUsd: 0,
    };
  },
};
