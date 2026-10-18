export type { WorkspaceLocation, WorkspaceLocationInput } from "@/lib/types";

/** Free text parsed with the static tables: "Varanasi, Uttar Pradesh" → city, state and ISO code. */
export interface ParsedLocation {
  city: string;
  /** State name, title case; empty when unknown. */
  region: string;
  /** ISO 3166-2 code (IN-UP), when known. */
  regionCode?: string;
  /** ISO 3166-1 alpha-2, e.g. "IN". */
  country: string;
}

/**
 * Where a workspace is, as the trend fetcher needs it: the region keys it belongs to, and for its
 * city the coordinates (weather) and customer languages (queries).
 */
export interface TrendPlace {
  /** `IN-MH:pune` */
  key: string;
  city: string;
  stateCode: string;
  lat?: number;
  lng?: number;
  languages: string[];
}
