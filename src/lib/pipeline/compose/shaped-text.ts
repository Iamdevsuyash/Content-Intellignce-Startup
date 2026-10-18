/**
 * Typesetting for scripts Satori cannot shape. Satori lays text out glyph by glyph without a
 * shaping engine, so Devanagari (and Bengali, Tamil, Arabic …) comes out wrong: conjuncts fall
 * apart into visible halants (क्ष → क् ष), the short-i vowel sign stays on the wrong side of its
 * consonant, and stacked marks collide. sharp bundles Pango + HarfBuzz, which do shape these
 * scripts correctly, so a text zone containing such a script is rendered here to a transparent
 * PNG and Satori places it as a picture. Latin-only zones never come through this module.
 *
 * `ShapedMeter` lets the pure, synchronous layout code (`planScene`) use real measurements: it
 * answers from a cache, remembers what it was asked and could not answer, and the composer fills
 * those gaps between planning passes.
 */
import "server-only";
import sharp from "sharp";
import type { TextMeasure, TextMeter } from "./layout";
import { complexScriptFamily, loadFontFile, type FontWeight } from "./fonts";
import type { TextRole } from "../schemas";

/** Weight per role, matching the Satori templates (headline and CTA bold, supporting regular). */
const ROLE_WEIGHT: Record<TextRole, FontWeight> = { headline: 700, supporting: 400, cta: 700 };
/** Most entries kept in the measurement cache. */
const CACHE_LIMIT = 2000;
/** Parallel renders while filling the meter. */
const FILL_CONCURRENCY = 6;
/**
 * Average glyph advance used until a zone has been measured, in em per code point. Deliberately
 * wide: an estimate that is too roomy only makes the first pass measure a few extra sizes, while
 * one that is too optimistic needs more passes to find a size that really fits.
 */
const ESTIMATE_EM = 0.62;
/**
 * Indic scripts stack marks above and below the line, so they need more leading than the Latin
 * values in `TEXT_RULES` (1.06 for headlines): never tighter than this, em of the font size.
 */
const MIN_LINE_EM = 1.2;
const LATIN_TO_INDIC_LEADING = 1.12;

export interface ShapedRequest {
  text: string;
  /** Font family name as stored in the font file, e.g. "Noto Sans Devanagari". */
  family: string;
  weight: FontWeight;
  /** Font file to load; absent = let the system pick the family (or the default sans). */
  fontFile?: string;
  fontSize: number;
  /** Pango line-height factor: a multiple of the font's own (tall) natural line height, not of the font size. */
  lineHeight: number;
  /** Wrap width in px. */
  width: number;
  align: "left" | "center";
  /** `#rrggbb`. */
  color: string;
  /** 0–1. */
  opacity?: number;
}

export interface ShapedImage {
  png: Buffer;
  width: number;
  height: number;
}

