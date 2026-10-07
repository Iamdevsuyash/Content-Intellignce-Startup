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
import type { BrandProfile } from "@/lib/types";
import type { LayoutId, Scene } from "../schemas";
import { INK, PAPER, blend, contrastRatio, parseHex, scenePalette, type PostPalette, type RGB } from "./colors";
import { loadPostFonts } from "./fonts";
import { encodePost, prepareLogo, prepareSceneImage, regionColors, type PreparedImage } from "./images";
import { LOGO_CHIP_PAD, planScene, type LayoutScene, type ScenePlan } from "./layout";
import { PostTemplate } from "./templates";

/** WCAG AA for normal text; the headline is large text (3:1) but supporting copy is not. */
export const MIN_TEXT_CONTRAST = 4.5;
const SCRIM_TARGET = 4.8; // a little headroom over AA for anti-aliased edges

export interface ComposeArgs {
  scene: LayoutScene & Pick<Scene, "colorScheme">;
  canvas: { width: number; height: number };
  brand: Pick<BrandProfile, "colors" | "headingFont" | "bodyFont">;
  /** Scene image (business asset or generated background), any of PNG/JPEG/WebP. */
  image: Uint8Array | null;
  logo: Uint8Array | null;
  /** `post` (default): the finished JPEG. `overlay`: a transparent PNG without the picture. */
  mode?: "post" | "overlay";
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

  const fontSet = await loadPostFonts(brand.headingFont, brand.bodyFont, allText);
  const plan = planScene(scene, canvas, { heading: brand.headingFont, body: brand.bodyFont }, Boolean(args.logo));
  const palette = scenePalette(brand.colors, scene.colorScheme);

  const [image, logo] = await Promise.all([
    args.image ? prepareSceneImage(args.image, plan.image.width, plan.image.height) : null,
    args.logo && plan.logo ? prepareLogo(args.logo, plan.logo.width - 2 * LOGO_CHIP_PAD, plan.logo.height - 2 * LOGO_CHIP_PAD) : null,
  ]);
  const textOnImage = (plan.template === "full-bleed" || plan.template === "reel") && Boolean(image);

  let overlayText = palette.text;
  let scrim: string | null = null;
  let scrimOpacity: number | null = null;
  let textContrast = contrastRatio(parseHex(palette.text)!, parseHex(palette.background)!);

  if (textOnImage && image) {
    const tuned = await tuneScrim(plan, palette, scene.colorScheme, image.buffer);
    ({ overlayText, scrim, scrimOpacity, textContrast } = tuned);
  }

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
      transparent: overlay,
    }),
    { width: canvas.width, height: canvas.height, ...(fontSet.fonts.length ? { fonts: fontSet.fonts } : {}) },
  );
  const png = new Uint8Array(await response.arrayBuffer());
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
      fontsMissing: fontSet.missing,
      renderMs: Date.now() - started,
    },
  };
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
