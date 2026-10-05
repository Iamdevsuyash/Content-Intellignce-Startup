"use client";

import { useMemo } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { SectionCard } from "@/components/shared/section-card";
import { byCategory, byHour, fmtNum } from "@/lib/analytics/aggregate";
import type { Post } from "@/lib/types";

const COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--primary)", "var(--info)", "var(--success)", "var(--muted-foreground)"];

export function ContentMix({ posts }: { posts: Post[] }) {
  const cats = useMemo(() => byCategory(posts).sort((a, b) => b.posts - a.posts), [posts]);
  const hours = useMemo(() => byHour(posts).filter((h) => h.hour >= 6 && h.hour <= 23), [posts]);
  const bestHour = useMemo(() => [...hours].filter((h) => h.posts > 0).sort((a, b) => b.avgEngagementRate - a.avgEngagementRate)[0], [hours]);
  const total = posts.length;
  const topCat = cats[0];
  const bestReachCat = [...cats].sort((a, b) => b.avgReach - a.avgReach)[0];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Content mix" description={`${total} posts by category — ${topCat ? `${Math.round((topCat.posts / total) * 100)}% ${topCat.label.toLowerCase()}` : ""}`}>
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <div className="h-52 w-52 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={cats} dataKey="posts" nameKey="label" innerRadius={58} outerRadius={90} paddingAngle={2} stroke="var(--card)" strokeWidth={2}>
                  {cats.map((c, i) => (
                    <Cell key={c.key} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip formatter={(v, n) => `${v} posts · ${n}`} />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            {cats.map((c, i) => (
              <li key={c.key} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                  <span className="truncate">{c.label}</span>
                </span>
                <span className="tabular font-medium">{fmtNum(c.avgReach)}</span>
              </li>
            ))}
          </ul>
        </div>
        {bestReachCat && (
          <p className="mt-3 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{bestReachCat.label}</span> earns the highest average reach ({fmtNum(bestReachCat.avgReach)}). Numbers show avg reach per post.
          </p>
        )}
      </SectionCard>

      <SectionCard title="Best time to post" description={bestHour ? `Peak engagement at ${bestHour.label} (${bestHour.avgEngagementRate}% ER)` : "Engagement rate by posting hour"}>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hours} margin={{ top: 8, right: 4, bottom: 0, left: -20 }} barCategoryGap={3}>
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval={1} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} tickFormatter={(v) => `${v}%`} />
              <Tooltip cursor={{ fill: "color-mix(in oklch, var(--foreground) 5%, transparent)" }} content={<ChartTooltip formatter={(v, n) => (n === "Engagement rate" ? `${v}%` : `${v}`)} />} />
              <Bar dataKey="avgEngagementRate" name="Engagement rate" radius={[4, 4, 0, 0]}>
                {hours.map((h) => (
                  <Cell key={h.hour} fill={h.posts === 0 ? "color-mix(in oklch, var(--foreground) 8%, transparent)" : h.hour === bestHour?.hour ? "var(--success)" : "var(--chart-1)"} fillOpacity={h.posts === 0 ? 1 : 0.4 + Math.min(0.6, h.avgEngagementRate / 10)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">Bars fade with lower engagement; grey hours have no posts yet. Evening slots (6–9 PM) consistently outperform mornings for this audience.</p>
      </SectionCard>
    </div>
  );
}
