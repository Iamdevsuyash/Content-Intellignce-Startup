"use client";

import { motion } from "framer-motion";
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Sparkline } from "@/components/charts/sparkline";

interface StatCardProps {
  label: string;
  value: string;
  delta?: number;
  deltaLabel?: string;
  deltaSuffix?: string;
  icon?: LucideIcon;
  spark?: number[];
  hint?: string;
  index?: number;
  className?: string;
}

export function StatCard({ label, value, delta, deltaLabel = "vs previous period", deltaSuffix = "%", icon: Icon, spark, hint, index = 0, className }: StatCardProps) {
  const positive = (delta ?? 0) >= 0;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05, duration: 0.35, ease: "easeOut" }}>
      <Card className={cn("relative gap-0 overflow-hidden p-5", className)}>
        <div className="flex items-start justify-between">
          <div className="text-[13px] font-medium text-muted-foreground">{label}</div>
          {Icon && (
            <span className="rounded-md bg-primary/10 p-1.5 text-primary">
              <Icon className="size-4" />
            </span>
          )}
        </div>
        <div className="mt-2 flex items-end justify-between gap-3">
          <div>
            <div className="text-[28px] font-semibold leading-none tracking-tight tabular">{value}</div>
            {delta !== undefined && (
              <div className="mt-2 flex items-center gap-1.5 text-xs">
                <span className={cn("inline-flex items-center gap-0.5 rounded-sm px-1.5 py-0.5 font-medium tabular", positive ? "bg-success/12 text-success" : "bg-destructive/12 text-destructive")}>
                  {positive ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
                  {positive ? "+" : ""}
                  {delta}
                  {deltaSuffix}
                </span>
                <span className="text-muted-foreground">{deltaLabel}</span>
              </div>
            )}
            {hint && <div className="mt-2 text-xs text-muted-foreground">{hint}</div>}
          </div>
          {spark && spark.length > 1 && (
            <div className="h-10 w-24 shrink-0">
              <Sparkline data={spark} positive={positive} />
            </div>
          )}
        </div>
      </Card>
    </motion.div>
  );
}
