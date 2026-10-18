import type { NavKey } from "@/lib/nav-keys";
import type { ContentCategory, Industry, Platform } from "@/lib/types";

/** A string in both interface languages. */
export interface Localized {
  en: string;
  hi: string;
}

/** A kind of post the generator offers as a one-tap shortcut. */
export interface PostType {
  id: string;
  label: Localized;
  /** What the topic box is filled with: a starting sentence the owner completes. */
  starter: Localized;
  /** One line telling the owner what this post is for. */
  hint: Localized;
}

/** A recurring reason to post: months it applies to, or a fixed date. */
export interface SeasonalTopic {
  id: string;
  /** Months (1–12) the topic is relevant in. */
  months: number[];
  /** `MM-DD` when tied to a day (an awareness day); omitted for a season. */
  date?: string;
  topic: Localized;
}

/**
 * Industry knowledge that is the same for every business of a kind: what to suggest during
 * onboarding, which posts to offer and which to hide, and what is in season. Business-specific
 * facts never live here; they come from the profile.
 */
export interface VerticalPack {
  industry: Industry;
  label: Localized;
  specialties: Localized[];
  services: Localized[];
  audiences: Localized[];
  goals: Localized[];
  /**
   * Sets of options that belong together, by their English label (any mix of specialties, services,
   * audiences and goals). Picking one during onboarding suggests the rest of its sets; see
   * `@/lib/onboarding/suggest`. Optional: a pack without sets simply offers no suggestions.
   */
  suggestionGroups?: string[][];
  /** Photos worth uploading, in priority order. */
  photoChecklist: { key: string; label: Localized }[];
  postTypes: PostType[];
  /** Content categories not offered for this kind of business (advertising rules). */
  hiddenCategories: ContentCategory[];
  defaultPlatforms: Platform[];
  seasonal: SeasonalTopic[];
  /** Interface mode a business of this kind starts in, until the owner picks one. */
  defaultTheme: "light" | "dark";
  /** Brand colour used until the business has chosen its own. */
  defaultColor: string | null;
  /** Navigation labels in this business's own words ("Clinic photos" rather than "Brand Assets"). */
  vocabulary: Partial<Record<NavKey, Localized>>;
  /** True when the owner is addressed as "Dr." (clinics). */
  honorific: boolean;
}
