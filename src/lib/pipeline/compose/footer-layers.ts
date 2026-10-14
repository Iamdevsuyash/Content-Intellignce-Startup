/**
 * The facts strip for a video (see `footer.ts` for what it says and why): two frame-sized transparent
 * PNGs that ride in the provider-neutral `VideoTimeline` as layers above the scenes, so every
 * renderer draws them the same way.
 *
 *  - the AI mark, a small filled pill in the top margin (outside the text area), for the whole video;
 *  - the identity and contact strip (doctor, qualification, registration number, phone), at the foot of
 *    the closing card's safe area, for as long as the card is on screen.
 *
 * Both reuse the post's pieces (`buildFooter` content, `renderFooter`, `renderMarkPill`), so Hindi is
 * typeset by sharp/Pango exactly as on a post. The closing card is planned above the strip
 * (`reserveBottom`), so the strip never covers the card's text.
 */
import "server-only";
import sharp from "sharp";
import type { BrandProfile } from "@/lib/types";
import type { TimelineImage } from "@/lib/video/types";
import { scenePalette } from "./colors";
import type { FooterContent } from "./footer";
import { renderFooter, renderMarkPill } from "./footer-render";
import { REEL_SAFE_AREA } from "./layout";
import type { Scene } from "../schemas";

/** Space between the closing card's text and the strip under it, px. */
const STRIP_GAP = 24;
/** Space between the AI mark and the top of the text area, px. */
const MARK_GAP = 16;
/** Right margin of the strip: clears the platform's like/comment/share buttons. */
const STRIP_PAD_RIGHT = REEL_SAFE_AREA.right;

export interface VideoFacts {
  /** The AI-generated mark, frame-sized; null when it is not required. */
  mark: TimelineImage | null;
  /** The identity and contact strip, frame-sized; null when there is nothing to show. */
  strip: (TimelineImage & { heightPx: number }) | null;
  /** Px the closing card must keep free at the foot of its safe area for the strip (0 without one). */
  reserveBottom: number;
  /** What the layers carry, for the composition report and quality check. */
  has: FooterContent["has"];
}

/** A transparent frame with `piece` placed on it. */
async function onFrame(piece: Buffer, canvas: { width: number; height: number }, at: { left: number; top: number }): Promise<TimelineImage> {
  const bytes = await sharp({ create: { ...canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: piece, ...at }])
    .png()
    .toBuffer();
  return { bytes: new Uint8Array(bytes), mimeType: "image/png", ...canvas };
}

export async function renderVideoFacts(
  content: FooterContent,
  opts: { canvas: { width: number; height: number }; brand: Pick<BrandProfile, "colors" | "bodyFont">; /** Colour scheme of the closing card the strip sits on. */ cardScheme: Scene["colorScheme"] },
): Promise<VideoFacts> {
  const { canvas, brand } = opts;
  const safe = REEL_SAFE_AREA;

  // The mark sits over any picture, so it is backed with a dark brand-tinted fill.
  const markPill = content.mark ? await renderMarkPill(content.mark, { palette: scenePalette(brand.colors, "dark"), bodyFont: brand.bodyFont, filled: true }) : null;
  const mark = markPill ? await onFrame(markPill.png, canvas, { left: safe.left, top: Math.max(0, safe.top - MARK_GAP - markPill.height) }) : null;

  // The lines go on the closing card, whose own gradient is behind them: no background of their own.
  const stripContent = { ...content, mark: null };
  const strip = stripContent.lines.length
    ? await renderFooter(stripContent, { width: canvas.width, palette: scenePalette(brand.colors, opts.cardScheme), bodyFont: brand.bodyFont, transparent: true, padRight: STRIP_PAD_RIGHT })
    : null;
  const stripLayer = strip ? { ...(await onFrame(strip.png, canvas, { left: 0, top: canvas.height - safe.bottom - strip.height })), heightPx: strip.height } : null;

  return { mark, strip: stripLayer, reserveBottom: strip ? strip.height + STRIP_GAP : 0, has: content.has };
}
