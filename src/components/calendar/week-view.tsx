"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ScorePill } from "@/components/shared/badges";
import type { CalendarItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { WEEKDAYS, dayNumber, shortDate, weekDates } from "./date-utils";
import { ItemChip } from "./item-chip";

interface Props {
  anchor: string;
  today: string;
  itemsByDate: Map<string, CalendarItem[]>;
  onItemClick: (item: CalendarItem) => void;
  onDayClick: (date: string) => void;
  onMove: (itemId: string, date: string) => void;
}

const SLOTS = [
  { key: "morning", label: "Morning", test: (t?: string) => !!t && t < "12:00" },
  { key: "afternoon", label: "Afternoon", test: (t?: string) => !!t && t >= "12:00" && t < "17:00" },
  { key: "evening", label: "Evening", test: (t?: string) => !!t && t >= "17:00" },
  { key: "unscheduled", label: "Anytime", test: (t?: string) => !t },
];

export function WeekView({ anchor, today, itemsByDate, onItemClick, onDayClick, onMove }: Props) {
  const days = weekDates(anchor);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overDate, setOverDate] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <div className="grid min-w-[840px] grid-cols-7">
        {days.map((date) => {
          const items = [...(itemsByDate.get(date) ?? [])].sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99"));
          const isToday = date === today;
          return (
            <div
              key={date}
              onClick={() => onDayClick(date)}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (overDate !== date) setOverDate(date);
              }}
              onDragLeave={() => setOverDate((d) => (d === date ? null : d))}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/sitare-item") || draggingId;
                setOverDate(null);
                setDraggingId(null);
                if (id) onMove(id, date);
              }}
              className={cn("group/day flex min-h-[420px] cursor-pointer flex-col border-r border-border last:border-r-0", overDate === date && "bg-primary/10 ring-1 ring-inset ring-primary/50", date < today && "bg-surface/30")}
            >
              <div className={cn("flex items-center justify-between border-b border-border px-2.5 py-2", isToday && "bg-primary/10")}>
                <div>
                  <div className="text-[10.5px] uppercase tracking-wide text-muted-foreground">{WEEKDAYS[days.indexOf(date)]}</div>
                  <div className={cn("text-sm font-semibold tabular", isToday && "text-primary")}>{dayNumber(date)}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10.5px] text-muted-foreground">{shortDate(date)}</div>
                  <div className="text-[10.5px] text-muted-foreground tabular">{items.length} post{items.length === 1 ? "" : "s"}</div>
                </div>
              </div>
              <div className="flex-1 space-y-3 p-2">
                {SLOTS.map((slot) => {
                  const slotItems = items.filter((i) => slot.test(i.time));
                  if (!slotItems.length && slot.key === "unscheduled") return null;
                  return (
                    <div key={slot.key}>
                      <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/80">{slot.label}</div>
                      {slotItems.length === 0 ? (
                        <div className="rounded-sm border border-dashed border-border/60 px-1.5 py-1 text-[10px] text-muted-foreground/50">—</div>
                      ) : (
                        <div className="space-y-1">
                          {slotItems.map((item) => (
                            <div key={item.id} className="space-y-0.5">
                              <ItemChip
                                item={item}
                                showTime
                                dragging={draggingId === item.id}
                                onClick={() => onItemClick(item)}
                                onDragStart={(e) => {
                                  e.dataTransfer.setData("text/sitare-item", item.id);
                                  e.dataTransfer.effectAllowed = "move";
                                  setDraggingId(item.id);
                                }}
                                onDragEnd={() => {
                                  setDraggingId(null);
                                  setOverDate(null);
                                }}
                              />
                              {item.predictedScore !== undefined && (
                                <div className="flex items-center justify-end gap-1 pr-0.5 text-[10px] text-muted-foreground">
                                  predicted <ScorePill score={item.predictedScore} className="min-w-7 px-1 text-[10px]" />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <button type="button" onClick={(e) => { e.stopPropagation(); onDayClick(date); }} className="flex w-full items-center justify-center gap-1 rounded-sm border border-dashed border-border py-1.5 text-[11px] text-muted-foreground opacity-0 transition-opacity hover:bg-accent group-hover/day:opacity-100">
                  <Plus className="size-3" />
                  Add idea
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
