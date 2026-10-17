/**
 * Optional: imports public holidays from Calendarific into the LocalEvent table.
 *
 *   CALENDARIFIC_API_KEY=… npm run trends:import-events -- --year 2027 [--state IN-MH]
 *
 * country=IN; with --state the call adds location=in-<xx> to pick up state holidays. Curated events
 * win: a holiday whose name already exists in the bundled calendar is skipped. Imported rows get
 * conservative defaults (lead 14 days, peak 2) and sensitivity "solemn" for memorial-type names.
 * Dates come from Calendarific; review them before trusting a new year.
 */
import "dotenv/config";
import { BUNDLED_EVENTS, type LocalEvent } from "../src/lib/trend-intel/events";
import { slug } from "../src/lib/trend-intel/geo";
import { getTrendStore } from "../src/lib/trend-intel/store";
import { arg } from "./cli-args";

interface CalendarificHoliday {
  name: string;
  description?: string;
  date: { iso: string };
  type?: string[];
  primary_type?: string;
}

const SOLEMN = /\b(martyr|good friday|muharram|ashura|memorial|death|remembrance|pitru|shraddh|gandhi)\b/i;

export function mapHolidays(holidays: CalendarificHoliday[], year: number, state?: string, existingNames: Set<string> = new Set()): LocalEvent[] {
  const out: LocalEvent[] = [];
  for (const h of holidays) {
    const key = slug(h.name);
    if (existingNames.has(key)) continue;
    const date = h.date.iso.slice(0, 10);
    const national = (h.type ?? []).some((t) => /national/i.test(t));
    out.push({
      id: `calendarific-${year}-${state ?? "in"}-${key}`,
      name: h.name,
      aliases: [],
      kind: national ? "national" : /observance/i.test(h.primary_type ?? "") ? "observance" : "festival",
      states: national || !state ? [] : [state],
      cities: [],
      startDate: date,
      endDate: date,
      year,
      leadDays: 14,
      peakDays: 2,
      industryAffinity: {},
      sensitivity: SOLEMN.test(h.name) ? "solemn" : "celebration",
      source: "calendarific",
    });
  }
  return out;
}

async function main() {
  const key = process.env.CALENDARIFIC_API_KEY;
  if (!key) throw new Error("CALENDARIFIC_API_KEY is not set");
  const year = Number(arg("year", String(new Date().getFullYear())));
  const state = arg("state");
  const params = new URLSearchParams({ api_key: key, country: "IN", year: String(year) });
  if (state) params.set("location", state.toLowerCase());
  const res = await fetch(`https://calendarific.com/api/v2/holidays?${params}`);
  if (!res.ok) throw new Error(`Calendarific answered ${res.status}`);
  const json = (await res.json()) as { response?: { holidays?: CalendarificHoliday[] } };
  const existing = new Set(BUNDLED_EVENTS.map((e) => slug(e.name)));
  const events = mapHolidays(json.response?.holidays ?? [], year, state, existing);
  const store = await getTrendStore();
  if (store.kind === "memory") {
    console.log(`Fetched ${events.length} new events, but no database is configured; nothing saved.`);
    return;
  }
  await store.putLocalEvents(events);
  console.log(`Imported ${events.length} events for ${year}${state ? ` (${state})` : ""}.`);
}

if (process.argv[1]?.includes("import-calendarific")) main().catch((e) => (console.error(e), process.exit(1)));
