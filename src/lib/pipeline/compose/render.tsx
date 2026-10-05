/**
 * Brand-template composer: lays out the scene image, script text, CTA and logo on a
 * 1080×1350 canvas with `next/og` (Satori + Resvg) and returns a PNG. Text is always typeset
 * here, never drawn by the image model, so spelling and brand fonts are exact.
 *
 * Templates (see POST_TEMPLATES / TEMPLATE_IMAGE_SLOTS in ../schemas):
 *  - full-bleed: image covers the canvas, a gradient scrim behind the text block
 *  - split:      image on top (1080×810), text on a solid panel below
 *  - framed:     solid background, image inset as a rounded 880×700 card
 */
import { ImageResponse } from "next/og";
import type { CSSProperties, ReactNode } from "react";
import type { ImageMimeType } from "@/lib/assets/image-info";
import { IMAGE_POST_SIZE, TEMPLATE_IMAGE_SLOTS, type Scene, type TextRole } from "../schemas";
import { brandPalette, contrastRatio, readableOn, shade, withAlpha } from "./colors";
import type { ComposerFont } from "./fonts";

export interface ComposerImage {
  bytes: Uint8Array;
  mimeType: ImageMimeType;
}

export interface ComposeInput {
  scene: Scene;
  /** Scene image (asset or generated). Null draws a brand gradient instead. */
  image: ComposerImage | null;
  logo: ComposerImage | null;
  brand: { name: string; colors: string[]; headingFont: string; bodyFont: string };
  fonts: ComposerFont[];
}

export interface ComposeResult {
  png: Uint8Array;
  width: number;
  height: number;
  /** Text colour and the (approximate) colour behind it, for the contrast check. */
  textColor: string;
  backgroundColor: string;
  contrast: number;
  fontsUsed: string[];
}

/** Satori decodes PNG and JPEG; WebP must be converted or replaced before composing. */
export function composerSupports(mimeType: string) {
  return mimeType === "image/png" || mimeType === "image/jpeg";
}

function dataUri(img: ComposerImage) {
  return `data:${img.mimeType};base64,${Buffer.from(img.bytes).toString("base64")}`;
}

export function headlineSize(text: string, template: Scene["template"]) {
  const n = text.length;
  const base = n <= 18 ? 104 : n <= 28 ? 90 : n <= 40 ? 76 : n <= 60 ? 64 : 54;
  return template === "framed" ? Math.round(base * 0.8) : base;
}

function textOf(scene: Scene, role: TextRole) {
  return scene.textZones.find((z) => z.role === role)?.text ?? "";
}

interface Colors {
  bg: string;
  text: string;
  muted: string;
  ctaBg: string;
  ctaText: string;
}

function schemeColors(scheme: Scene["colorScheme"], colors: string[]): Colors {
  const p = brandPalette(colors);
  const bg = scheme === "dark" ? shade(p.primary, -0.75) : scheme === "light" ? shade(p.primary, 0.92) : p.primary;
  const text = readableOn(bg);
  // CTA: brand secondary when it stands out from the panel, otherwise invert the panel.
  const ctaBg = contrastRatio(p.accent, bg) >= 1.8 ? p.accent : contrastRatio(p.secondary, bg) >= 1.8 ? p.secondary : text;
  return { bg, text, muted: withAlpha(text, 0.85), ctaBg, ctaText: readableOn(ctaBg) };
}

function TextBlock({ scene, c, align, headingFont, bodyFont }: { scene: Scene; c: Colors; align: "left" | "center"; headingFont: string; bodyFont: string }) {
  const headline = textOf(scene, "headline");
  const supporting = textOf(scene, "supporting");
  const cta = textOf(scene, "cta");
  const size = headlineSize(headline, scene.template);
  const items: ReactNode[] = [];
  for (const zone of scene.textZones) {
    if (zone.role === "headline")
      items.push(
        <div key="h" style={{ display: "flex", fontFamily: headingFont, fontWeight: 800, fontSize: size, lineHeight: 1.08, letterSpacing: -1, color: c.text, textAlign: align }}>
          {headline}
        </div>,
      );
    if (zone.role === "supporting" && supporting)
      items.push(
        <div key="s" style={{ display: "flex", fontFamily: bodyFont, fontWeight: 400, fontSize: 38, lineHeight: 1.35, color: c.muted, marginTop: 24, textAlign: align }}>
          {supporting}
        </div>,
      );
    if (zone.role === "cta" && cta)
      items.push(
        <div key="c" style={{ display: "flex", marginTop: 40, justifyContent: align === "center" ? "center" : "flex-start" }}>
          <div style={{ display: "flex", fontFamily: bodyFont, fontWeight: 600, fontSize: 36, padding: "22px 48px", borderRadius: 999, background: c.ctaBg, color: c.ctaText }}>{cta}</div>
        </div>,
      );
  }
  return <div style={{ display: "flex", flexDirection: "column", alignItems: align === "center" ? "center" : "flex-start" }}>{items}</div>;
}

