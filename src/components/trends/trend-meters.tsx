"use client";

import { motion } from "framer-motion";
import { cn } from "@/lib/utils";
import type { Trend } from "@/lib/types";

interface MeterProps {
  label: string;
  value: number;
  max?: number;
  suffix?: string;
  invert?: boolean; // lower is better (competition)
  className?: string;
}

function toneFor(value: number, invert?: boolean) {
  const v = invert ? 100 - value : value;
  if (v >= 75) return "var(--success)";
  if (v >= 55) return "var(--chart-1)";
  if (v >= 40) return "var(--warning)";
  return "var(--destructive)";
}

export function Meter({ label, value, max = 100, suffix = "", invert, className }: MeterProps) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="truncate text-muted-foreground">{label}</span>
        <span className="font-semibold tabular">
          {value}
          {suffix}
        </span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
        <motion.div
          className="h-full rounded-full"
          style={{ background: toneFor(pct, invert) }}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 0.6, ease: "easeOut" }}
        />
      </div>
    </div>
  );
}

export function TrendMeters({ trend, compact = false }: { trend: Trend; compact?: boolean }) {
  return (
    <div className={cn("grid gap-x-4 gap-y-2.5", compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3")}>
      <Meter label="Trend score" value={trend.trendScore} />
      <Meter label="Growth rate" value={trend.growthRate} max={100} suffix="%" />
      <Meter label="Competition" value={trend.competition} invert />
      <Meter label="Industry relevance" value={trend.industryRelevance} />
      <Meter label="Opportunity" value={trend.opportunityScore} className={compact ? "col-span-2" : "sm:col-span-2"} />
    </div>
  );
}
