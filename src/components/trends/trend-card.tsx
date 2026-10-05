"use client";

import { motion } from "framer-motion";
import { CalendarClock, Hash, Layers, Radio, Sparkles, Sun } from "lucide-react";
import { Sparkline } from "@/components/charts/sparkline";
import { PlatformBadge, TrendLabelBadge } from "@/components/shared/badges";
import { Card } from "@/components/ui/card";
import { fmtNum } from "@/lib/analytics/aggregate";
import type { Trend, TrendType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { TrendMeters } from "./trend-meters";

export const TREND_TYPE_META: Record<TrendType, { label: string; icon: typeof Hash }> = {
  topic: { label: "Topic", icon: Radio },
  hashtag: { label: "Hashtag", icon: Hash },
  format: { label: "Reel format", icon: Layers },
  industry: { label: "Industry trend", icon: Sparkles },
  seasonal: { label: "Seasonal", icon: Sun },
};

export function TrendCard({ trend, index, onOpen }: { trend: Trend; index: number; onOpen: (t: Trend) => void }) {
  const TypeIcon = TREND_TYPE_META[trend.type].icon;
  const growthTone = trend.growthRate >= 60 ? "text-destructive" : trend.growthRate >= 30 ? "text-success" : "text-chart-2";
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.3 }}>
      <Card
        role="button"
        tabIndex={0}
        onClick={() => onOpen(trend)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(trend);
          }
        }}
        className="group h-full cursor-pointer gap-0 p-5 transition-all hover:-translate-y-0.5 hover:ring-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
              <TrendLabelBadge label={trend.label} />
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <TypeIcon className="size-3" />
                {TREND_TYPE_META[trend.type].label}
              </span>
            </div>
            <h3 className="text-[15px] font-semibold leading-snug tracking-tight group-hover:text-primary">{trend.name}</h3>
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <span className="text-2xl font-semibold leading-none tabular">{trend.opportunityScore}</span>
            <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Opportunity</span>
          </div>
        </div>

        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{trend.description}</p>

        <div className="mt-3 flex items-center gap-3">
          <div className="h-10 flex-1">
            <Sparkline data={trend.history} color={trend.label === "Exploding" ? "var(--destructive)" : trend.label === "Early Opportunity" ? "var(--success)" : "var(--chart-1)"} />
          </div>
          <div className="text-right">
            <div className={cn("text-sm font-semibold tabular", growthTone)}>+{trend.growthRate}%</div>
            <div className="text-[10px] text-muted-foreground">wk growth · {fmtNum(trend.volume)} vol</div>
          </div>
        </div>

        <div className="mt-4">
          <TrendMeters trend={trend} compact />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {trend.platforms.map((p) => (
            <PlatformBadge key={p} platform={p} showLabel={false} />
          ))}
          {trend.peakWindow && (
            <span className="inline-flex items-center gap-1 rounded-sm bg-warning/12 px-1.5 py-0.5 text-[11px] font-medium text-warning">
              <CalendarClock className="size-3" /> Peaks {trend.peakWindow}
            </span>
          )}
          <span className="ml-auto truncate text-[11px] text-muted-foreground">{trend.relatedHashtags.slice(0, 2).map((h) => `#${h}`).join(" ")}</span>
        </div>
      </Card>
    </motion.div>
  );
}
