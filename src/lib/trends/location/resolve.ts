/**
 * Places a business: free-text location → city and state, PIN code → state, city, coordinates and
 * nearby localities. The static tables answer offline; Open-Meteo geocoding (free, no key) fills
 * gaps. Network helpers never throw.
 */
import { fetchOrThrow } from "../sources/types";
import { defaultLanguages, isPincode, lookupPincode, stateNameOf, type PinLookup } from "./pincode";
import { CITY_REGION, INDIAN_REGIONS } from "./states";
import type { ParsedLocation } from "./types";

const COUNTRY_NAMES: Record<string, string> = { IN: "India", US: "United States", GB: "United Kingdom", AE: "United Arab Emirates", CA: "Canada", AU: "Australia" };

const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

export const slug = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

/** Region key of a city: `IN-MH:pune`. */
export const cityRegionKey = (stateCode: string, city: string) => `${stateCode}:${slug(city)}`;

/**
 * Parses "City, State, Country" with the static tables. Defaults to India. Also reads
 * "Locality, City" ("Koramangala, Bengaluru") when the city is a well-known one, and a state named
 * anywhere in the text ("Lucknow Uttar Pradesh").
 */
export function parseLocation(location: string): ParsedLocation {
  // Tolerate typed input: "<kolkata, westbengal" → city "Kolkata", state "West Bengal".
  const parts = location
    .replace(/[^\p{L}\p{M}\p{N},.\s-]/gu, " ")
    .split(",")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const lower = parts.map((p) => p.toLowerCase());
  let city = parts[0] && CITY_REGION[lower[0]] ? parts[0] : (parts.find((_, i) => CITY_REGION[lower[i]]) ?? parts[0] ?? "");
  const countryPart = lower.find((p) => Object.values(COUNTRY_NAMES).some((n) => n.toLowerCase() === p));
  const country = countryPart ? Object.entries(COUNTRY_NAMES).find(([, n]) => n.toLowerCase() === countryPart)![0] : "IN";
  const squash = (s: string) => s.replace(/[\s-]+/g, "");
  const regionOf = (p: string) => Object.keys(INDIAN_REGIONS).find((r) => squash(r) === squash(p));
  const words = ` ${lower.join(" ")} `;
  const regionName =
    lower.slice(1).map(regionOf).find(Boolean) ??
    CITY_REGION[city.toLowerCase()] ??
    Object.keys(INDIAN_REGIONS).find((r) => words.includes(` ${r} `)) ??
    "";
  // "Lucknow Uttar Pradesh": the state was typed into the city part.
  if (regionName && city.toLowerCase() !== regionName) city = city.replace(new RegExp(`\\s*\\b${regionName}\\b`, "i"), "").trim() || city;
  return {
    city: titleCase(city),
    region: titleCase(regionName),
    regionCode: country === "IN" ? INDIAN_REGIONS[regionName] : undefined,
    country,
  };
}

interface GeoResult {
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string;
  admin1?: string;
  admin2?: string;
}

async function geocode(name: string, count: number, fetchImpl: typeof fetch): Promise<GeoResult[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=${count}&language=en&format=json`;
  const res = await fetchOrThrow(fetchImpl, "open-meteo-geocoding", url);
  return ((await res.json()) as { results?: GeoResult[] }).results ?? [];
}

/** Coordinates of an Indian city, preferring a hit in the given state. Null when unknown or offline. */
export async function geocodeCity(city: string, stateCode: string | undefined, fetchImpl: typeof fetch = fetch): Promise<{ lat: number; lng: number } | null> {
  try {
    const hits = (await geocode(city, 5, fetchImpl)).filter((r) => r.country_code === "IN");
    const hit = hits.find((r) => r.admin1 && INDIAN_REGIONS[r.admin1.toLowerCase()] === stateCode) ?? hits[0];
    return hit ? { lat: hit.latitude, lng: hit.longitude } : null;
  } catch {
    return null;
  }
}

export interface PincodeResolution {
  lookup: PinLookup | null;
  /** Nearby locality / post-office names to offer as chips. */
  localities: string[];
  languages: string[];
}

/** Offline table first; Open-Meteo geocoding fills gaps and supplies locality names. Never throws. */
export async function resolvePincode(pin: string, fetchImpl: typeof fetch = fetch): Promise<PincodeResolution> {
  const clean = pin.trim();
  if (!isPincode(clean)) return { lookup: null, localities: [], languages: defaultLanguages() };
  let lookup = lookupPincode(clean);
  const offices = new Set<string>(lookup?.offices ?? []);
  try {
    const hits = (await geocode(clean, 10, fetchImpl)).filter((r) => r.country_code === "IN");
    for (const h of hits) if (h.name) offices.add(h.name);
    const first = hits[0];
    if (first) {
      const code = first.admin1 ? INDIAN_REGIONS[first.admin1.toLowerCase()] : undefined;
      if (!lookup && code) {
        lookup = { pincode: clean, stateCode: code, stateName: stateNameOf(code), city: first.admin2 ?? first.name, district: first.admin2, lat: first.latitude, lng: first.longitude, precision: "pin" };
      } else if (lookup && lookup.precision !== "pin" && lookup.lat === undefined) {
        lookup = { ...lookup, lat: first.latitude, lng: first.longitude };
      }
    }
  } catch {
    // The offline table is enough.
  }
  const city = lookup?.city?.toLowerCase();
  return { lookup, localities: [...offices].filter((o) => o.toLowerCase() !== city).slice(0, 12), languages: defaultLanguages(lookup?.stateCode) };
}
