"use client";

import { Sparkles } from "lucide-react";
import { PlatformIcon } from "@/components/shared/badges";
import { PLATFORM_META, STATUS_META, type CalendarItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { fmtTime } from "./date-utils";

interface Props {
  item: CalendarItem;
  onClick: () => void;
  onDragStart: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  dragging?: boolean;
  showTime?: boolean;
  className?: string;
}

export function ItemChip({ item, onClick, onDragStart, onDragEnd, dragging, showTime, className }: Props) {
  const status = STATUS_META[item.status];
  return (
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`${item.title} · ${status.label}`}
      className={cn(
        "group/chip flex w-full cursor-grab items-center gap-1.5 rounded-sm border border-border/60 bg-surface-raised px-1.5 py-1 text-left text-[11px] leading-tight transition-colors hover:border-primary/40 hover:bg-accent active:cursor-grabbing",
        item.status === "published" && "opacity-75",
        dragging && "opacity-40",
        className,
      )}
      style={{ boxShadow: `inset 2px 0 0 ${status.color}` }}
    >
      <span className="shrink-0" style={{ color: PLATFORM_META[item.platform].color }}>
        <PlatformIcon platform={item.platform} className="size-3" />
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
      {showTime && item.time && <span className="shrink-0 text-[10px] text-muted-foreground tabular">{fmtTime(item.time)}</span>}
      {item.source !== "manual" && <Sparkles className="size-2.5 shrink-0 text-primary" aria-label="AI suggested" />}
    </button>
  );
}
