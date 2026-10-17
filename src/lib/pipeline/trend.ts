/** How a live trend (GenerationInput.trend) is described to the copy and art-direction stages. */
import type { GenerationTrend } from "@/lib/types";

const SOURCE_LABELS: Record<string, string> = {
  "google-trends": "Google Trends",
  "google-news": "local news",
  "google-suggest": "Google searches",
  reddit: "Reddit",
  x: "X",
  "youtube-shorts": "YouTube Shorts",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  memes: "meme pages",
  "local-conditions": "local weather/air data",
  calendar: "the festival calendar",
};

export function trendSourceLabels(trend: GenerationTrend) {
  return trend.sources.map((s) => SOURCE_LABELS[s] ?? s).join(", ");
}

/** Lines for the script prompt. */
export function trendCopyBrief(trend: GenerationTrend): string {
  return [
    `LIVE TREND TO RIDE (trending now on ${trendSourceLabels(trend) || "social media"}): "${trend.title}".`,
    `- Angle for this business: ${trend.angle}`,
    `- Hook idea: ${trend.hook}`,
    trend.localConnection ? `- Why the local audience cares: ${trend.localConnection}` : "",
    `- Format: ${trend.format}${trend.formatNotes ? ` — ${trend.formatNotes}` : ""}.`,
    trend.format === "meme"
      ? "- Write it like the meme: headline = the setup, supporting line = the punchline, both short and conversational. Keep it kind; never mock patients or customers."
      : "",
    "- Make the trend recognisable in the headline or the caption's first line, but the post must still be useful and about the business. Do not state facts about the trend that are not given here.",
    trend.hashtags.length ? `- Start the hashtags with the strongest of these trend tags: ${trend.hashtags.slice(0, 8).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Lines for the storyboard prompt. */
export function trendVisualBrief(trend: GenerationTrend): string {
  return [
    `LIVE TREND: "${trend.title}" (${trend.format}). Visual direction: ${trend.visualIdea}`,
    trend.format === "meme" && trend.formatNotes
      ? `Echo the meme's structure (${trend.formatNotes}) with an ORIGINAL photo; never reproduce the meme image or any real person from it.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Trend tags first (up to 4), then the script's own, de-duplicated, at most 12. */
export function mergeTrendHashtags(own: string[], trend: GenerationTrend | undefined): string[] {
  if (!trend) return own;
  const clean = (t: string) => t.trim().replace(/^#+/, "").replace(/\s+/g, "").toLowerCase();
  const out: string[] = [];
  for (const t of [...trend.hashtags.slice(0, 4), ...own].map(clean)) if (t.length >= 2 && t.length <= 40 && !out.includes(t)) out.push(t);
  return out.slice(0, 12);
}
