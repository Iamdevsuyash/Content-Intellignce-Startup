/**
 * Calendar source: festivals and local events (Durga Puja in Kolkata, Ganeshotsav in Pune, Onam
 * in Kerala, Diwali everywhere…). No network: the curated calendar bundled with the app, extended
 * by the `LocalEvent` table when it has rows. Momentum rises as the date approaches.
 */
import { eventSignals, mergeEvents } from "../events";
import { getTrendStore } from "../store";
import type { TrendQuery, TrendSource } from "../types";

export const calendarSource: TrendSource = {
  id: "calendar",
  label: "Festival calendar",
  platform: "Calendar",
  async fetch(q: TrendQuery) {
    const now = q.now ?? Date.now();
    let extra: Awaited<ReturnType<Awaited<ReturnType<typeof getTrendStore>>["listLocalEvents"]>> = [];
    try {
      extra = await (await getTrendStore()).listLocalEvents();
    } catch {
      // The bundled calendar is enough on its own.
    }
    const signals = eventSignals(mergeEvents(extra), q.location, q.industry, now).slice(0, q.limit);
    return { signals, via: extra.length ? "bundled+db" : "bundled" };
  },
};
