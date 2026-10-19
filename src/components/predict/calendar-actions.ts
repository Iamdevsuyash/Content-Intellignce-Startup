"use client";

import type { CalendarItem, ContentCategory, ContentFormat, Platform } from "@/lib/types";

export function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export interface AddToCalendarInput {
  title: string;
  platform: Platform;
  format: ContentFormat;
  category: ContentCategory;
  source: CalendarItem["source"];
  predictedScore?: number;
  notes?: string;
  date?: string;
  time?: string;
}

/** POST a new idea to the calendar API. Returns the created item. */
export async function addToCalendar(input: AddToCalendarInput): Promise<CalendarItem> {
  const item: Omit<CalendarItem, "workspaceId"> = {
    id: `cal_${Date.now()}`,
    title: input.title.slice(0, 200),
    date: input.date ?? tomorrowISO(),
    time: input.time ?? "19:00",
    platform: input.platform,
    format: input.format,
    category: input.category,
    status: "idea",
    source: input.source,
    predictedScore: input.predictedScore !== undefined ? Math.round(input.predictedScore) : undefined,
    notes: input.notes,
  };
  const res = await fetch("/api/calendar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(item) });
  const json = (await res.json()) as { data?: CalendarItem[]; error?: string };
  if (!res.ok || !json.data?.[0]) throw new Error(json.error ?? "Could not add to calendar");
  return json.data[0];
}
