"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { Card } from "@/components/ui/card";
import { byCategory, byFormat, byWeekday, fmtNum, fmtShort } from "@/lib/analytics/aggregate";
import type { Post } from "@/lib/types";

const AXIS = { fontSize: 10, fill: "var(--muted-foreground)" };

export function AnalyticsCharts({ posts }: { posts: Post[] }) {
  const cats = useMemo(() => byCategory(posts), [posts]);
  const formats = useMemo(() => byFormat(posts).sort((a, b) => b.avgEngagementRate - a.avgEngagementRate), [posts]);
  const weekdays = useMemo(() => byWeekday(posts), [posts]);
  const timeline = useMemo(
    () =>
      [...posts]
        .sort((a, b) => (a.publishedAt < b.publishedAt ? -1 : 1))
        .map((p) => ({ t: new Date(p.publishedAt).getTime(), date: p.publishedAt.slice(0, 10), score: p.performanceScore, reach: p.reach, title: p.title })),
    [posts],
  );

  if (!posts.length) return null;

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      <ChartCard title="Avg reach by category" subtitle={cats[0] ? `${cats[0].label} leads at ${fmtNum(cats[0].avgReach)}` : ""}>
        <BarChart data={cats} layout="vertical" margin={{ top: 0, right: 8, bottom: 0, left: 0 }} barCategoryGap={4}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" width={92} tickLine={false} axisLine={false} tick={AXIS} />
          <Tooltip cursor={{ fill: "color-mix(in oklch, var(--foreground) 5%, transparent)" }} content={<ChartTooltip />} />
          <Bar dataKey="avgReach" name="Avg reach" radius={[0, 4, 4, 0]}>
            {cats.map((c, i) => (
              <Cell key={c.key} fill={i === 0 ? "var(--success)" : "var(--chart-1)"} fillOpacity={i === 0 ? 1 : 0.75} />
            ))}
          </Bar>
        </BarChart>
      </ChartCard>

      <ChartCard title="Engagement by format" subtitle={formats[0] ? `${formats[0].label}s average ${formats[0].avgEngagementRate}% ER` : ""}>
        <BarChart data={formats} margin={{ top: 8, right: 4, bottom: 0, left: -22 }} barCategoryGap={10}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS} />
          <YAxis tickLine={false} axisLine={false} tick={AXIS} tickFormatter={(v) => `${v}%`} />
          <Tooltip cursor={{ fill: "color-mix(in oklch, var(--foreground) 5%, transparent)" }} content={<ChartTooltip formatter={(v, n) => (n === "Engagement rate" ? `${v}%` : `${v}`)} />} />
          <Bar dataKey="avgEngagementRate" name="Engagement rate" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ChartCard>

      <ChartCard title="Performance over time" subtitle="Each dot is a post; size = reach">
        <ScatterChart margin={{ top: 8, right: 8, bottom: 0, left: -22 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(v) => fmtShort(new Date(v).toISOString().slice(0, 10))} tickLine={false} axisLine={false} tick={AXIS} tickCount={5} />
          <YAxis dataKey="score" domain={[0, 100]} tickLine={false} axisLine={false} tick={AXIS} />
          <ZAxis dataKey="reach" range={[20, 220]} />
          <Tooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={
              <ChartTooltip
                labelFormatter={() => "Post"}
                formatter={(v, n) => (n === "score" ? `${v}/100` : n === "t" ? fmtShort(new Date(v).toISOString().slice(0, 10)) : fmtNum(v))}
              />
            }
          />
          <Scatter data={timeline} fill="var(--chart-1)" fillOpacity={0.75} />
        </ScatterChart>
      </ChartCard>

      <ChartCard title="Weekday performance" subtitle="Avg engagement rate by day">
        <BarChart data={weekdays} margin={{ top: 8, right: 4, bottom: 0, left: -22 }} barCategoryGap={8}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={AXIS} />
          <YAxis tickLine={false} axisLine={false} tick={AXIS} tickFormatter={(v) => `${v}%`} />
          <Tooltip cursor={{ fill: "color-mix(in oklch, var(--foreground) 5%, transparent)" }} content={<ChartTooltip formatter={(v, n) => (n === "Engagement rate" ? `${v}%` : `${v}`)} />} />
          <Bar dataKey="avgEngagementRate" name="Engagement rate" radius={[4, 4, 0, 0]}>
            {weekdays.map((d) => (
              <Cell key={d.day} fill={d.posts === 0 ? "color-mix(in oklch, var(--foreground) 8%, transparent)" : "var(--chart-3)"} />
            ))}
          </Bar>
        </BarChart>
      </ChartCard>
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactElement }) {
  return (
    <Card className="gap-2 p-4">
      <div>
        <div className="text-[13px] font-semibold tracking-tight">{title}</div>
        {subtitle && <div className="text-[11px] text-muted-foreground">{subtitle}</div>}
      </div>
      <div className="h-44 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
