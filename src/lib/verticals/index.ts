/**
 * Vertical packs: industry-level knowledge (suggested services, post types, seasons, photo
 * checklist) used by onboarding, the generator and Ideas. See `docs/plans/ONBOARDING.md` §6.
 */
import type { ContentCategory, Industry } from "@/lib/types";
import { AYURVEDA } from "./ayurveda";
import { DENTAL } from "./dental";
import { GENERAL_PHYSICIAN } from "./general-physician";
import { genericPack } from "./generic";
import { HOMEOPATHY } from "./homeopathy";
import { PHYSIO } from "./physio";
import { SKIN_HAIR } from "./skin-hair";
import type { Localized, SeasonalTopic, VerticalPack } from "./types";

export type { Localized, PostType, SeasonalTopic, VerticalPack } from "./types";

const PACKS: Partial<Record<Industry, VerticalPack>> = {
  "healthcare-skin": SKIN_HAIR,
  "healthcare-physician": GENERAL_PHYSICIAN,
  "healthcare-dental": DENTAL,
  "healthcare-physio": PHYSIO,
  "healthcare-homeopathy": HOMEOPATHY,
  "healthcare-ayurveda": AYURVEDA,
};

/** The pack for an industry; industries without their own get the generic one. */
export function getVertical(industry: Industry): VerticalPack {
  return PACKS[industry] ?? genericPack(industry);
}

/** True when the industry has a purpose-built pack (not the generic fallback). */
export function hasVerticalPack(industry: Industry): boolean {
  return industry in PACKS;
}

export function pick(text: Localized, locale: "en" | "hi"): string {
  return text[locale];
}

/** Content categories a business of this kind is offered. */
export function allowedCategories(industry: Industry, all: ContentCategory[]): ContentCategory[] {
  const hidden = new Set(getVertical(industry).hiddenCategories);
  return all.filter((c) => !hidden.has(c));
}

/**
 * Topics worth posting about on `date`: awareness days within `windowDays` ahead first (soonest
 * first), then the season's topics. Newest context first, at most `limit`.
 */
export function seasonalTopics(industry: Industry, date: Date, limit = 5, windowDays = 14): SeasonalTopic[] {
  const pack = getVertical(industry);
  const month = date.getUTCMonth() + 1;
  const year = date.getUTCFullYear();
  const day = Date.UTC(year, date.getUTCMonth(), date.getUTCDate());

  const upcoming = pack.seasonal
    .filter((s) => s.date)
    .map((s) => {
      const [m, d] = s.date!.split("-").map(Number);
      let at = Date.UTC(year, m - 1, d);
      if (at < day) at = Date.UTC(year + 1, m - 1, d);
      return { topic: s, inDays: Math.round((at - day) / 86_400_000) };
    })
    .filter((x) => x.inDays <= windowDays)
    .sort((a, b) => a.inDays - b.inDays)
    .map((x) => x.topic);

  const inSeason = pack.seasonal.filter((s) => !s.date && s.months.includes(month));
  return [...upcoming, ...inSeason].slice(0, limit);
}
