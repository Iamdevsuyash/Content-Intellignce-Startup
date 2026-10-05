"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { CalendarItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { WEEKDAYS, dayNumber, monthGrid, sameMonth } from "./date-utils";
import { ItemChip } from "./item-chip";

interface Props {
  monthStart: string;
  today: string;
  itemsByDate: Map<string, CalendarItem[]>;
  onItemClick: (item: CalendarItem) => void;
  onDayClick: (date: string) => void;
  onMove: (itemId: string, date: string) => void;
}

const MAX_VISIBLE = 3;

export function MonthGrid({ monthStart, today, itemsByDate, onItemClick, onDayClick, onMove }: Props) {
  const weeks = monthGrid(monthStart);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [overDate, setOverDate] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="grid grid-cols-7 border-b border-border bg-surface">
        {WEEKDAYS.map((d) => (
          <div key={d} className="px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {d}
          </div>
        ))}
      </div>
      {weeks.map((week, wi) => (
        <div key={wi} className="grid grid-cols-7 border-b border-border last:border-b-0">
          {week.map((date) => {
            const items = itemsByDate.get(date) ?? [];
            const inMonth = sameMonth(date, monthStart);
            const isToday = date === today;
            const isPast = date < today;
            const showAll = expanded === date;
            const visible = showAll ? items : items.slice(0, MAX_VISIBLE);
            return (
              <div
                key={date}
                role="gridcell"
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
                className={cn(
                  "group/cell relative min-h-[104px] cursor-pointer border-r border-border p-1.5 transition-colors last:border-r-0 md:min-h-[120px]",
                  !inMonth && "bg-surface/60 text-muted-foreground",
                  isPast && inMonth && "bg-surface/30",
                  overDate === date && "bg-primary/10 ring-1 ring-inset ring-primary/50",
                  "hover:bg-accent/40",
                )}
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className={cn("inline-flex size-6 items-center justify-center rounded-full text-[12px] tabular", isToday ? "bg-primary font-semibold text-primary-foreground" : inMonth ? "font-medium" : "text-muted-foreground/70")}>{dayNumber(date)}</span>
                  <span className="rounded-sm p-0.5 text-muted-foreground opacity-0 transition-opacity group-hover/cell:opacity-100">
                    <Plus className="size-3.5" />
                  </span>
                </div>
                <div className="space-y-1">
                  {visible.map((item) => (
                    <ItemChip
                      key={item.id}
                      item={item}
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
                  ))}
                  {items.length > MAX_VISIBLE && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpanded(showAll ? null : date);
                      }}
                      className="w-full rounded-sm px-1 py-0.5 text-left text-[10.5px] font-medium text-primary hover:bg-primary/10"
                    >
                      {showAll ? "Show less" : `+${items.length - MAX_VISIBLE} more`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
