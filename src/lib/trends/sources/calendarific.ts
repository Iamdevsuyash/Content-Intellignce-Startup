import type { TrendSignalInput } from "@/lib/types";
import { normaliseKey } from "../normalise";
import { fetchOrThrow, type TrendSource } from "./types";

/** How far ahead festivals and holidays are stored. */
const LOOKAHEAD_DAYS = 60;

interface CalendarificHoliday {
  name?: string;
  description?: string;
  date?: { iso?: string };
  type?: string[];
}

/**
 * Calendarific — national, state and religious holidays. Free tier: 500 calls/month with
 * attribution, so each region is fetched at most weekly (one call, two around new year).
 * Enabled only when CALENDARIFIC_API_KEY is set.
 */
export const calendarificSource: TrendSource = {
  id: "calendar",
  minIntervalHours: 24 * 6,
  enabled: () => Boolean(process.env.CALENDARIFIC_API_KEY),
  supports: (region) => /^[A-Z]{2}(-[A-Z0-9]{1,3})?$/.test(region),
  async fetch({ region, now, fetch }) {
    const [country, state] = region.split("-");
    const until = new Date(now.getTime() + LOOKAHEAD_DAYS * 86_400_000);
    const years = [...new Set([now.getUTCFullYear(), until.getUTCFullYear()])];
    const out: TrendSignalInput[] = [];
    for (const year of years) {
      const params = new URLSearchParams({ api_key: process.env.CALENDARIFIC_API_KEY!, country, year: String(year) });
      if (state) params.set("location", `${country}-${state}`.toLowerCase());
      const res = await fetchOrThrow(fetch, "calendar", `https://calendarific.com/api/v2/holidays?${params}`);
      out.push(...parseCalendarificHolidays(await res.text(), region, now, until));
    }
    return out;
  },
};

export function parseCalendarificHolidays(body: string, region: string, from: Date, until: Date): TrendSignalInput[] {
  const holidays = (JSON.parse(body) as { response?: { holidays?: CalendarificHoliday[] } }).response?.holidays ?? [];
  const start = from.toISOString().slice(0, 10);
  const end = until.toISOString().slice(0, 10);
  return holidays
    .map((h) => ({ ...h, day: h.date?.iso?.slice(0, 10) }))
    .filter((h): h is typeof h & { name: string; day: string } => Boolean(h.name && h.day && h.day >= start && h.day <= end))
    .map((h) => ({
      source: "calendar" as const,
      // The date is part of the key: the same festival next year is a new event.
      key: `${normaliseKey(h.name)} ${h.day}`,
      title: h.name,
      kind: "seasonal" as const,
      region,
      language: "en",
      traffic: 0,
      newsItems: [],
      eventDate: h.day,
      topic: h.type?.join(", ") || null,
    }));
}
