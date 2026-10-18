/**
 * Layout geometry for the post templates, the video scene (`reel`) and the video's closing card,
 * computed before rendering so the composer knows where text lands (to tune the scrim and to
 * report contrast) and quality check can reason about it.
 *
 * Satori wraps text itself; here line counts are estimated from an average glyph width per font,
 * which is close enough to choose font sizes that keep each text role within its line budget.
 */
import type { BrandFont } from "@/lib/types";
import { TEMPLATE_IMAGE_SLOTS, type LayoutId, type Scene, type TextRole } from "../schemas";

export const CANVAS_PAD = 72;
/** Logo box inside its chip, and the chip's padding. */
export const LOGO_BOX = { width: 200, height: 72 };
export const LOGO_CHIP_PAD = 14;
const LOGO_INSET = 44;
const LOGO_RESERVE = LOGO_BOX.height + 2 * LOGO_CHIP_PAD + 28;
/** Logo box on the video's closing card, where the logo is the hero. */
export const END_CARD_LOGO_BOX = { width: 480, height: 200 };

/**
 * Parts of a 9:16 frame covered by Reels/Shorts/TikTok UI (top bar; caption, audio and profile
 * rows at the bottom; like/comment/share buttons on the right). Text and logos stay inside.
 */
export const REEL_SAFE_AREA = { top: 260, bottom: 480, left: 72, right: 150 };
/** Side margin of the closing card's centred column (clears the right-hand buttons). */
const END_CARD_PAD_X = 150;

/** Average advance width of a glyph in em, per family (mixed-case Latin text, measured roughly). */
const CHAR_WIDTH_EM: Partial<Record<BrandFont, number>> = {
  Oswald: 0.44,
  "Playfair Display": 0.52,
  Merriweather: 0.6,
  Lora: 0.53,
  Montserrat: 0.62,
  Poppins: 0.6,
  "Open Sans": 0.56,
  Roboto: 0.54,
  Lato: 0.53,
  Inter: 0.56,
  "Noto Sans": 0.56,
};
const DEFAULT_CHAR_WIDTH_EM = 0.58;
/** Headlines and CTA labels render at weight 700, wider than the average above; without it a headline can wrap one line more than planned. */
const BOLD_WIDTH_FACTOR = 1.07;

export interface TextStyle {
  role: TextRole;
  text: string;
  fontSize: number;
  lineHeight: number;
  /** Wrapped line count at this size: estimated, or measured for shaped text. */
  lines: number;
  /** Block height in px (for the CTA, the pill's height): estimated, or measured for shaped text. */
  height: number;
  /** Typeset by a shaping engine (Indic and Arabic scripts) and drawn as a picture, not as Satori text. */
  shaped?: boolean;
}

/** Wrapped size of a text zone as the shaping engine lays it out. */
export interface TextMeasure {
  lines: number;
  /** Height of the typeset text image in px. */
  height: number;
}

/**
 * Measures zones that need a shaping engine; returns null for zones Satori typesets itself.
 * Synchronous so `planScene` stays pure: the composer fills the meter's cache between passes.
 */
export type TextMeter = (zone: { role: TextRole; text: string }, fontSize: number, width: number, lineHeight: number) => TextMeasure | null;

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What layout needs from a scene; the closing card is laid out like a scene with no picture. */
export type LayoutScene = Pick<Scene, "textZones" | "textPosition" | "logoPlacement"> & { template: LayoutId };

export interface ScenePlan {
  template: LayoutId;
  width: number;
  height: number;
  /** Where the scene image goes. */
  image: Rect;
  /** The text block (all roles stacked, including gaps). */
  textBlock: Rect;
  /** Solid card drawn behind the text block (card layouts), else absent. */
  panel?: Rect;
  align: "left" | "center";
  textPosition: Scene["textPosition"];
  text: TextStyle[];
  /** Logo chip position, or null when no logo is shown. */
  logo: (Rect & { corner: Exclude<Scene["logoPlacement"], "none"> }) | null;
  /** Gap above each text role, by index in `text`. */
  gaps: number[];
}

