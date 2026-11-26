import type { Workspace, WorkspaceLocation } from "@/lib/types";
import { customerLanguagesFor, wantsHinglish } from "@/lib/workspace/language";
import { defaultLanguages } from "./location/pincode";
import { cityRegionKey, parseLocation } from "./location/resolve";
import type { TrendPlace } from "./location/types";

/**
 * Trend regions, most general first: "IN" for a country, "IN-UP" (ISO 3166-2) for a state and
 * "IN-UP:varanasi" for a city. Country-level sources serve "IN"; Google Trends and the calendars
 * also serve states; the festival calendar and local weather serve cities.
 */
export const DEFAULT_COUNTRY = "IN";

export function defaultCountry(): string {
  return (process.env.TRENDS_DEFAULT_COUNTRY || DEFAULT_COUNTRY).toUpperCase();
}

/**
 * Where a workspace is, for the trend fetcher: its confirmed or seeded service area
 * (`WorkspaceLocation`), otherwise its free-text location read with the static tables.
 */
export function placeOf(workspace: Pick<Workspace, "location">, area?: WorkspaceLocation | null): TrendPlace | null {
  if (area?.stateCode && area.cityCanonical) {
    return { key: cityRegionKey(area.stateCode, area.cityCanonical), city: area.cityCanonical, stateCode: area.stateCode, lat: area.lat, lng: area.lng, languages: area.customerLanguages };
  }
  const parsed = parseLocation(workspace.location);
  if (!parsed.city || !parsed.regionCode) return null;
  return { key: cityRegionKey(parsed.regionCode, parsed.city), city: parsed.city, stateCode: parsed.regionCode, languages: defaultLanguages(parsed.regionCode) };
}

/**
 * Whether this business sees its trend ideas in Hinglish: its post language plus the languages its
 * customers speak (the service area's list, else onboarding's plus the location's defaults).
 */
export function showsTrendsInHinglish(workspace: Pick<Workspace, "location" | "brand" | "details">, area?: WorkspaceLocation | null): boolean {
  const languages = customerLanguagesFor(workspace, area, area ? [] : (placeOf(workspace, null)?.languages ?? []));
  return wantsHinglish(workspace.brand.language, languages);
}

/** The country, and for an Indian business its state and city regions. */
export function regionsForWorkspace(workspace: Pick<Workspace, "location">, area?: WorkspaceLocation | null): string[] {
  const country = defaultCountry();
  if (country !== "IN") return [country];
  const place = placeOf(workspace, area);
  return place ? [country, place.stateCode, place.key] : [country];
}

export function isCountryRegion(region: string) {
  return /^[A-Z]{2}$/.test(region);
}

export function isStateRegion(region: string) {
  return /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(region);
}

export function isCityRegion(region: string) {
  return region.includes(":");
}
