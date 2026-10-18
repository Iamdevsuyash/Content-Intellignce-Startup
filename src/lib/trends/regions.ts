import type { Workspace } from "@/lib/types";
import { tokens } from "./normalise";

/**
 * Trend regions use ISO 3166: "IN" for a country, "IN-UP" for a state. Country-level sources
 * (Google Trends RSS, GDELT) serve "IN"; Calendarific also serves states.
 */
export const DEFAULT_COUNTRY = "IN";

export function defaultCountry(): string {
  return (process.env.TRENDS_DEFAULT_COUNTRY || DEFAULT_COUNTRY).toUpperCase();
}

/** Indian states and union territories → ISO 3166-2 subdivision codes. */
const INDIA_STATES: Record<string, string> = {
  "andhra pradesh": "AP", "arunachal pradesh": "AR", assam: "AS", bihar: "BR", chhattisgarh: "CT", goa: "GA",
  gujarat: "GJ", haryana: "HR", "himachal pradesh": "HP", jharkhand: "JH", karnataka: "KA", kerala: "KL",
  "madhya pradesh": "MP", maharashtra: "MH", manipur: "MN", meghalaya: "ML", mizoram: "MZ", nagaland: "NL",
  odisha: "OR", punjab: "PB", rajasthan: "RJ", sikkim: "SK", "tamil nadu": "TN", telangana: "TG", tripura: "TR",
  "uttar pradesh": "UP", uttarakhand: "UT", "west bengal": "WB", "andaman and nicobar islands": "AN", chandigarh: "CH",
  "dadra and nagar haveli and daman and diu": "DH", delhi: "DL", "jammu and kashmir": "JK", ladakh: "LA",
  lakshadweep: "LD", puducherry: "PY",
};

/** Large cities people often write without their state. */
const INDIA_CITIES: Record<string, string> = {
  mumbai: "MH", pune: "MH", bengaluru: "KA", bangalore: "KA", chennai: "TN", hyderabad: "TG", kolkata: "WB",
  ahmedabad: "GJ", jaipur: "RJ", lucknow: "UP", varanasi: "UP", noida: "UP", gurugram: "HR", gurgaon: "HR",
  "new delhi": "DL", kochi: "KL", indore: "MP", bhopal: "MP", patna: "BR", chandigarh: "CH",
};

/** The country region plus, when the location names an Indian state or city, the state region. */
export function regionsForWorkspace(workspace: Pick<Workspace, "location">): string[] {
  const country = defaultCountry();
  if (country !== "IN") return [country];
  const words = tokens(workspace.location).join(" ");
  const match = (table: Record<string, string>) => Object.entries(table).find(([name]) => ` ${words} `.includes(` ${name} `))?.[1];
  const state = match(INDIA_STATES) ?? match(INDIA_CITIES);
  return state ? [country, `${country}-${state}`] : [country];
}

export function isCountryRegion(region: string) {
  return /^[A-Z]{2}$/.test(region);
}
