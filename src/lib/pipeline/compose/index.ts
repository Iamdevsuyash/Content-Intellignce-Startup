/**
 * Composer — turns a storyboard scene, its image and the brand kit into the finished post with
 * `next/og` (Satori + Resvg). All text is typeset here, never drawn by the image model, so the
 * words are exactly the approved copy in the brand fonts.
 *
 * Readability is built in rather than hoped for: on full-bleed photos the scrim behind the text is
 * made just strong enough for WCAG AA contrast against the brightest part of the photo under the
 * text. The returned report carries the measured numbers for quality check.
 *
 * Video scenes use `mode: "overlay"`: the same layout rendered as a transparent PNG (text, scrim,
 * logo) with the scrim tuned against the scene's picture, so the renderer can move the picture
 * underneath while the typeset words stay put.
 */
import "server-only";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import type { BrandProfile } from "@/lib/types";
import type { LayoutId, Scene } from "../schemas";
import type { TrendBadge } from "../trend-style";
import { INK, PAPER, blend, contrastRatio, parseHex, scenePalette, type PostPalette, type RGB } from "./colors";
import type { FooterContent } from "./footer";
import { renderFooter } from "./footer-render";
import { renderTrendHeader } from "./header-render";
import { loadPostFonts } from "./fonts";
import { encodePost, prepareLogo, prepareSceneImage, regionColors, type PreparedImage } from "./images";
import { CTA_PADDING, LOGO_CHIP_PAD, isOnImage, planScene, type LayoutScene, type ScenePlan } from "./layout";
import { ShapedMeter } from "./shaped-text";
import { PostTemplate, type ShapedPictures } from "./templates";

/** WCAG AA for normal text; the headline is large text (3:1) but supporting copy is not. */
export const MIN_TEXT_CONTRAST = 4.5;
const SCRIM_TARGET = 4.8; // a little headroom over AA for anti-aliased edges
/** Planning passes spent measuring shaped text before the estimates are accepted. */
const MAX_MEASURE_PASSES = 16;

export interface ComposeArgs {
  scene: LayoutScene & Pick<Scene, "colorScheme">;
  canvas: { width: number; height: number };
  brand: Pick<BrandProfile, "colors" | "headingFont" | "bodyFont">;
  /** Scene image (business asset or generated background), any of PNG/JPEG/WebP. */
  image: Uint8Array | null;
  logo: Uint8Array | null;
  /** `post` (default): the finished JPEG. `overlay`: a transparent PNG without the picture. */
  mode?: "post" | "overlay";
  /** Facts strip (doctor identity, contact, AI mark) drawn under the post; the layout is planned above it. Posts only. */
  footer?: FooterContent | null;
  /** Trend strip across the top of an image post that was started from a trend; the layout is planned below it. Posts only. */
  trendBadge?: TrendBadge | null;
  /** Overlay mode, closing card: px kept free at the foot of its safe area for the facts strip a video lays over it. */
  reserveBottom?: number;
}

export interface CompositionReport {
  template: LayoutId;
  palette: PostPalette;
  /** Colour of headline/supporting text. */
  textColor: string;
  /** Contrast of the text against its background (worst case under the text on photos). */
  textContrast: number;
  /** Contrast of the CTA label on its button. */
  ctaContrast: number;
  /** Scrim opacity chosen for full-bleed, null for solid panels. */
  scrimOpacity: number | null;
  /** Estimated wrapped lines and chosen font size per text role. */
  text: { role: string; fontSize: number; lines: number }[];
  logoPlaced: boolean;
  /** What the facts strip carries (all false when there was none) and its height in px. */
  footer: { doctor: boolean; contact: boolean; aiMark: boolean; registration: boolean; heightPx: number };
  /** Whether the trend strip was drawn across the top. */
  trendHeader: boolean;
  /** Text roles typeset with the shaping engine (Indic and Arabic scripts) instead of Satori. */
  shapedRoles: string[];
  /** Brand/script font families that could not be loaded (fallback font used). */
  fontsMissing: string[];
  renderMs: number;
}

export interface ComposedPost {
  bytes: Uint8Array;
  mimeType: "image/jpeg" | "image/png";
  width: number;
  height: number;
  report: CompositionReport;
}

