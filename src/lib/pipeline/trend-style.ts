/**
 * How a trend changes an image post: which layouts suit it, what the picture should show, and the
 * header strip that makes the post read as "about this trend" at a glance. Pure and deterministic,
 * so the storyboard prompt, its offline mock and the composer all agree.
 *
 * The LLM still chooses the layout; `steerTemplate` only corrects a choice that would be wrong for
 * the trend (a promotional layout on a solemn occasion).
 */
import type { TrendBrief, TrendType } from "@/lib/types";
import type { PostTemplate } from "./schemas";

export interface TrendStyle {
  /** Layouts that fit this trend, best first. */
  templates: PostTemplate[];
  /** Short line telling the art director what to show (season, occasion, setting). */
  visualCue: string;
  /** Small caps label above the trend name in the header strip. */
  kicker: string;
}

/** Layouts safe for a solemn occasion: calm, no loud poster or card blocks. */
const SOLEMN_TEMPLATES: PostTemplate[] = ["framed", "split"];

/** Occasion keywords and the imagery they call for. Generic culture, not business data. */
const OCCASION_CUES: { match: RegExp; cue: string }[] = [
  { match: /diwali|deepavali/i, cue: "warm glowing diyas, marigold garlands and soft festive lights in the evening" },
  { match: /holi/i, cue: "bright playful colour powders in the air, joyful and outdoors" },
  { match: /eid|ramadan|ramzan/i, cue: "a crescent moon, lanterns and warm dates on a table, calm and welcoming" },
  { match: /christmas|xmas|new year/i, cue: "twinkling lights and a cosy festive setting" },
  { match: /rakhi|raksha bandhan/i, cue: "a decorated rakhi thread and sweets on a plate, family warmth" },
  { match: /independence day|republic day/i, cue: "saffron, white and green accents with a clear sky, proud and dignified" },
  { match: /navratri|durga|dussehra|garba/i, cue: "vibrant festive colours, flowers and lamps" },
  { match: /ganesh|ganpati/i, cue: "marigold flowers, modak sweets and a festive decorated setting" },
  { match: /pongal|onam|baisakhi|lohri/i, cue: "harvest-festival colours, flowers and traditional decoration" },
  { match: /monsoon|rain/i, cue: "rain on a window, fresh green leaves and a cosy indoor mood" },
  { match: /summer|heat|hot weather/i, cue: "bright sunlight and a refreshing cool feel" },
  { match: /winter|cold|fog/i, cue: "soft warm light against a cool morning, cosy" },
  { match: /exam|board results|admission/i, cue: "a tidy study desk with books, focused and hopeful" },
];

const BY_KIND: Record<TrendType, Omit<TrendStyle, "visualCue">> = {
  seasonal: { templates: ["poster", "full-bleed", "framed"], kicker: "In season" },
  topic: { templates: ["poster", "card", "split"], kicker: "Trending now" },
  hashtag: { templates: ["card", "full-bleed", "poster"], kicker: "Trending now" },
  format: { templates: ["card", "full-bleed", "split"], kicker: "Trending format" },
  industry: { templates: ["split", "poster", "framed"], kicker: "Industry buzz" },
};

const DEFAULT_KIND: TrendType = "topic";

export function trendStyle(trend: TrendBrief): TrendStyle {
  const base = BY_KIND[trend.kind ?? DEFAULT_KIND];
  const text = `${trend.name} ${trend.angle}`;
  const occasion = OCCASION_CUES.find((o) => o.match.test(text))?.cue;
  if (trend.solemn) {
    return {
      templates: SOLEMN_TEMPLATES,
      kicker: "In remembrance",
      visualCue: "calm, respectful imagery in muted tones; nothing festive, playful or commercial",
    };
  }
  return {
    templates: base.templates,
    kicker: occasion && trend.kind === "seasonal" ? "Festive season" : base.kicker,
    visualCue: occasion ?? "a setting that naturally reflects the trend's season, occasion or mood",
  };
}

/** Keep the model's layout unless it is wrong for the trend; then use the trend's first layout. */
export function steerTemplate(template: PostTemplate, trend: TrendBrief | undefined): PostTemplate {
  if (!trend?.solemn) return template;
  return SOLEMN_TEMPLATES.includes(template) ? template : SOLEMN_TEMPLATES[0];
}

/** The strip's content: a kicker and the trend name, trimmed to fit one line. */
export interface TrendBadge {
  kicker: string;
  name: string;
}

export function trendBadge(trend: TrendBrief | undefined): TrendBadge | null {
  if (!trend) return null;
  const name = trend.name.replace(/^#/, "").trim().replace(/\s+/g, " ");
  if (!name) return null;
  return { kicker: trendStyle(trend).kicker, name: name.length > 42 ? `${name.slice(0, 41).trimEnd()}…` : name };
}

/** Prompt lines that steer the art director to the trend's layouts and imagery. */
export function trendLayoutLines(trend: TrendBrief | undefined): string[] {
  if (!trend) return [];
  const s = trendStyle(trend);
  return [
    `Layouts that suit this trend, best first: ${s.templates.join(", ")}. Choose one of them unless the business's photo clearly needs another.`,
    `Imagery for this trend: ${s.visualCue}.`,
  ];
}
