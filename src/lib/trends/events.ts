/**
 * Festivals and local events: the bundled calendar (data/local-events/<year>.json, extendable in
 * the LocalEvent table), their timing, and which trend region each one belongs to. Pure.
 *
 * Dates are calendar dates in India (IST). The 2026/27 dates are curated by hand and approximate:
 * verify them against a panchang or an official holiday list (docs/research/TREND_SOURCES.md).
 */
import events2026 from "../../../data/local-events/2026.json";
import events2027 from "../../../data/local-events/2027.json";
import type { LocalEvent } from "@/lib/types";
import { slug } from "./location/resolve";

export const BUNDLED_EVENTS: LocalEvent[] = [...(events2026 as LocalEvent[]), ...(events2027 as LocalEvent[])];

const DAY_MS = 86_400_000;
const IST = "+05:30";
export const eventStartMs = (e: Pick<LocalEvent, "startDate">) => Date.parse(`${e.startDate}T00:00:00${IST}`);
/** The event runs through the end of its last day. */
export const eventEndMs = (e: Pick<LocalEvent, "endDate">) => Date.parse(`${e.endDate}T00:00:00${IST}`) + DAY_MS;

/** Bundled events plus rows from the database, de-duplicated by id (the database wins). */
export function mergeEvents(extra: LocalEvent[] = []): LocalEvent[] {
  const byId = new Map<string, LocalEvent>();
  for (const e of [...BUNDLED_EVENTS, ...extra]) byId.set(e.id, e);
  return [...byId.values()];
}

/** Whether the event is on, or starts within its lead time, at `now`. */
export function isUpcoming(event: Pick<LocalEvent, "startDate" | "endDate" | "leadDays">, now: number): boolean {
  return now < eventEndMs(event) && eventStartMs(event) - now <= event.leadDays * DAY_MS;
}

/**
 * Whether an event belongs to a trend region: `IN` takes national events (no states, no cities),
 * `IN-WB` the events listing that state, `IN-WB:kolkata` the events listing that city (by slug).
 * An event can list both (Ganesh Chaturthi: Maharashtra, and Pune by name); the matcher drops the
 * duplicate.
 */
export function eventAppliesTo(event: Pick<LocalEvent, "states" | "cities">, region: string): boolean {
  const [area, city] = region.split(":");
  if (city) return event.cities.map(slug).includes(city);
  if (/^[A-Z]{2}-/.test(area)) return event.states.includes(area);
  return !event.cities.length && !event.states.length;
}

/** Lowercased names and aliases of every event: festival words the safety filter must not block. */
export function festivalNames(events: Pick<LocalEvent, "name" | "aliases">[] = BUNDLED_EVENTS): string[] {
  return [...new Set(events.flatMap((e) => [e.name, ...e.aliases]).map((s) => s.toLowerCase().trim()).filter((s) => s.length >= 3))];
}

/** Lowercased names and aliases of solemn occasions (Pitru Paksha): mention respectfully, never promote. */
export function solemnNames(events: Pick<LocalEvent, "name" | "aliases" | "sensitivity">[] = BUNDLED_EVENTS): Set<string> {
  return new Set(festivalNames(events.filter((e) => e.sensitivity === "solemn")));
}

/**
 * Celebrations on now or coming up in any of the workspace's regions, soonest first: one-tap topics
 * for Content Ideas while it has no live trends yet. Solemn occasions are left out (no greeting posts).
 */
export function upcomingCelebrations(events: LocalEvent[], regions: string[], now: number, limit = 3): LocalEvent[] {
  return events
    .filter((e) => e.sensitivity === "celebration" && isUpcoming(e, now) && regions.some((r) => eventAppliesTo(e, r)))
    .sort((a, b) => eventStartMs(a) - eventStartMs(b))
    .filter((e, i, list) => list.findIndex((x) => x.name === e.name) === i)
    .slice(0, limit);
}