/** Greedy word wrap with an average glyph width; long words count as their own lines. */
export function estimateLines(text: string, fontSize: number, boxWidth: number, charWidthEm = DEFAULT_CHAR_WIDTH_EM): number {
  const space = fontSize * charWidthEm * 0.6;
  let lines = 1;
  let width = 0;
  for (const word of text.trim().split(/\s+/)) {
    const w = [...word].length * fontSize * charWidthEm;
    if (width === 0) width = w;
    else if (width + space + w <= boxWidth) width += space + w;
    else {
      lines++;
      width = w;
    }
    while (width > boxWidth) {
      lines++;
      width -= boxWidth;
    }
  }
  return lines;
}

export interface RoleRule {
  max: number;
  min: number;
  maxLines: number;
  lineHeight: number;
}

/** Largest size in [min, max] (step 2) that keeps the text within `maxLines`, else `min`. */
export function fitFontSize(text: string, boxWidth: number, rule: RoleRule, charWidthEm?: number): { fontSize: number; lines: number } {
  for (let size = rule.max; size >= rule.min; size -= 2) {
    const lines = estimateLines(text, size, boxWidth, charWidthEm);
    if (lines <= rule.maxLines) return { fontSize: size, lines };
  }
  return { fontSize: rule.min, lines: estimateLines(text, rule.min, boxWidth, charWidthEm) };
}

/** Font-size range and line budget per layout and text role. */
export const TEXT_RULES: Record<LayoutId, Record<TextRole, RoleRule>> = {
  "full-bleed": {
    headline: { max: 108, min: 56, maxLines: 3, lineHeight: 1.06 },
    supporting: { max: 42, min: 30, maxLines: 3, lineHeight: 1.3 },
    cta: { max: 34, min: 28, maxLines: 1, lineHeight: 1.15 },
  },
  split: {
    headline: { max: 84, min: 46, maxLines: 2, lineHeight: 1.06 },
    supporting: { max: 36, min: 26, maxLines: 2, lineHeight: 1.3 },
    cta: { max: 32, min: 26, maxLines: 1, lineHeight: 1.15 },
  },
  framed: {
    headline: { max: 72, min: 44, maxLines: 2, lineHeight: 1.06 },
    supporting: { max: 34, min: 26, maxLines: 2, lineHeight: 1.3 },
    cta: { max: 32, min: 26, maxLines: 1, lineHeight: 1.15 },
  },
  // Text sits on a card 90 px narrower than the canvas, so a little smaller than full-bleed.
  card: {
    headline: { max: 88, min: 48, maxLines: 3, lineHeight: 1.06 },
    supporting: { max: 38, min: 28, maxLines: 3, lineHeight: 1.3 },
    cta: { max: 32, min: 26, maxLines: 1, lineHeight: 1.15 },
  },
  // Text leads the design, so the headline gets the most room of any post layout.
  poster: {
    headline: { max: 100, min: 52, maxLines: 4, lineHeight: 1.04 },
    supporting: { max: 40, min: 28, maxLines: 3, lineHeight: 1.3 },
    cta: { max: 34, min: 28, maxLines: 1, lineHeight: 1.15 },
  },
  // Video text is read in a few seconds on a phone: fewer, bigger words.
  reel: {
    headline: { max: 104, min: 60, maxLines: 4, lineHeight: 1.08 },
    supporting: { max: 44, min: 32, maxLines: 3, lineHeight: 1.3 },
    cta: { max: 40, min: 30, maxLines: 1, lineHeight: 1.15 },
  },
  "reel-card": {
    headline: { max: 92, min: 56, maxLines: 4, lineHeight: 1.08 },
    supporting: { max: 42, min: 32, maxLines: 3, lineHeight: 1.3 },
    cta: { max: 38, min: 30, maxLines: 1, lineHeight: 1.15 },
  },
  "end-card": {
    headline: { max: 96, min: 56, maxLines: 2, lineHeight: 1.08 },
    supporting: { max: 50, min: 34, maxLines: 3, lineHeight: 1.3 },
    cta: { max: 50, min: 34, maxLines: 1, lineHeight: 1.15 },
  },
};

