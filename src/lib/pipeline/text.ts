/** Small deterministic text helpers shared by stage mocks, and the trend lines shared by stage prompts. */
import { INDUSTRIES, type Industry, type TrendBrief } from "@/lib/types";

export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Shorten to at most `max` characters on a word boundary, without a trailing ellipsis. */
export function clampWords(s: string, max: number) {
  const clean = s.trim().replace(/\s+/g, " ");
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max + 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max / 2 ? cut.slice(0, lastSpace) : clean.slice(0, max)).replace(/[\s,;:–—-]+$/, "");
}

/** Industry as a phrase for prose, e.g. "Healthcare / Dental" → "dental". */
export function industryPhrase(industry: Industry) {
  const label = INDUSTRIES.find((i) => i.value === industry)?.label ?? industry;
  return (label.split(" / ").at(-1) ?? label).toLowerCase();
}

export function cityOf(location: string) {
  return location.split(",")[0].trim();
}

/** Prompt lines for a post started from a trend; empty without one. `visual` is for the art-direction stages. */
export function trendPromptLines(trend: TrendBrief | undefined, opts: { visual?: boolean } = {}): string[] {
  if (!trend) return [];
  if (opts.visual) {
    return [
      `TREND: "${trend.name}". ${trend.angle}`.trim(),
      "Let the picture suit this trend where it fits naturally (season, occasion, setting).",
      trend.solemn ? "This is a solemn occasion: calm, respectful imagery; nothing festive, playful or commercial." : "",
    ].filter(Boolean);
  }
  return [
    `TREND: "${trend.name}". ${trend.angle}`.trim(),
    "Tie the post to this trend naturally, as something happening now, but keep it about the business and the topic. Never invent facts about the trend.",
    trend.hashtags.length ? `Trend hashtags to use where they fit: ${trend.hashtags.join(" ")}` : "",
    trend.solemn ? "This is a solemn occasion: write a short, respectful message only. No jokes, no hype, no emoji, no offers and no promotion; the CTA is social or informational." : "",
  ].filter(Boolean);
}
