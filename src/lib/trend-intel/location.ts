/**
 * Turns the free-text business location ("Varanasi, Uttar Pradesh") into what trend sources need:
 * city, state + ISO 3166-2 code (Google Trends sub-national feed), country, language and
 * coordinates (weather / air quality). Geocoding uses Open-Meteo (free, no key); without network
 * the static tables still give city/state/country for India.
 */
import { fetchJson } from "./http";
import type { ResolvedLocation } from "./types";

/** Indian states and union territories → ISO 3166-2 codes used by Google Trends (geo=IN-XX). */
export const INDIAN_REGIONS: Record<string, string> = {
  "andhra pradesh": "IN-AP",
  "arunachal pradesh": "IN-AR",
  assam: "IN-AS",
  bihar: "IN-BR",
  chhattisgarh: "IN-CT",
  goa: "IN-GA",
  gujarat: "IN-GJ",
  haryana: "IN-HR",
  "himachal pradesh": "IN-HP",
  jharkhand: "IN-JH",
  karnataka: "IN-KA",
  kerala: "IN-KL",
  "madhya pradesh": "IN-MP",
  maharashtra: "IN-MH",
  manipur: "IN-MN",
  meghalaya: "IN-ML",
  mizoram: "IN-MZ",
  nagaland: "IN-NL",
  odisha: "IN-OR",
  punjab: "IN-PB",
  rajasthan: "IN-RJ",
  sikkim: "IN-SK",
  "tamil nadu": "IN-TN",
  telangana: "IN-TG",
  tripura: "IN-TR",
  "uttar pradesh": "IN-UP",
  uttarakhand: "IN-UT",
  "west bengal": "IN-WB",
  delhi: "IN-DL",
  "jammu and kashmir": "IN-JK",
  ladakh: "IN-LA",
  puducherry: "IN-PY",
  chandigarh: "IN-CH",
};

/** Well-known Indian cities → state, so the common case works offline. */
const CITY_REGION: Record<string, string> = {
  varanasi: "uttar pradesh",
  lucknow: "uttar pradesh",
  kanpur: "uttar pradesh",
  noida: "uttar pradesh",
  agra: "uttar pradesh",
  prayagraj: "uttar pradesh",
  mumbai: "maharashtra",
  pune: "maharashtra",
  nagpur: "maharashtra",
  bengaluru: "karnataka",
  bangalore: "karnataka",
  hyderabad: "telangana",
  chennai: "tamil nadu",
  coimbatore: "tamil nadu",
  kolkata: "west bengal",
  "new delhi": "delhi",
  delhi: "delhi",
  gurugram: "haryana",
  gurgaon: "haryana",
  jaipur: "rajasthan",
  ahmedabad: "gujarat",
  surat: "gujarat",
  indore: "madhya pradesh",
  bhopal: "madhya pradesh",
  patna: "bihar",
  kochi: "kerala",
  chandigarh: "chandigarh",
  bhubaneswar: "odisha",
  dehradun: "uttarakhand",
};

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