/** Like `fitFontSize`, with the shaping engine's own measurements; null when the zone is not shaped. */
function fitShaped(zone: { role: TextRole; text: string }, width: number, rule: RoleRule, lineHeight: number, meter?: TextMeter): { fontSize: number; lines: number; height: number } | null {
  if (!meter) return null;
  let last: { fontSize: number; lines: number; height: number } | null = null;
  for (let size = rule.max; size >= rule.min; size -= 2) {
    const m = meter(zone, size, width, lineHeight);
    if (!m) return null;
    last = { fontSize: size, ...m };
    if (m.lines <= rule.maxLines) return last;
  }
  return last;
}

const CTA_PAD = { x: 40, y: 20 };
const GAP_BEFORE: Record<TextRole, number> = { headline: 0, supporting: 22, cta: 36 };

/**
 * Size each text role so the whole block fits `available` height: try the template's sizes,
 * then scale every role down together until it fits (or the minimum sizes are reached).
 */
function fitBlock(scene: LayoutScene, template: LayoutId, boxWidth: number, available: number, fonts: { heading: BrandFont; body: BrandFont }, meter?: TextMeter) {
  const rules = TEXT_RULES[template];
  let best: { text: TextStyle[]; gaps: number[]; height: number } | null = null;
  for (let scale = 1; scale >= 0.6; scale -= 0.05) {
    const text = scene.textZones.map((z): TextStyle => {
      const rule = rules[z.role];
      const scaled = { ...rule, max: Math.max(rule.min, Math.round(rule.max * scale)) };
      const em = (CHAR_WIDTH_EM[z.role === "headline" ? fonts.heading : fonts.body] ?? DEFAULT_CHAR_WIDTH_EM) * (z.role === "supporting" ? 1 : BOLD_WIDTH_FACTOR);
      const innerWidth = z.role === "cta" ? boxWidth - 2 * CTA_PAD.x : boxWidth;
      const shaped = fitShaped(z, innerWidth, scaled, rule.lineHeight, meter);
      if (shaped) {
        const height = z.role === "cta" ? shaped.height + 2 * CTA_PAD.y : shaped.height;
        return { role: z.role, text: z.text, fontSize: shaped.fontSize, lineHeight: rule.lineHeight, lines: shaped.lines, height, shaped: true };
      }
      const { fontSize, lines } = fitFontSize(z.text, innerWidth, scaled, em);
      const height = z.role === "cta" ? Math.round(fontSize * rule.lineHeight + 2 * CTA_PAD.y) : Math.round(lines * fontSize * rule.lineHeight);
      return { role: z.role, text: z.text, fontSize, lineHeight: rule.lineHeight, lines, height };
    });
    const gaps = text.map((t, i) => (i === 0 ? 0 : GAP_BEFORE[t.role]));
    const height = text.reduce((s, t) => s + t.height, 0) + gaps.reduce((s, g) => s + g, 0);
    best = { text, gaps, height };
    if (height <= available) break;
  }
  return best!;
}

/** Layouts where text sits straight on the picture, so a scrim is tuned for it. */
export function isOnImage(template: LayoutId): boolean {
  return template === "full-bleed" || template === "reel";
}

/** Space around a text card (post) and inside it, px. */
const CARD_MARGIN = 48;
const CARD_PAD = 44;
export const CTA_PADDING = CTA_PAD;
/** Accent bar above the headline on solid panels. */
export const ACCENT_BAR = { width: 96, height: 8, gap: 28 };

/**
 * A text card inside `zone`: the card's rect and the text block within it. The card is as wide as
 * the zone and as tall as the text, the accent bar and its padding; `position` picks the edge.
 */
function placeCard(blockHeight: number, zone: Rect, position: Scene["textPosition"]): { panel: Rect; textBlock: Rect } {
  const height = blockHeight + ACCENT_BAR.height + ACCENT_BAR.gap + 2 * CARD_PAD;
  const top = position === "top" ? zone.top : position === "center" ? zone.top + Math.round((zone.height - height) / 2) : zone.top + zone.height - height;
  return {
    panel: { left: zone.left, top, width: zone.width, height },
    textBlock: { left: zone.left + CARD_PAD, top: top + CARD_PAD, width: zone.width - 2 * CARD_PAD, height: height - 2 * CARD_PAD },
  };
}

