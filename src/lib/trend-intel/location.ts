/**
 * Turns the free-text business location ("Varanasi, Uttar Pradesh") into what trend sources need:
 * city, state + ISO 3166-2 code (Google Trends sub-national feed), country, language and
 * coordinates (weather / air quality). Geocoding uses Open-Meteo (free, no key); without network
 * the static tables still give city/state/country for India.
 */
import { slug } from "./geo";
import { fetchJson } from "./http";
import { CITY_ALIASES, CITY_SUBREDDITS, defaultLanguages, isPincode, lookupPincode, METRO_CLUSTERS, NATIVE_CITY_NAMES, newsEditionFor, stateNameOf, X_WOEID, type PinLookup } from "./pincode";
import { CITY_REGION, INDIAN_REGIONS } from "./regions";
import type { NewsTarget, ResolvedLocation, SourceTargets, WorkspaceLocation } from "./types";

export { INDIAN_REGIONS };

const COUNTRY_NAMES: Record<string, string> = { IN: "India", US: "United States", GB: "United Kingdom", AE: "United Arab Emirates", CA: "Canada", AU: "Australia" };
const COUNTRY_HL: Record<string, string> = { IN: "en-IN", US: "en-US", GB: "en-GB", AE: "en-AE", CA: "en-CA", AU: "en-AU" };

const titleCase = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

interface GeoResult {
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string;
  country?: string;
  admin1?: string;
  timezone?: string;
}

/** Offline part: parse "City, State, Country" with the static tables. Defaults to India. */
export function parseLocation(location: string): ResolvedLocation {
  // Tolerate typed input: "<kolkata, westbengal" → city "Kolkata", state "West Bengal".
  const parts = location
    .replace(/[^\p{L}\p{M}\p{N},.\s-]/gu, " ")
    .split(",")
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const city = parts[0] ?? "";
  const lower = parts.map((p) => p.toLowerCase());
  const countryPart = lower.find((p) => Object.values(COUNTRY_NAMES).some((n) => n.toLowerCase() === p));
  const country = countryPart ? Object.entries(COUNTRY_NAMES).find(([, n]) => n.toLowerCase() === countryPart)![0] : "IN";
  const squash = (s: string) => s.replace(/[\s-]+/g, "");
  const regionOf = (p: string) => Object.keys(INDIAN_REGIONS).find((r) => squash(r) === squash(p));
  const regionName = lower.slice(1).map(regionOf).find(Boolean) ?? CITY_REGION[city.toLowerCase()] ?? "";
  return {
    city: titleCase(city),
    region: titleCase(regionName),
    regionCode: country === "IN" ? INDIAN_REGIONS[regionName] : undefined,
    country,
    countryName: COUNTRY_NAMES[country] ?? country,
    hl: COUNTRY_HL[country] ?? "en-US",
  };
}

