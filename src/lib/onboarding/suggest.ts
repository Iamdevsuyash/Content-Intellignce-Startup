/**
 * "Suggested for you" on the offering step: picking an option surfaces the options that belong with
 * it, and every further pick sharpens the list. Pure (no I/O) so the form and the tests share it.
 */
import type { VerticalPack } from "@/lib/verticals";

export const OFFERING_FIELDS = ["specialties", "services", "audiences", "goals"] as const;
export type OfferingField = (typeof OFFERING_FIELDS)[number];
export type OfferingChoices = Record<OfferingField, string[]>;

/** The pack's suggestion groups in the interface language; labels the pack does not list are dropped. */
export function localizedGroups(pack: VerticalPack, locale: "en" | "hi"): string[][] {
  const inLocale = new Map<string, string>();
  for (const field of OFFERING_FIELDS) for (const item of pack[field]) inLocale.set(item.en, item[locale]);
  return (pack.suggestionGroups ?? []).map((group) => group.map((en) => inLocale.get(en)).filter((label): label is string => label !== undefined));
}

/**
 * Up to `limit` unpicked options per field, best first. An option scores one point for every picked
 * option it shares a group with, so it climbs as more of its neighbours are picked; ties keep the
 * order of `options`. Custom (typed-in) picks are in no group and so do not count.
 */
export function suggestRelated(groups: string[][], options: OfferingChoices, picked: OfferingChoices, limit = 3): OfferingChoices {
  const chosen = new Set(OFFERING_FIELDS.flatMap((f) => picked[f]));
  const score = new Map<string, number>();
  for (const group of groups) {
    const hits = group.filter((label) => chosen.has(label)).length;
    if (!hits) continue;
    for (const label of group) if (!chosen.has(label)) score.set(label, (score.get(label) ?? 0) + hits);
  }

  const result = {} as OfferingChoices;
  for (const field of OFFERING_FIELDS) {
    result[field] = options[field]
      .map((label, order) => ({ label, order, points: score.get(label) ?? 0 }))
      .filter((o) => o.points > 0)
      .sort((a, b) => b.points - a.points || a.order - b.order)
      .slice(0, limit)
      .map((o) => o.label);
  }
  return result;
}