function escapeMarkup(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Pango font description: family, weight, size in px (sharp renders at 72 dpi). */
function fontDescription(req: Pick<ShapedRequest, "family" | "weight" | "fontSize">) {
  return `${req.family}${req.weight >= 600 ? " Bold" : ""} ${Math.max(1, Math.round(req.fontSize))}`;
}

/** Renders one text zone, wrapped at `width`, to a transparent PNG sized to the text. */
export async function renderShapedText(req: ShapedRequest): Promise<ShapedImage> {
  const alpha = req.opacity !== undefined && req.opacity < 1 ? ` alpha="${Math.max(1, Math.round(req.opacity * 100))}%"` : "";
  const markup = `<span line_height="${req.lineHeight}" foreground="${req.color}"${alpha}>${escapeMarkup(req.text)}</span>`;
  const { data, info } = await sharp({
    text: { text: markup, rgba: true, font: fontDescription(req), ...(req.fontFile ? { fontfile: req.fontFile } : {}), width: Math.round(req.width), align: req.align === "center" ? "centre" : "left", wrap: "word-char" },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  return { png: data, width: info.width, height: info.height };
}

/** How a font setting lays out lines, measured once: the Pango factor that gives the wanted leading, and the resulting heights. */
interface LineMetrics {
  /** Pango `line_height` factor that yields the wanted leading. */
  factor: number;
  /** Height of a one-line image. */
  oneLine: number;
  /** Height each further line adds. */
  step: number;
}

/** Leading wanted for shaped text, as a multiple of the font size. */
function leadingEm(lineHeight: number) {
  return Math.max(MIN_LINE_EM, lineHeight * LATIN_TO_INDIC_LEADING);
}

export class ShapedMeter {
  private readonly cache = new Map<string, TextMeasure>();
  private readonly metrics = new Map<string, Promise<LineMetrics>>();
  private readonly pending = new Map<string, ShapedRequest>();

  private constructor(private readonly files: Map<string, string>) {}

  /**
   * A meter for the zones' texts, or null when no zone needs shaping or a needed font cannot be
   * loaded (the composer then keeps the Satori path for everything).
   */
  static async create(texts: string[]): Promise<ShapedMeter | null> {
    const families = new Set<string>();
    for (const t of texts) {
      const family = complexScriptFamily(t);
      if (family) families.add(family);
    }
    if (!families.size) return null;

    const files = new Map<string, string>();
    for (const family of families) {
      const [regular, bold] = await Promise.all([loadFontFile(family, 400), loadFontFile(family, 700)]);
      if (!regular || !bold) return null;
      files.set(`${family}:400`, regular);
      files.set(`${family}:700`, bold);
    }
    return new ShapedMeter(files);
  }

  /** The font family used for a zone's text, or null when the zone is typeset by Satori. */
  familyFor(text: string): string | null {
    const family = complexScriptFamily(text);
    return family && this.files.has(`${family}:400`) ? family : null;
  }

  private request(zone: { role: TextRole; text: string }, fontSize: number, width: number, lineHeight: number): ShapedRequest | null {
    const family = this.familyFor(zone.text);
    if (!family) return null;
    const weight = ROLE_WEIGHT[zone.role];
    return {
      text: zone.text,
      family,
      weight,
      fontFile: this.files.get(`${family}:${weight}`)!,
      fontSize,
      lineHeight,
      width,
      align: "left",
      color: "#000000",
    };
  }

  private static key(r: ShapedRequest) {
    return `${r.family}|${r.weight}|${r.fontSize}|${r.lineHeight}|${Math.round(r.width)}|${r.text}`;
  }

  /** The `TextMeter` for `planScene`: cached measurements, or an estimate (and a note to measure) on a miss. */
  readonly meter: TextMeter = (zone, fontSize, width, lineHeight) => {
    const req = this.request(zone, fontSize, width, lineHeight);
    if (!req) return null;
    const key = ShapedMeter.key(req);
    const hit = this.cache.get(key);
    if (hit) return hit;
    this.pending.set(key, req);
    return estimate(req);
  };

  /** True when the last planning pass used estimates that `fill` can replace with measurements. */
  get hasPending() {
    return this.pending.size > 0;
  }

  /** Measures everything the meter was asked for and could not answer. */
  async fill(): Promise<void> {
    const batch = [...this.pending.entries()];
    this.pending.clear();
    for (let i = 0; i < batch.length; i += FILL_CONCURRENCY) {
      await Promise.all(
        batch.slice(i, i + FILL_CONCURRENCY).map(async ([key, req]) => {
          this.remember(key, await this.measure(req));
        }),
      );
    }
  }

  private remember(key: string, m: TextMeasure) {
    if (this.cache.size >= CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, m);
  }

  private async measure(req: ShapedRequest): Promise<TextMeasure> {
    const lm = await this.lineMetrics(req);
    const img = await renderShapedText({ ...req, lineHeight: lm.factor });
    const lines = lm.step > 0 ? Math.max(1, Math.round((img.height - lm.oneLine) / lm.step) + 1) : 1;
    return { lines, height: img.height };
  }

  /** Probes one- and two-line texts to learn the natural line step and the factor that gives the wanted leading. */
  private lineMetrics(req: ShapedRequest): Promise<LineMetrics> {
    const key = `${req.family}|${req.weight}|${req.fontSize}|${req.lineHeight}`;
    let m = this.metrics.get(key);
    if (!m) {
      const probe = (text: string, factor: number) => renderShapedText({ ...req, text, width: 4000, lineHeight: factor }).then((i) => i.height);
      m = (async () => {
        const natural = (await probe("क\nक", 1)) - (await probe("क", 1));
        const factor = natural > 0 ? Math.round(((leadingEm(req.lineHeight) * req.fontSize) / natural) * 1000) / 1000 : 1;
        const [one, two] = await Promise.all([probe("क", factor), probe("क\nक", factor)]);
        return { factor, oneLine: one, step: two - one };
      })();
      this.metrics.set(key, m);
    }
    return m;
  }

  /** The finished picture for a zone, in the colour the template uses. */
  async render(zone: { role: TextRole; text: string }, fontSize: number, width: number, lineHeight: number, style: { align: "left" | "center"; color: string; opacity?: number }): Promise<ShapedImage | null> {
    const req = this.request(zone, fontSize, width, lineHeight);
    if (!req) return null;
    const lm = await this.lineMetrics(req);
    return renderShapedText({ ...req, ...style, lineHeight: lm.factor });
  }
}

/** Rough size before the first measurement: Latin-like wrapping at half an em per code point. */
function estimate(req: ShapedRequest): TextMeasure {
  const perLine = Math.max(1, Math.floor(req.width / (req.fontSize * ESTIMATE_EM)));
  const lines = Math.max(1, Math.ceil([...req.text].length / perLine));
  return { lines, height: Math.round(lines * req.fontSize * leadingEm(req.lineHeight)) };
}
