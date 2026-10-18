import type { LocalEvent, TrendSignalInput } from "@/lib/types";
import { BUNDLED_EVENTS, eventAppliesTo, isUpcoming } from "../events";
import { normaliseKey } from "../normalise";
import type { TrendSource } from "./types";

/**
 * Festivals and local events from Sitare's own calendar (data/local-events plus LocalEvent rows):
 * national ones for the country, regional ones for their states, and city ones (Ganesh Chaturthi in
 * Pune, Chhath in Varanasi) for the cities of the businesses. No network, no key. Complements
 * Calendarific, which is keyed and covers official holidays.
 */
export const festivalsSource: TrendSource = {
  id: "festivals",
  minIntervalHours: 12,
  enabled: () => process.env.TRENDS_FESTIVALS_DISABLED !== "true",
  supports: () => true,
  async fetch({ region, now, localEvents }) {
    return festivalSignals(localEvents ?? BUNDLED_EVENTS, region, now.getTime());
  },
};

export function festivalSignals(events: LocalEvent[], region: string, now: number): TrendSignalInput[] {
  return events
    .filter((e) => eventAppliesTo(e, region) && isUpcoming(e, now))
    .map((e) => ({
      source: "festivals" as const,
      // The date is part of the key: the same festival next year is a new event.
      key: `${normaliseKey(e.name)} ${e.startDate}`,
      title: e.name,
      kind: "seasonal" as const,
      region,
      language: "en",
      traffic: 0,
      newsItems: [],
      eventDate: e.startDate,
    }));
}
