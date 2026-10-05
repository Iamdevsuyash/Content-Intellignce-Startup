export type ImageMimeType = "image/png" | "image/jpeg" | "image/webp";

export interface ImageInfo {
  mimeType: ImageMimeType;
  width: number;
  height: number;
}

/**
 * Detects the image format from its magic bytes (never from the client-supplied type) and reads
 * the pixel dimensions from the header. Returns null for anything that is not a well-formed PNG,
 * JPEG or WebP. Avoids a native dependency such as sharp.
 */
export function readImageInfo(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 16) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number, length: number) => String.fromCharCode(...bytes.subarray(offset, offset + length));

  // PNG: 8-byte signature, then the IHDR chunk holds width/height.
  if (view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    if (bytes.length < 24 || ascii(12, 4) !== "IHDR") return null;
    return dims("image/png", view.getUint32(16), view.getUint32(20));
  }

  // JPEG: walk the marker segments until a start-of-frame marker.
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) return null;
      const marker = bytes[i + 1];
      if (marker === 0xff) {
        i += 1; // fill byte
        continue;
      }
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
        i += 2; // standalone markers carry no length
        continue;
      }
      const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isStartOfFrame) return dims("image/jpeg", view.getUint16(i + 7), view.getUint16(i + 5));
      i += 2 + view.getUint16(i + 2);
    }
    return null;
  }

  // WebP: RIFF container with a VP8 (lossy), VP8L (lossless) or VP8X (extended) first chunk.
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP" && bytes.length >= 30) {
    const chunk = ascii(12, 4);
    if (chunk === "VP8 ") return dims("image/webp", view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
    if (chunk === "VP8L") {
      const b = bytes.subarray(21, 25);
      return dims("image/webp", 1 + (((b[1] & 0x3f) << 8) | b[0]), 1 + (((b[3] & 0x0f) << 10) | (b[2] << 2) | ((b[1] & 0xc0) >> 6)));
    }
    if (chunk === "VP8X") {
      const u24 = (o: number) => bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16);
      return dims("image/webp", 1 + u24(24), 1 + u24(27));
    }
  }

  return null;
}

function dims(mimeType: ImageMimeType, width: number, height: number): ImageInfo | null {
  return width > 0 && height > 0 ? { mimeType, width, height } : null;
}