export async function composeScene(args: ComposeArgs): Promise<ComposedPost> {
  const started = Date.now();
  const { scene, canvas, brand } = args;
  const overlay = args.mode === "overlay";
  const allText = scene.textZones.map((z) => z.text).join(" ");

  // Scripts Satori cannot shape (Devanagari …) are typeset by sharp/Pango; the zone is then drawn
  // as a picture. Without the font file (offline) it stays with Satori, as before.
  const shaper = await ShapedMeter.create(scene.textZones.map((z) => z.text));
  const satoriText = scene.textZones
    .filter((z) => !shaper?.familyFor(z.text))
    .map((z) => z.text)
    .join(" ");
  const fontSet = await loadPostFonts(brand.headingFont, brand.bodyFont, shaper ? satoriText : allText);
  const fonts = { heading: brand.headingFont, body: brand.bodyFont };
  const palette = scenePalette(brand.colors, scene.colorScheme);
  // The facts strip takes the foot of the canvas; the design is planned in what is left above it.
  const footer = !overlay && args.footer ? await renderFooter(args.footer, { width: canvas.width, palette, bodyFont: brand.bodyFont }) : null;
  const header = !overlay && args.trendBadge ? await renderTrendHeader(args.trendBadge, { width: canvas.width, palette, bodyFont: brand.bodyFont }) : null;
  const layoutCanvas = footer || header ? { width: canvas.width, height: canvas.height - (footer?.height ?? 0) - (header?.height ?? 0) } : canvas;
  let plan = planScene(scene, layoutCanvas, fonts, Boolean(args.logo), shaper?.meter, args.reserveBottom);
  // Planning asks for sizes the meter has not measured yet; measure them and plan again.
  for (let pass = 0; shaper?.hasPending && pass < MAX_MEASURE_PASSES; pass++) {
    await shaper.fill();
    plan = planScene(scene, layoutCanvas, fonts, Boolean(args.logo), shaper.meter, args.reserveBottom);
  }
  if (shaper?.hasPending) console.warn("[sitare/compose] text measurement did not settle; layout uses estimates for part of the text");

  // An overlay only needs the picture to tune a scrim; layouts with a solid card or panel never look at it.
  const [image, logo] = await Promise.all([
    args.image && (!overlay || isOnImage(plan.template)) ? prepareSceneImage(args.image, plan.image.width, plan.image.height) : null,
    args.logo && plan.logo ? prepareLogo(args.logo, plan.logo.width - 2 * LOGO_CHIP_PAD, plan.logo.height - 2 * LOGO_CHIP_PAD) : null,
  ]);
  const textOnImage = isOnImage(plan.template) && Boolean(image);

  let overlayText = palette.text;
  let scrim: string | null = null;
  let scrimOpacity: number | null = null;
  let textContrast = contrastRatio(parseHex(palette.text)!, parseHex(palette.background)!);

  if (textOnImage && image) {
    const tuned = await tuneScrim(plan, palette, scene.colorScheme, image.buffer);
    ({ overlayText, scrim, scrimOpacity, textContrast } = tuned);
  }

  const shaped = shaper ? await renderShapedZones(shaper, plan, { palette, overlayText }) : {};
  const scriptFamilies = fontSet.fonts.map((f) => f.name).filter((n) => n.startsWith("Noto Sans ") && n !== "Noto Sans");
  const family = (primary: string) => [primary, ...scriptFamilies].join(", ");

  const response = new ImageResponse(
    PostTemplate({
      plan,
      palette,
      overlayText,
      scrim,
      image: image && !overlay ? { src: image.src, width: image.width, height: image.height } : null,
      logo: logo as PreparedImage | null,
      fonts: { heading: family(brand.headingFont), body: family(brand.bodyFont) },
      shaped,
      transparent: overlay,
    }),
    { width: layoutCanvas.width, height: layoutCanvas.height, ...(fontSet.fonts.length ? { fonts: fontSet.fonts } : {}) },
  );
  let png = new Uint8Array(await response.arrayBuffer());
  if (footer || header) {
    const top = header?.height ?? 0;
    const base = await sharp({ create: { width: canvas.width, height: canvas.height, channels: 4, background: palette.background } })
      .composite([
        ...(header ? [{ input: header.png, left: 0, top: 0 }] : []),
        { input: Buffer.from(png), left: 0, top },
        ...(footer ? [{ input: footer.png, left: 0, top: canvas.height - footer.height }] : []),
      ])
      .png()
      .toBuffer();
    png = new Uint8Array(base);
  }
  const encoded = overlay ? { bytes: png, width: canvas.width, height: canvas.height } : await encodePost(png);

  return {
    bytes: encoded.bytes,
    mimeType: overlay ? "image/png" : "image/jpeg",
    width: encoded.width,
    height: encoded.height,
    report: {
      template: plan.template,
      palette,
      textColor: textOnImage ? overlayText : palette.text,
      textContrast: round2(textContrast),
      ctaContrast: round2(contrastRatio(parseHex(palette.accentText)!, parseHex(palette.accent)!)),
      scrimOpacity,
      text: plan.text.map((t) => ({ role: t.role, fontSize: t.fontSize, lines: t.lines })),
      logoPlaced: Boolean(logo && plan.logo),
      trendHeader: Boolean(header),
      footer: { ...(footer && args.footer ? args.footer.has : { doctor: false, contact: false, aiMark: false, registration: false }), heightPx: footer?.height ?? 0 },
      shapedRoles: Object.keys(shaped),
      fontsMissing: fontSet.missing,
      renderMs: Date.now() - started,
    },
  };
}

