/**
 * Satori markup for the post templates. Everything is absolutely positioned from a `ScenePlan`
 * (see `layout.ts`) so the geometry the composer measured is exactly what gets rendered.
 * Satori supports flexbox and a CSS subset only: every element with several children needs
 * `display: flex`, and images need explicit sizes.
 */
import type { CSSProperties, ReactElement } from "react";
import type { PostPalette } from "./colors";
import type { PreparedImage } from "./images";
import { ACCENT_BAR, CTA_PADDING, isOnImage, splitFramed, type ScenePlan, type TextStyle } from "./layout";

/** Text zones typeset as pictures (scripts Satori cannot shape), by role. */
export type ShapedPictures = Partial<Record<TextStyle["role"], PreparedImage>>;

export interface TemplateProps {
  plan: ScenePlan;
  palette: PostPalette;
  /** Text colour for text over the image (full-bleed); panels use `palette.text`. */
  overlayText: string;
  /** Scrim gradient for full-bleed, as a CSS `background-image`. */
  scrim: string | null;
  image: PreparedImage | null;
  logo: PreparedImage | null;
  fonts: { heading: string; body: string };
  /** Zones drawn as pictures instead of Satori text. */
  shaped?: ShapedPictures;
  /** No background: a video overlay drawn over a moving picture. */
  transparent?: boolean;
}

export function PostTemplate(props: TemplateProps): ReactElement {
  const { plan, palette, image, logo, scrim, transparent } = props;
  // The picture is an inset rounded card (not edge to edge) on these layouts.
  const inset = plan.template === "framed" || plan.template === "poster";

  return (
    <div style={{ position: "relative", display: "flex", width: plan.width, height: plan.height, ...(transparent ? {} : { background: palette.background }) }}>
      {image && (
        <div
          style={{
            position: "absolute",
            left: plan.image.left,
            top: plan.image.top,
            width: plan.image.width,
            height: plan.image.height,
            display: "flex",
            borderRadius: inset ? 28 : 0,
            overflow: "hidden",
            ...(inset ? { boxShadow: "0 18px 48px rgba(0,0,0,0.28)" } : {}),
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- Satori markup, not a web page */}
          <img src={image.src} width={plan.image.width} height={plan.image.height} style={{ objectFit: "cover" }} />
        </div>
      )}
      {scrim && <div style={{ position: "absolute", left: 0, top: 0, width: plan.width, height: plan.height, display: "flex", backgroundImage: scrim }} />}
      {plan.panel && (
        <div
          style={{
            position: "absolute",
            left: plan.panel.left,
            top: plan.panel.top,
            width: plan.panel.width,
            height: plan.panel.height,
            display: "flex",
            background: palette.background,
            borderRadius: 36,
            boxShadow: "0 14px 40px rgba(0,0,0,0.30)",
          }}
        />
      )}
      {plan.template === "framed" ? <FramedText {...props} /> : <BlockText {...props} />}
      {logo && plan.logo && (
        <div
          style={{
            position: "absolute",
            left: plan.logo.left,
            top: plan.logo.top,
            width: plan.logo.width,
            height: plan.logo.height,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "rgba(255,255,255,0.94)",
            borderRadius: 22,
            boxShadow: "0 6px 20px rgba(0,0,0,0.18)",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- Satori markup, not a web page */}
          <img src={logo.src} width={logo.width} height={logo.height} />
        </div>
      )}
    </div>
  );
}

/** One stacked text block. Text on solid colour (split, end card) gets an accent bar above it. */
function BlockText({ plan, palette, overlayText, fonts, shaped }: TemplateProps) {
  const onImage = isOnImage(plan.template);
  const color = onImage ? overlayText : palette.text;
  return (
    <div
      style={{
        position: "absolute",
        left: plan.textBlock.left,
        top: plan.textBlock.top,
        width: plan.textBlock.width,
        display: "flex",
        flexDirection: "column",
        alignItems: plan.align === "center" ? "center" : "flex-start",
      }}
    >
      {!onImage && <div style={{ display: "flex", width: ACCENT_BAR.width, height: ACCENT_BAR.height, borderRadius: 4, background: palette.accent, marginBottom: ACCENT_BAR.gap }} />}
      {plan.text.map((t, i) => (
        <TextRole key={t.role} t={t} gap={plan.gaps[i]} color={color} palette={palette} fonts={fonts} align={plan.align} shadow={onImage && color === "#ffffff"} picture={shaped?.[t.role]} />
      ))}
    </div>
  );
}

/** Framed: headline (and supporting when text sits at the top) above the card, the rest below. */
function FramedText({ plan, palette, fonts, shaped }: TemplateProps) {
  const above = splitFramed(plan, plan.text);
  const below = plan.text.map((_, i) => i).filter((i) => !above.includes(i));
  const group = (indices: number[], top: number, key: string) => (
    <div key={key} style={{ position: "absolute", left: plan.textBlock.left, top, width: plan.textBlock.width, display: "flex", flexDirection: "column", alignItems: "center" }}>
      {indices.map((i, n) => (
        <TextRole key={plan.text[i].role} t={plan.text[i]} gap={n === 0 ? 0 : plan.gaps[i]} color={palette.text} palette={palette} fonts={fonts} align="center" shadow={false} picture={shaped?.[plan.text[i].role]} />
      ))}
    </div>
  );
  return (
    <>
      {group(above, plan.textBlock.top, "above")}
      {group(below, plan.image.top + plan.image.height + 36, "below")}
    </>
  );
}

function TextRole({
  t,
  gap,
  color,
  palette,
  fonts,
  align,
  shadow,
  picture,
}: {
  t: TextStyle;
  gap: number;
  color: string;
  palette: PostPalette;
  fonts: { heading: string; body: string };
  align: "left" | "center";
  shadow: boolean;
  /** The zone typeset by the shaping engine; drawn instead of `t.text`. */
  picture?: PreparedImage;
}) {
  const base: CSSProperties = {
    display: "flex",
    marginTop: gap,
    fontSize: t.fontSize,
    lineHeight: t.lineHeight,
    textAlign: align,
    ...(shadow ? { textShadow: "0 2px 14px rgba(0,0,0,0.35)" } : {}),
  };
  if (picture) {
    // Shaped text is a transparent picture already sized to the text; colour, wrap and opacity are baked in.
    const img = (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- Satori markup, not a web page
      <img src={picture.src} width={picture.width} height={picture.height} />
    );
    if (t.role === "cta") {
      return (
        <div style={{ display: "flex", marginTop: gap, padding: `${CTA_PADDING.y}px ${CTA_PADDING.x}px`, background: palette.accent, borderRadius: 999 }}>{img}</div>
      );
    }
    return <div style={{ display: "flex", marginTop: gap }}>{img}</div>;
  }
  if (t.role === "cta") {
    delete base.textShadow;
    return (
      <div
        style={{
          ...base,
          fontFamily: fonts.body,
          fontWeight: 700,
          color: palette.accentText,
          background: palette.accent,
          padding: `${CTA_PADDING.y}px ${CTA_PADDING.x}px`,
          borderRadius: 999,
        }}
      >
        {t.text}
      </div>
    );
  }
  if (t.role === "headline") {
    return <div style={{ ...base, fontFamily: fonts.heading, fontWeight: 700, color, letterSpacing: -0.5 }}>{t.text}</div>;
  }
  return <div style={{ ...base, fontFamily: fonts.body, fontWeight: 400, color, opacity: 0.92 }}>{t.text}</div>;
}
