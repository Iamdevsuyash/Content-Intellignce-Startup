/**
 * Builds a `WorkspaceLocation` from what the onboarding form knows (PIN lookup + the user's
 * edits) or from the legacy free-text location (backfill). Pure.
 */
import { slug } from "./geo";
import { CITY_ALIASES, defaultLanguages, lookupPincode, METRO_CLUSTERS, stateNameOf, X_WOEID } from "./pincode";
import { parseLocation } from "./location";
import type { WorkspaceLocationInput } from "./types";

export const SERVICE_RADIUS_OPTIONS = [3, 5, 10, 25, 50] as const;
export const DEFAULT_RADIUS_KM = 10;

const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** Preferred spelling of a city: Bangalore → Bengaluru, Gurgaon → Gurugram, Banaras → Varanasi. */
const CANONICAL: Record<string, string> = {
  bangalore: "Bengaluru",
  gurgaon: "Gurugram",
  banaras: "Varanasi",
  benares: "Varanasi",
  kashi: "Varanasi",
  bombay: "Mumbai",
  calcutta: "Kolkata",
  madras: "Chennai",
  allahabad: "Prayagraj",
  mysore: "Mysuru",
  cochin: "Kochi",
  trivandrum: "Thiruvananthapuram",
};

export function canonicalCity(city: string): string {
  const key = city.trim().toLowerCase();
  return CANONICAL[key] ?? titleCase(city.trim());
}

export interface LocationFormInput {
  pincode?: string;
  stateCode?: string;
  city?: string;
  district?: string;
  locality?: string;
  languages?: string[];
  serviceRadiusKm?: number;
  lat?: number;
  lng?: number;
  /** True when the owner pressed "confirm". */
  confirm?: boolean;
  now?: number;
}

const LANG = /^[a-z]{2,3}$/;

/** Returns null when there is not enough to place the business (no city and no resolvable PIN). */
export function buildWorkspaceLocation(input: LocationFormInput): WorkspaceLocationInput | null {
  const pin = input.pincode?.trim();
  const found = pin ? lookupPincode(pin) : null;
  const stateCode = input.stateCode ?? found?.stateCode;
  const city = (input.city?.trim() || found?.city || "").trim();
  if (!stateCode || !city) return null;
  const cityCanonical = canonicalCity(city);
  const citySlug = slug(cityCanonical);
  const languages = (input.languages ?? []).map((l) => l.trim().toLowerCase()).filter((l) => LANG.test(l));
  const radius = SERVICE_RADIUS_OPTIONS.includes(input.serviceRadiusKm as never) ? (input.serviceRadiusKm as number) : DEFAULT_RADIUS_KM;
  return {
    isPrimary: true,
    countryCode: "IN",
    stateCode,
    stateName: stateNameOf(stateCode),
    district: input.district?.trim() || found?.district,
    city,
    cityCanonical,
    locality: input.locality?.trim() || undefined,
    pincode: found ? found.pincode : undefined,
    lat: input.lat ?? found?.lat,
    lng: input.lng ?? found?.lng,
    geoSource: found ? "pincode" : "manual",
    customerLanguages: languages.length ? [...new Set(languages)] : defaultLanguages(stateCode),
    serviceRadiusKm: radius,
    metroCluster: METRO_CLUSTERS[citySlug],
    xWoeid: X_WOEID[citySlug],
    confirmedAt: input.confirm ? new Date(input.now ?? Date.now()).toISOString() : null,
  };
}

/** Existing workspaces: derive an unconfirmed location from the free-text one. */
export function locationFromFreeText(text: string): WorkspaceLocationInput | null {
  const parsed = parseLocation(text);
  if (!parsed.city || !parsed.regionCode) return null;
  const built = buildWorkspaceLocation({ stateCode: parsed.regionCode, city: parsed.city, confirm: false });
  return built ? { ...built, geoSource: "backfill", confirmedAt: null } : null;
}

export { CITY_ALIASES };