/** Draws every shaped zone of the plan in the colour and alignment its Satori counterpart would use. */
async function renderShapedZones(shaper: ShapedMeter, plan: ScenePlan, colors: { palette: PostPalette; overlayText: string }): Promise<ShapedPictures> {
  const onImage = isOnImage(plan.template);
  const text = onImage ? colors.overlayText : colors.palette.text;
  const align = plan.template === "framed" ? "center" : plan.align;
  const out: ShapedPictures = {};
  await Promise.all(
    plan.text.map(async (t) => {
      if (!t.shaped) return;
      const cta = t.role === "cta";
      const width = cta ? plan.textBlock.width - 2 * CTA_PADDING.x : plan.textBlock.width;
      const img = await shaper.render(t, t.fontSize, width, t.lineHeight, {
        align: cta ? "center" : align,
        color: cta ? colors.palette.accentText : text,
        opacity: t.role === "supporting" ? 0.92 : undefined,
      });
      if (img) out[t.role] = { src: `data:image/png;base64,${img.png.toString("base64")}`, width: img.width, height: img.height };
    }),
  );
  return out;
}

/**
 * Pick text colour and the weakest scrim that keeps text readable over the photo. Light schemes
 * use dark text on a pale scrim; others use white text on a dark brand-tinted scrim. Contrast is
 * checked against the brightest (or darkest) tenth of the area under the text, not its average.
 */
async function tuneScrim(plan: ScenePlan, palette: PostPalette, scheme: Scene["colorScheme"], image: Buffer) {
  const lightScheme = scheme === "light";
  const text = lightScheme ? INK : PAPER;
  const textRgb = parseHex(text)!;
  const scrimRgb: RGB = lightScheme ? parseHex(palette.background)! : parseHex(palette.scrim)!;

  const region = { left: plan.textBlock.left - 24, top: plan.textBlock.top - 24, width: plan.textBlock.width + 48, height: plan.textBlock.height + 48 };
  const colors = await regionColors(image, region);
  const worst = lightScheme ? colors.darkest : colors.brightest;

  let opacity = 0.9;
  for (let a = 0.3; a <= 0.9001; a += 0.05) {
    if (contrastRatio(textRgb, blend(scrimRgb, worst, a)) >= SCRIM_TARGET) {
      opacity = Math.round(a * 100) / 100;
      break;
    }
  }

  const rgba = (a: number) => `rgba(${scrimRgb.map(Math.round).join(",")},${a})`;
  const H = plan.height;
  const fade = 300; // px over which the scrim fades in
  let scrim: string;
  if (plan.textPosition === "center") {
    scrim = `linear-gradient(180deg, ${rgba(opacity * 0.85)} 0%, ${rgba(opacity)} 50%, ${rgba(opacity * 0.85)} 100%)`;
  } else if (plan.textPosition === "top") {
    const solidUntil = pct(region.top + region.height, H);
    scrim = `linear-gradient(180deg, ${rgba(opacity)} 0%, ${rgba(opacity)} ${solidUntil}%, ${rgba(0)} ${Math.min(100, solidUntil + pct(fade, H))}%)`;
  } else if (plan.template === "reel") {
    // Video text sits above the platform's caption area: a band that fades out below the text
    // instead of a solid block down to the bottom edge.
    const solidFrom = pct(region.top, H);
    const solidUntil = pct(region.top + region.height, H);
    scrim = `linear-gradient(180deg, ${rgba(0)} ${Math.max(0, solidFrom - pct(fade, H))}%, ${rgba(opacity)} ${solidFrom}%, ${rgba(opacity)} ${solidUntil}%, ${rgba(0)} ${Math.min(100, solidUntil + pct(fade, H))}%)`;
  } else {
    const solidFrom = pct(region.top, H);
    scrim = `linear-gradient(180deg, ${rgba(0)} ${Math.max(0, solidFrom - pct(fade, H))}%, ${rgba(opacity)} ${solidFrom}%, ${rgba(opacity)} 100%)`;
  }

  return { overlayText: text, scrim, scrimOpacity: opacity, textContrast: contrastRatio(textRgb, blend(scrimRgb, worst, opacity)) };
}

function pct(px: number, total: number) {
  return Math.round(Math.max(0, Math.min(total, px)) / total * 1000) / 10;
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export { scenePalette, contrastRatio, parseHex } from "./colors";
export { planScene, estimateLines, fitFontSize } from "./layout";
