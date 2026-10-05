/** Small deterministic text helpers shared by stage mocks. */
import { INDUSTRIES, type Industry } from "@/lib/types";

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
