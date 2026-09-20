"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { SectionCard } from "@/components/shared/section-card";
import { fmtNum, type SeriesPoint } from "@/lib/analytics/aggregate";
import { cn } from "@/lib/utils";

type Tab = "reach" | "followers";

export function GrowthCharts({ series, className }: { series: SeriesPoint[]; className?: string }) {
  const [tab, setTab] = useState<Tab>("reach");
  const tickEvery = Math.max(1, Math.ceil(series.length / 8));

  return (
    <SectionCard
      title="Growth"
      description={tab === "reach" ? "Reach and engagement over time" : "Follower count and net new followers"}
      className={className}
      actions={
        <div className="inline-flex rounded-md border border-border bg-surface p-0.5">
          {(["reach", "followers"] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn("rounded-[5px] px-2.5 py-1 text-xs font-medium capitalize transition-colors", tab === t ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}
            >
              {t === "reach" ? "Reach & engagement" : "Followers"}
            </button>
          ))}
        </div>
      }
    >
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {tab === "reach" ? (
            <AreaChart data={series} margin={{ top: 10, right: 8, bottom: 0, left: -12 }}>
              <defs>
                <linearGradient id="g-reach" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                  <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="g-eng" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-3)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--chart-3)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval={tickEvery - 1} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
              <YAxis yAxisId="left" tickLine={false} axisLine={false} tickFormatter={(v) => fmtNum(v)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} width={52} />
              <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} tickFormatter={(v) => fmtNum(v)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} width={44} />
              <Tooltip content={<ChartTooltip />} />
              <Area yAxisId="left" type="monotone" dataKey="reach" name="Reach" stroke="var(--chart-1)" strokeWidth={2} fill="url(#g-reach)" dot={false} activeDot={{ r: 4 }} />
              <Area yAxisId="right" type="monotone" dataKey="engagement" name="Engagement" stroke="var(--chart-3)" strokeWidth={2} fill="url(#g-eng)" dot={false} activeDot={{ r: 4 }} />
            </AreaChart>
          ) : (
            <LineChart data={series} margin={{ top: 10, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval={tickEvery - 1} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
              <YAxis yAxisId="left" tickLine={false} axisLine={false} tickFormatter={(v) => fmtNum(v)} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} width={52} domain={["dataMin - 200", "dataMax + 200"]} />
              <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} width={40} />
              <Tooltip content={<ChartTooltip />} />
              <Line yAxisId="left" type="monotone" dataKey="followers" name="Followers" stroke="var(--chart-1)" strokeWidth={2.25} dot={false} activeDot={{ r: 4 }} />
              <Line yAxisId="right" type="monotone" dataKey="followerDelta" name="Net new" stroke="var(--success)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
        {tab === "reach" ? (
          <>
            <Legend color="var(--chart-1)" label="Reach" />
            <Legend color="var(--chart-3)" label="Engagement" />
          </>
        ) : (
          <>
            <Legend color="var(--chart-1)" label="Followers" />
            <Legend color="var(--success)" label="Net new followers" />
          </>
        )}
      </div>
    </SectionCard>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}
