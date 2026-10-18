import type { Industry, Workspace } from "@/lib/types";

/**
 * Search vocabulary per industry, used to ask news sources for domain stories and as the offline
 * relevance heuristic. Industry-level vocabulary only — business specifics come from the profile.
 */
export const INDUSTRY_TERMS: Record<Industry, string[]> = {
  "healthcare-dental": ["dental", "dentist", "teeth", "oral health"],
  "healthcare-clinic": ["clinic", "doctor", "health", "hospital"],
  "healthcare-skin": ["skin", "dermatologist", "hair fall", "acne", "skincare"],
  "healthcare-physician": ["fever", "flu", "diabetes", "blood pressure", "health check"],
  fitness: ["fitness", "gym", "workout", "yoga"],
  beauty: ["skincare", "beauty", "salon", "cosmetics"],
  "real-estate": ["real estate", "property", "housing", "home loan"],
  education: ["education", "exam", "coaching", "students"],
  restaurant: ["restaurant", "food", "recipe", "cafe"],
  "personal-brand": ["creator", "influencer", "social media"],
  ecommerce: ["ecommerce", "online shopping", "d2c", "sale"],
  finance: ["finance", "investment", "tax", "mutual fund"],
};

export interface TopicQuery {
  /** Industry the query serves; stored on the signal as `topic`. */
  topic: Industry;
  terms: string[];
  /** Cities of the workspaces in this industry (first part of their location), for local-demand queries. */
  places: string[];
}

/** One query per distinct industry across the given workspaces, with the cities they operate in. */
export function topicQueries(workspaces: Pick<Workspace, "industry" | "location">[]): TopicQuery[] {
  const industries = [...new Set(workspaces.map((w) => w.industry))];
  return industries.map((topic) => ({
    topic,
    terms: INDUSTRY_TERMS[topic] ?? [topic.replace(/-/g, " ")],
    places: [...new Set(workspaces.filter((w) => w.industry === topic).map((w) => cityOf(w.location)).filter(Boolean))],
  }));
}

/** "Lucknow, Uttar Pradesh" → "lucknow". */
export function cityOf(location: string): string {
  return (location.split(",")[0] ?? "").trim().toLowerCase();
}

/** Words that describe the business: industry vocabulary, services, audience and description. */
export function workspaceVocabulary(workspace: Workspace): string {
  return [...(INDUSTRY_TERMS[workspace.industry] ?? []), ...workspace.brand.services, workspace.brand.targetAudience, workspace.description].join(" ");
}