function Logo({ logo, placement }: { logo: ComposerImage | null; placement: Scene["logoPlacement"] }) {
  if (!logo || placement === "none") return null;
  const [v, h] = placement.split("-") as ["top" | "bottom", "left" | "right"];
  const pos: CSSProperties = { position: "absolute", [v]: 48, [h]: 48 };
  return (
    <div style={{ ...pos, display: "flex", padding: 14, borderRadius: 20, background: "rgba(255,255,255,0.92)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text */}
      <img src={dataUri(logo)} style={{ height: 72, maxWidth: 240, objectFit: "contain" }} />
    </div>
  );
}

function Picture({ image, width, height, radius = 0, fallback }: { image: ComposerImage | null; width: number; height: number; radius?: number; fallback: string }) {
  if (!image) {
    return <div style={{ display: "flex", width, height, borderRadius: radius, backgroundImage: `linear-gradient(135deg, ${fallback}, ${shade(fallback, -0.45)})` }} />;
  }
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  return <img src={dataUri(image)} width={width} height={height} style={{ width, height, objectFit: "cover", borderRadius: radius }} />;
}

export async function composePost(input: ComposeInput): Promise<ComposeResult> {
  const { scene, image, logo, brand, fonts } = input;
  const { width, height } = IMAGE_POST_SIZE;
  const hasFont = (name: string) => fonts.some((f) => f.name === name);
  const headingFont = hasFont(brand.headingFont) ? brand.headingFont : "sans-serif";
  const bodyFont = hasFont(brand.bodyFont) ? brand.bodyFont : headingFont;
  const p = brandPalette(brand.colors);
  let c = schemeColors(scene.colorScheme, brand.colors);
  let body: ReactNode;
  let backgroundColor = c.bg;

  if (scene.template === "full-bleed") {
    // Scrim colour follows the scheme: light → white scrim with dark text, otherwise dark.
    const scrim = scene.colorScheme === "light" ? "#ffffff" : shade(p.primary, -0.8);
    c = { ...c, text: readableOn(scrim), muted: withAlpha(readableOn(scrim), 0.88) };
    c.ctaBg = contrastRatio(p.accent, scrim) >= 1.8 ? p.accent : c.text;
    c.ctaText = readableOn(c.ctaBg);
    backgroundColor = scrim;
    const dir = scene.textPosition === "top" ? "to bottom" : scene.textPosition === "center" ? "to bottom" : "to top";
    const gradient =
      scene.textPosition === "center"
        ? `linear-gradient(${dir}, ${withAlpha(scrim, 0.25)}, ${withAlpha(scrim, 0.8)} 35%, ${withAlpha(scrim, 0.8)} 65%, ${withAlpha(scrim, 0.25)})`
        : `linear-gradient(${dir}, ${withAlpha(scrim, 0.92)}, ${withAlpha(scrim, 0.75)} 40%, ${withAlpha(scrim, 0)} 75%)`;
    const justify = scene.textPosition === "top" ? "flex-start" : scene.textPosition === "center" ? "center" : "flex-end";
    body = (
      <div style={{ display: "flex", width, height, position: "relative", background: p.primary }}>
        <div style={{ display: "flex", position: "absolute", top: 0, left: 0 }}>
          <Picture image={image} width={width} height={height} fallback={p.primary} />
        </div>
        <div style={{ display: "flex", position: "absolute", top: 0, left: 0, width, height, backgroundImage: gradient }} />
        <div style={{ display: "flex", position: "absolute", top: 0, left: 0, width, height, flexDirection: "column", justifyContent: justify, padding: scene.textPosition === "top" ? "190px 80px 80px" : "80px 80px 96px" }}>
          <TextBlock scene={scene} c={c} align={scene.textPosition === "center" ? "center" : "left"} headingFont={headingFont} bodyFont={bodyFont} />
        </div>
      </div>
    );
  } else if (scene.template === "split") {
    const slot = TEMPLATE_IMAGE_SLOTS.split;
    body = (
      <div style={{ display: "flex", flexDirection: "column", width, height, background: c.bg }}>
        <Picture image={image} width={slot.width} height={slot.height} fallback={p.secondary} />
        <div style={{ display: "flex", flex: 1, flexDirection: "column", justifyContent: "center", padding: "40px 72px", background: c.bg }}>
          <TextBlock scene={scene} c={{ ...c, muted: withAlpha(c.text, 0.85) }} align="left" headingFont={headingFont} bodyFont={bodyFont} />
        </div>
      </div>
    );
  } else {
    const slot = TEMPLATE_IMAGE_SLOTS.framed;
    const headline = textOf(scene, "headline");
    const rest: Scene = { ...scene, textZones: scene.textZones.filter((z) => z.role !== "headline") };
    body = (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width, height, background: c.bg, padding: "130px 100px 70px" }}>
        <div style={{ display: "flex", fontFamily: headingFont, fontWeight: 800, fontSize: headlineSize(headline, "framed"), lineHeight: 1.1, color: c.text, textAlign: "center", marginBottom: 56 }}>
          {headline}
        </div>
        <div style={{ display: "flex", borderRadius: 36, boxShadow: "0 24px 60px rgba(0,0,0,0.25)" }}>
          <Picture image={image} width={slot.width} height={slot.height} radius={36} fallback={p.secondary} />
        </div>
        <div style={{ display: "flex", marginTop: 36 }}>
          <TextBlock scene={rest} c={c} align="center" headingFont={headingFont} bodyFont={bodyFont} />
        </div>
      </div>
    );
  }

  const tree = (
    <div style={{ display: "flex", width, height, position: "relative", fontFamily: bodyFont }}>
      {body}
      <Logo logo={logo} placement={scene.logoPlacement} />
    </div>
  );

  const res = new ImageResponse(tree, { width, height, fonts: fonts.length ? fonts : undefined });
  const png = new Uint8Array(await res.arrayBuffer());
  return {
    png,
    width,
    height,
    textColor: c.text,
    backgroundColor,
    contrast: contrastRatio(c.text, backgroundColor),
    fontsUsed: [...new Set(fonts.map((f) => f.name))],
  };
}
