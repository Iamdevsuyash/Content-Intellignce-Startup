"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { fmtNum } from "@/lib/analytics/aggregate";

export interface PreviewPoint {
  label: string;
  reach: number;
  engagement: number;
}

/** `labels` are the series names in the interface language. */
export function PreviewChart({ data, labels }: { data: PreviewPoint[]; labels: { reach: string; engagement: string } }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id="preview-reach" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
          </linearGradient>
          <linearGradient id="preview-eng" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-2)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--chart-2)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} interval="preserveStartEnd" minTickGap={28} />
        <YAxis tickLine={false} axisLine={false} width={40} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} tickFormatter={(v: number) => fmtNum(v)} />
        <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
        <Area type="monotone" dataKey="reach" name={labels.reach} stroke="var(--chart-1)" strokeWidth={2} fill="url(#preview-reach)" dot={false} />
        <Area type="monotone" dataKey="engagement" name={labels.engagement} stroke="var(--chart-2)" strokeWidth={2} fill="url(#preview-eng)" dot={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
