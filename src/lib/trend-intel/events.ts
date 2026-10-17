/**
 * Local events and festivals: the data model, geography matching, and the pure conversion to
 * `TrendSignal`s. The calendar source (`sources/calendar.ts`) is a thin wrapper around this.
 *
 * Dates are calendar dates in India (IST). Momentum rises as the event approaches:
 *   momentum = 100 · (1 − daysToStart / leadDays), clamped to [0, 100]; 100 inside `peakDays`
 *   and while the event is running.
 */
import events2026 from "../../../data/local-events/2026.json";
import events2027 from "../../../data/local-events/2027.json";
import { geoKeyChain, slug } from "./geo";
import { signalId } from "./text";
import type { GeoLevel, LocalityLevel, ResolvedLocation, Sensitivity, TrendSignal } from "./types";

export type EventKind = "festival" | "national" | "observance" | "local";

export interface LocalEvent {
  id: string;
  name: string;
  aliases: string[];
  kind: EventKind;
  /** ISO 3166-2 codes (IN-WB). Empty together with `cities` = national. */
  states: string[];
  /** City slugs (kolkata). Matches beat state matches. */
  cities: string[];
  /** YYYY-MM-DD, India time. */
  startDate: string;
  endDate: string;
  year: number;
  /** Start showing this many days before `startDate`. */
  leadDays: number;
  /** Momentum is pinned to 100 this many days before the start. */
  peakDays: number;
  /** Industry → 0..1 (how naturally that industry can join in). */
  industryAffinity: Record<string, number>;
  sensitivity: Sensitivity;
  source: string;
}

/** Bundled calendar. Add a file per year and list it here; the DB (`LocalEvent`) can extend it. */
export const BUNDLED_EVENTS: LocalEvent[] = [...(events2026 as LocalEvent[]), ...(events2027 as LocalEvent[])];

const DAY_MS = 86_400_000;
const IST = "+05:30";
export const eventStartMs = (e: Pick<LocalEvent, "startDate">) => Date.parse(`${e.startDate}T00:00:00${IST}`);
/** The event runs through the end of its last day. */
export const eventEndMs = (e: Pick<LocalEvent, "endDate">) => Date.parse(`${e.endDate}T00:00:00${IST}`) + DAY_MS;

export interface EventMatch {
  level: Extract<LocalityLevel, "city" | "region" | "country">;
  geoLevel: GeoLevel;
}

/** How an event applies to a location: city > state > national, or null when it does not apply. */
export function matchEventLocation(event: Pick<LocalEvent, "states" | "cities">, location: ResolvedLocation): EventMatch | null {
  const city = slug(location.city);
  if (event.cities.length && city && event.cities.map(slug).includes(city)) return { level: "city", geoLevel: "city" };
  if (event.states.length && location.regionCode && event.states.includes(location.regionCode)) return { level: "region", geoLevel: "state" };
  if (!event.states.length && !event.cities.length) return { level: "country", geoLevel: "country" };
  return null;
}

export interface EventTiming {
  daysToStart: number;
  running: boolean;
  momentum: number;
}

/** Timing relative to `now`, or null when the event is over or not yet within its lead time. */
export function eventTiming(event: Pick<LocalEvent, "startDate" | "endDate" | "leadDays" | "peakDays">, now: number): EventTiming | null {
  const start = eventStartMs(event);
  const end = eventEndMs(event);
  if (now >= end) return null;
  const daysToStart = (start - now) / DAY_MS;
  const running = now >= start;
  if (!running && daysToStart > event.leadDays) return null;
  if (running || daysToStart <= event.peakDays) return { daysToStart: Math.max(0, daysToStart), running, momentum: 100 };
  const momentum = Math.max(0, Math.min(100, 100 * (1 - daysToStart / event.leadDays)));
  return { daysToStart, running, momentum: Math.round(momentum) };
}

const dayLabel = (n: number) => (n < 1 ? "today" : n < 2 ? "tomorrow" : `in ${Math.ceil(n)} days`);

/** Calendar signals for a location at `now`. Pure. */
export function eventSignals(events: LocalEvent[], location: ResolvedLocation, industry: string, now: number): TrendSignal[] {
  const fetchedAt = new Date(now).toISOString();
  const chain = geoKeyChain(location);
  const out: TrendSignal[] = [];
  // When several rows describe the same festival (city + national), keep the most local.
  const best = new Map<string, { event: LocalEvent; match: EventMatch }>();
  for (const event of events) {
    const match = matchEventLocation(event, location);
    if (!match) continue;
    const key = slug(event.name);
    const prev = best.get(key);
    const rank = (m: EventMatch) => ({ city: 0, region: 1, country: 2 })[m.level];
    if (!prev || rank(match) < rank(prev.match)) best.set(key, { event, match });
  }
  let i = 0;
  for (const { event, match } of best.values()) {
    const timing = eventTiming(event, now);
    if (!timing) continue;
    const localityName = match.level === "city" ? location.city : match.level === "region" ? location.region || location.country : location.countryName;
    const geoKey = match.level === "city" ? chain[chain.length - 1] : match.level === "region" ? (location.regionCode ?? chain[0]) : chain[0];
    out.push({
      id: signalId("calendar", event.name),
      source: "calendar",
      kind: "event",
      title: event.name,
      summary: `${event.name} ${timing.running ? "is on now" : `starts ${dayLabel(timing.daysToStart)}`} (${event.startDate}${event.endDate !== event.startDate ? ` to ${event.endDate}` : ""}).`,
      hashtags: [event.name, ...event.aliases].map((a) => a.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "")).filter((t) => t.length >= 2 && t.length <= 40).slice(0, 6),
      locality: { level: match.level, name: localityName },
      metrics: { intensity: timing.momentum, rank: ++i },
      format: "festival post",
      publishedAt: undefined,
      fetchedAt,
      geoLevel: match.geoLevel,
      geoKey,
      sensitivity: event.sensitivity,
      affinity: event.industryAffinity[industry] ?? 0.4,
    });
  }
  return out;
}

/** Lowercased names and aliases of every event, for the safety allowlist. */
export function festivalAllowlist(events: Pick<LocalEvent, "name" | "aliases">[]): string[] {
  return [...new Set(events.flatMap((e) => [e.name, ...e.aliases]).map((s) => s.toLowerCase().trim()).filter((s) => s.length >= 3))];
}

/** Bundled events plus any extra rows (from the database), de-duplicated by id. */
export function mergeEvents(extra: LocalEvent[] = []): LocalEvent[] {
  const byId = new Map<string, LocalEvent>();
  for (const e of [...BUNDLED_EVENTS, ...extra]) byId.set(e.id, e);
  return [...byId.values()];
}