/**
 * `bottomReserve` keeps that many px free at the foot of the closing card's safe area, for the facts
 * strip a video lays over it (see `footer-layers.ts`); other templates ignore it.
 */
export function planScene(scene: LayoutScene, canvas: { width: number; height: number }, fonts: { heading: BrandFont; body: BrandFont }, hasLogo: boolean, meter?: TextMeter, bottomReserve = 0): ScenePlan {
  const { width: W, height: H } = canvas;
  const corner = hasLogo && scene.logoPlacement !== "none" ? scene.logoPlacement : null;
  const boxWidth = W - 2 * CANVAS_PAD;
  const chip = { width: LOGO_BOX.width + 2 * LOGO_CHIP_PAD, height: LOGO_BOX.height + 2 * LOGO_CHIP_PAD };
  const logoAt = (c: NonNullable<typeof corner>, area: Rect): ScenePlan["logo"] => ({
    corner: c,
    width: chip.width,
    height: chip.height,
    left: c.endsWith("left") ? area.left + LOGO_INSET : area.left + area.width - LOGO_INSET - chip.width,
    top: c.startsWith("top") ? area.top + LOGO_INSET : area.top + area.height - LOGO_INSET - chip.height,
  });

  switch (scene.template) {
    case "full-bleed": {
      const image = { left: 0, top: 0, width: W, height: H };
      const reserveTop = corner?.startsWith("top") ? LOGO_RESERVE : 0;
      const reserveBottom = corner?.startsWith("bottom") ? LOGO_RESERVE : 0;
      const available = H - 2 * CANVAS_PAD - reserveTop - reserveBottom;
      const block = fitBlock(scene, "full-bleed", boxWidth, Math.min(available, H * 0.55), fonts, meter);
      const top =
        scene.textPosition === "top"
          ? CANVAS_PAD + reserveTop
          : scene.textPosition === "center"
            ? Math.round((H - block.height) / 2)
            : H - CANVAS_PAD - reserveBottom - block.height;
      return {
        template: "full-bleed",
        width: W,
        height: H,
        image,
        textBlock: { left: CANVAS_PAD, top, width: boxWidth, height: block.height },
        align: scene.textPosition === "center" ? "center" : "left",
        textPosition: scene.textPosition,
        text: block.text,
        gaps: block.gaps,
        logo: corner ? logoAt(corner, image) : null,
      };
    }
    case "split": {
      const slot = TEMPLATE_IMAGE_SLOTS.split;
      const image = { left: 0, top: 0, width: W, height: slot.height };
      const panel = { left: 0, top: slot.height, width: W, height: H - slot.height };
      const padY = 56;
      const available = panel.height - 2 * padY - ACCENT_BAR.height - ACCENT_BAR.gap;
      const block = fitBlock(scene, "split", boxWidth, available, fonts, meter);
      const blockHeight = block.height + ACCENT_BAR.height + ACCENT_BAR.gap;
      // The panel holds the text, so the logo always sits on the image, on the requested side.
      const logoCorner = corner ? (corner.endsWith("left") ? "top-left" : "top-right") : null;
      return {
        template: "split",
        width: W,
        height: H,
        image,
        textBlock: { left: CANVAS_PAD, top: panel.top + Math.round((panel.height - blockHeight) / 2), width: boxWidth, height: blockHeight },
        align: "left",
        textPosition: scene.textPosition,
        text: block.text,
        gaps: block.gaps,
        logo: logoCorner ? logoAt(logoCorner, image) : null,
      };
    }
    case "framed": {
      const slot = TEMPLATE_IMAGE_SLOTS.framed;
      const padY = 56;
      const imageGap = 36;
      const reserveTop = corner?.startsWith("top") ? LOGO_RESERVE - 8 : 0;
      const reserveBottom = corner?.startsWith("bottom") ? LOGO_RESERVE - 8 : 0;
      const available = H - slot.height - 2 * padY - 2 * imageGap - reserveTop - reserveBottom;
      const block = fitBlock(scene, "framed", boxWidth, available, fonts, meter);
      // Headline (and supporting, when text sits at the top) above the card; the rest below.
      const above = splitFramed(scene, block.text);
      const aboveHeight = above.reduce((s, i) => s + block.text[i].height + block.gaps[i], 0);
      const belowHeight = block.height - aboveHeight;
      const contentHeight = aboveHeight + imageGap + slot.height + imageGap + belowHeight;
      const top = padY + reserveTop + Math.max(0, Math.round((H - 2 * padY - reserveTop - reserveBottom - contentHeight) / 2));
      const image = { left: Math.round((W - slot.width) / 2), top: top + aboveHeight + imageGap, width: slot.width, height: slot.height };
      return {
        template: "framed",
        width: W,
        height: H,
        image,
        textBlock: { left: CANVAS_PAD, top, width: boxWidth, height: contentHeight },
        align: "center",
        textPosition: scene.textPosition,
        text: block.text,
        gaps: block.gaps,
        logo: corner ? logoAt(corner, { left: 0, top: 0, width: W, height: H }) : null,
      };
    }
    case "card": {
      // The picture fills the canvas; the text sits on a solid card, so no scrim is needed.
      const image = { left: 0, top: 0, width: W, height: H };
      const reserveTop = corner?.startsWith("top") ? LOGO_RESERVE : 0;
      const reserveBottom = corner?.startsWith("bottom") ? LOGO_RESERVE : 0;
      const zone = { left: CARD_MARGIN, top: CARD_MARGIN + reserveTop, width: W - 2 * CARD_MARGIN, height: H - 2 * CARD_MARGIN - reserveTop - reserveBottom };
      const chrome = ACCENT_BAR.height + ACCENT_BAR.gap + 2 * CARD_PAD;
      const block = fitBlock(scene, "card", zone.width - 2 * CARD_PAD, Math.min(zone.height, Math.round(H * 0.5)) - chrome, fonts, meter);
      const { panel, textBlock } = placeCard(block.height, zone, scene.textPosition);
      return {
        template: "card",
        width: W,
        height: H,
        image,
        textBlock,
        panel,
        align: "left",
        textPosition: scene.textPosition,
        text: block.text,
        gaps: block.gaps,
        logo: corner ? logoAt(corner, image) : null,
      };
    }
    case "poster": {
      // Type first: the text block on top, a wide picture card below, the pair centred.
      const slot = TEMPLATE_IMAGE_SLOTS.poster;
      const padY = 56;
      const imageGap = 48;
      const reserveTop = corner?.startsWith("top") ? LOGO_RESERVE - 8 : 0;
      const reserveBottom = corner?.startsWith("bottom") ? LOGO_RESERVE - 8 : 0;
      const chrome = ACCENT_BAR.height + ACCENT_BAR.gap;
      const block = fitBlock(scene, "poster", boxWidth, H - slot.height - 2 * padY - imageGap - reserveTop - reserveBottom - chrome, fonts, meter);
      const textHeight = block.height + chrome;
      const contentHeight = textHeight + imageGap + slot.height;
      const top = padY + reserveTop + Math.max(0, Math.round((H - 2 * padY - reserveTop - reserveBottom - contentHeight) / 2));
      return {
        template: "poster",
        width: W,
        height: H,
        image: { left: Math.round((W - slot.width) / 2), top: top + textHeight + imageGap, width: slot.width, height: slot.height },
        textBlock: { left: CANVAS_PAD, top, width: boxWidth, height: textHeight },
        align: "left",
        textPosition: scene.textPosition,
        text: block.text,
        gaps: block.gaps,
        logo: corner ? logoAt(corner, { left: 0, top: 0, width: W, height: H }) : null,
      };
    }
    case "reel":
    case "reel-card": {
      // The picture fills the frame (and moves); text and logo stay inside the platform safe area.
      const safe = REEL_SAFE_AREA;
      const image = { left: 0, top: 0, width: W, height: H };
      const box = W - safe.left - safe.right;
      const safeHeight = H - safe.top - safe.bottom;
      const reserveTop = corner?.startsWith("top") ? LOGO_RESERVE : 0;
      const reserveBottom = corner?.startsWith("bottom") ? LOGO_RESERVE : 0;
      const area = { left: safe.left - LOGO_INSET, top: safe.top - LOGO_INSET, width: W - safe.left - safe.right + 2 * LOGO_INSET, height: safeHeight + 2 * LOGO_INSET };
      if (scene.template === "reel-card") {
        // The same safe area, with the text on a solid card instead of a gradient.
        const zone = { left: safe.left, top: safe.top + reserveTop, width: box, height: safeHeight - reserveTop - reserveBottom };
        const chrome = ACCENT_BAR.height + ACCENT_BAR.gap + 2 * CARD_PAD;
        const block = fitBlock(scene, "reel-card", box - 2 * CARD_PAD, Math.round(zone.height * 0.7) - chrome, fonts, meter);
        const { panel, textBlock } = placeCard(block.height, zone, scene.textPosition);
        return {
          template: "reel-card",
          width: W,
          height: H,
          image,
          textBlock,
          panel,
          align: "left",
          textPosition: scene.textPosition,
          text: block.text,
          gaps: block.gaps,
          logo: corner ? logoAt(corner, area) : null,
        };
      }
      const block = fitBlock(scene, "reel", box, Math.round((safeHeight - reserveTop - reserveBottom) * 0.7), fonts, meter);
      const top =
        scene.textPosition === "top"
          ? safe.top + reserveTop
          : scene.textPosition === "center"
            ? safe.top + reserveTop + Math.round((safeHeight - reserveTop - reserveBottom - block.height) / 2)
            : H - safe.bottom - reserveBottom - block.height;
      return {
        template: "reel",
        width: W,
        height: H,
        image,
        textBlock: { left: safe.left, top, width: box, height: block.height },
        align: scene.textPosition === "center" ? "center" : "left",
        textPosition: scene.textPosition,
        text: block.text,
        gaps: block.gaps,
        logo: corner ? logoAt(corner, area) : null,
      };
    }
    case "end-card": {
      // Centred column in the safe area: the logo as the hero, then name, closing line and CTA.
      const safe = REEL_SAFE_AREA;
      const box = W - 2 * END_CARD_PAD_X;
      const safeHeight = H - safe.top - safe.bottom - bottomReserve;
      const logoChip = hasLogo && scene.logoPlacement !== "none" ? { width: END_CARD_LOGO_BOX.width + 2 * LOGO_CHIP_PAD, height: END_CARD_LOGO_BOX.height + 2 * LOGO_CHIP_PAD } : null;
      const logoSpace = logoChip ? logoChip.height + 64 : 0;
      const block = fitBlock(scene, "end-card", box, safeHeight - logoSpace - ACCENT_BAR.height - ACCENT_BAR.gap, fonts, meter);
      const blockHeight = block.height + ACCENT_BAR.height + ACCENT_BAR.gap;
      const top = safe.top + Math.max(0, Math.round((safeHeight - logoSpace - blockHeight) / 2));
      return {
        template: "end-card",
        width: W,
        height: H,
        image: { left: 0, top: 0, width: W, height: H },
        textBlock: { left: END_CARD_PAD_X, top: top + logoSpace, width: box, height: blockHeight },
        align: "center",
        textPosition: "center",
        text: block.text,
        gaps: block.gaps,
        logo: logoChip ? { corner: "top-left", left: Math.round((W - logoChip.width) / 2), top, ...logoChip } : null,
      };
    }
  }
}

/** Indices of the text roles shown above the framed card. */
export function splitFramed(scene: Pick<Scene, "textPosition">, text: TextStyle[]): number[] {
  const roles: TextRole[] = scene.textPosition === "top" ? ["headline", "supporting"] : ["headline"];
  const out: number[] = [];
  for (let i = 0; i < text.length && roles.includes(text[i].role); i++) out.push(i);
  return out;
}
