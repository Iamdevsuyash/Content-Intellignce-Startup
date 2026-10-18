import type { TrendLabel } from "@/lib/types";

/** Trend label from score, week-over-week growth and competition (all 0-100 except growth %). See docs/research/DATA_SOURCES.md §4. */
export function trendLabel(score: number, growth: number, competition: number): TrendLabel {
  if (growth >= 60 && score >= 70) return "Exploding";
  if (competition <= 35 && growth >= 25) return "Early Opportunity";
  if (growth >= 30) return "Growing";
  return "Rising";
}

/** `0.30·Trend + 0.25·min(Growth/90,1)·100 + 0.20·(100−Competition) + 0.25·Relevance`, 0-100. */
export function trendOpportunity(score: number, growth: number, competition: number, relevance: number) {
  const g = Math.min(Math.max(growth / 90, 0), 1) * 100;
  return Math.round(Math.min(Math.max(score * 0.3 + g * 0.25 + (100 - competition) * 0.2 + relevance * 0.25, 0), 100));
}