/** Full resolution with geocoding (coordinates, state for unknown cities). Never throws. */
export async function resolveLocation(location: string, signal?: AbortSignal): Promise<ResolvedLocation> {
  const base = parseLocation(location);
  if (!base.city) return base;
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(base.city)}&count=5&language=en&format=json`;
    const json = await fetchJson<{ results?: GeoResult[] }>(url, { ttlMs: 7 * 24 * 3600_000, signal, timeoutMs: 8_000 });
    const results = json.results ?? [];
    const hit = results.find((r) => r.country_code === base.country) ?? results[0];
    if (!hit) return base;
    const country = hit.country_code ?? base.country;
    const region = base.region || hit.admin1 || "";
    return {
      ...base,
      region,
      regionCode: country === "IN" ? INDIAN_REGIONS[region.toLowerCase()] : base.regionCode,
      country,
      countryName: hit.country ?? COUNTRY_NAMES[country] ?? country,
      hl: COUNTRY_HL[country] ?? base.hl,
      latitude: hit.latitude,
      longitude: hit.longitude,
      timezone: hit.timezone,
    };
  } catch {
    return base;
  }
}

/* ------------------------------------------------------------------------------------------ */
/* Hyper-local resolution (v2)                                                                 */
/* ------------------------------------------------------------------------------------------ */

const REGION_NAME_BY_CODE: Record<string, string> = Object.fromEntries(Object.entries(INDIAN_REGIONS).map(([name, code]) => [code, titleCase(name)]));

/** `["IN", "IN-MH", "IN-MH:pune", "IN-MH:pune:411038"]`, most general first. */
export function hierarchicalGeoKeys(loc: Pick<ResolvedLocation, "country" | "regionCode" | "city" | "pincode">): string[] {
  const keys = [loc.country];
  if (loc.regionCode) keys.push(loc.regionCode);
  const city = slug(loc.city);
  if (city) {
    const cityKey = `${loc.regionCode ?? loc.country}:${city}`;
    keys.push(cityKey);
    if (loc.pincode) keys.push(`${cityKey}:${loc.pincode}`);
  }
  return keys;
}

/** Where each source should look for this place. Pure. */
export function buildSourceTargets(loc: ResolvedLocation): SourceTargets {
  const citySlug = slug(loc.city);
  const languages = loc.languages?.length ? loc.languages : defaultLanguages(loc.regionCode);
  const native = NATIVE_CITY_NAMES[citySlug] ?? [];
  const aliases = CITY_ALIASES[citySlug] ?? [];
  const gl = loc.country;

  const news: NewsTarget[] = [{ hl: loc.hl, gl, ceid: `${gl}:${loc.hl.split("-")[0]}`, lang: loc.hl.split("-")[0], query: `${loc.city} when:3d` }];
  if (gl === "IN") {
    news[0] = { hl: "en-IN", gl, ceid: "IN:en", lang: "en", query: `${loc.city} when:3d` };
    const regional = languages.find((l) => l !== "en" && newsEditionFor(l));
    const edition = regional ? newsEditionFor(regional) : null;
    if (regional && edition) {
      const script = native.find((n) => /[^\u0000-\u007f]/.test(n));
      news.push({ hl: edition.hl, gl, ceid: edition.ceid, lang: regional, query: `${script ?? loc.city} when:3d` });
    }
    if (loc.locality) news.push({ ...news[0], query: `"${loc.locality}" ${loc.city} when:3d` });
  }

  const suggestLang = languages.find((l) => l === "en" || l === "hi" || newsEditionFor(l)) ?? "en";
  return {
    googleNews: news,
    trendsRss: [...(loc.regionCode ? [{ geo: loc.regionCode, level: "state" as const }] : []), { geo: loc.country, level: "country" as const }],
    suggest: { gl: gl.toLowerCase(), hl: suggestLang, place: (loc.locality ?? loc.city).toLowerCase(), extraPlaces: [...native, ...aliases.map((a) => a.toLowerCase())].slice(0, 2) },
    weather: loc.latitude !== undefined && loc.longitude !== undefined ? { latitude: loc.latitude, longitude: loc.longitude } : null,
    reddit: CITY_SUBREDDITS[citySlug] ?? [],
    xWoeid: X_WOEID[citySlug] ? { id: X_WOEID[citySlug], verified: false } : gl === "IN" ? { id: X_WOEID.india, verified: false } : undefined,
  };
}

/** Adds languages, hierarchical keys and per-source targets to a resolved location. Pure. */
export function withTargets(loc: ResolvedLocation): ResolvedLocation {
  const languages = loc.languages?.length ? loc.languages : defaultLanguages(loc.regionCode);
  const full = { ...loc, languages };
  return { ...full, geoKeys: hierarchicalGeoKeys(full), targets: buildSourceTargets(full) };
}

/** The confirmed area of a workspace, as a `ResolvedLocation`. Pure. */
export function locationFromWorkspaceLocation(wl: WorkspaceLocation): ResolvedLocation {
  return withTargets({
    city: wl.cityCanonical || wl.city,
    region: wl.stateName,
    regionCode: wl.stateCode,
    country: wl.countryCode,
    countryName: COUNTRY_NAMES[wl.countryCode] ?? wl.countryCode,
    hl: COUNTRY_HL[wl.countryCode] ?? "en-US",
    latitude: wl.lat,
    longitude: wl.lng,
    timezone: wl.countryCode === "IN" ? "Asia/Kolkata" : undefined,
    district: wl.district,
    locality: wl.locality,
    pincode: wl.pincode,
    languages: wl.customerLanguages,
    serviceRadiusKm: wl.serviceRadiusKm,
  });
}

/**
 * Resolves where a workspace's customers are. Uses the confirmed `WorkspaceLocation` when there
 * is one (no geocoding needed unless coordinates are missing), otherwise the free-text location
 * as before. Never throws.
 */
export async function resolveWorkspaceGeo(workspace: { location: string }, stored: WorkspaceLocation | null, signal?: AbortSignal): Promise<ResolvedLocation> {
  if (stored) {
    const loc = locationFromWorkspaceLocation(stored);
    if (loc.latitude !== undefined && loc.longitude !== undefined) return loc;
    const geo = await resolveLocation(`${stored.cityCanonical}, ${stored.stateName}`, signal);
    return withTargets({ ...loc, latitude: geo.latitude, longitude: geo.longitude, timezone: geo.timezone ?? loc.timezone });
  }
  return withTargets(await resolveLocation(workspace.location, signal));
}

export { REGION_NAME_BY_CODE, METRO_CLUSTERS };

export interface PincodeResolution {
  lookup: PinLookup | null;
  /** Nearby locality / post-office names to offer as chips. */
  localities: string[];
  languages: string[];
}

interface PinGeoResult {
  name: string;
  latitude: number;
  longitude: number;
  country_code?: string;
  admin1?: string;
  admin2?: string;
}

/** Offline table first; Open-Meteo geocoding fills gaps and supplies locality names. Never throws. */
export async function resolvePincode(pin: string, signal?: AbortSignal): Promise<PincodeResolution> {
  const clean = pin.trim();
  if (!isPincode(clean)) return { lookup: null, localities: [], languages: defaultLanguages() };
  let lookup = lookupPincode(clean);
  const offices = new Set<string>(lookup?.offices ?? []);
  try {
    const json = await fetchJson<{ results?: PinGeoResult[] }>(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(clean)}&count=10&language=en&format=json`, { ttlMs: 7 * 24 * 3600_000, signal, timeoutMs: 8_000 });
    const hits = (json.results ?? []).filter((r) => r.country_code === "IN");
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
