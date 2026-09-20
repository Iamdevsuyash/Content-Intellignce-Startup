"use client";

import { useMemo } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { SectionCard } from "@/components/shared/section-card";
import { fmtNum } from "@/lib/analytics/aggregate";
import type { Competitor } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { YouStats } from "./competitors-view";

const YOU_COLOR = "var(--chart-1)";

interface Props {
  you: YouStats;
  competitors: Competitor[];
  selected: string[];
  onSelectedChange: (ids: string[]) => void;
  selectedCompetitors: Competitor[];
}

function shortName(name: string) {
  return name.length > 14 ? name.slice(0, 13) + "…" : name;
}

export function ComparisonCharts({ you, competitors, selected, onSelectedChange, selectedCompetitors }: Props) {
  const barData = useMemo(
    () => [
      { name: "You", engagementRate: you.avgEngagementRate, postsPerWeek: you.postsPerWeek, trendAdoption: you.trendAdoption },
      ...competitors.map((c) => ({ name: shortName(c.name), engagementRate: c.avgEngagementRate, postsPerWeek: c.postsPerWeek, trendAdoption: c.trendAdoption })),
    ],
    [you, competitors],
  );

  const growthData = useMemo(() => {
    const weeks = 26;
    return Array.from({ length: weeks }, (_, w) => {
      const row: Record<string, number | string> = { week: `W${w - weeks + 1}`, You: you.followerHistory[w] ?? you.followers };
      competitors.forEach((c) => (row[c.name] = c.followerHistory[w] ?? c.followers));
      return row;
    });
  }, [you, competitors]);

  const radarData = useMemo(() => {
    const formats = ["reel", "carousel", "image", "video"] as const;
    return formats.map((f) => {
      const row: Record<string, number | string> = { format: f.charAt(0).toUpperCase() + f.slice(1), You: you.formatMix[f] };
      selectedCompetitors.forEach((c) => (row[c.name] = c.formatMix[f]));
      return row;
    });
  }, [you, selectedCompetitors]);

  const toggle = (id: string) => {
    onSelectedChange(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length >= 4 ? [...selected.slice(1), id] : [...selected, id]);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Engagement vs cadence" description="Average engagement rate and posts per week">
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={barData} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barGap={4}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} interval={0} />
              <YAxis yAxisId="er" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}%`} />
              <YAxis yAxisId="ppw" orientation="right" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} />
              <Tooltip content={<ChartTooltip formatter={(v, n) => (n === "Engagement rate" ? `${v}%` : `${v} / wk`)} />} cursor={{ fill: "color-mix(in oklch, var(--foreground) 5%, transparent)" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar yAxisId="er" dataKey="engagementRate" name="Engagement rate" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar yAxisId="ppw" dataKey="postsPerWeek" name="Posts / week" fill="var(--chart-3)" radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      <SectionCard title="Follower growth" description="Last 26 weeks">
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={growthData} margin={{ top: 8, right: 8, bottom: 0, left: -6 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="week" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} interval={4} />
              <YAxis tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtNum(v)} width={48} />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line type="monotone" dataKey="You" stroke={YOU_COLOR} strokeWidth={2.5} dot={false} isAnimationActive={false} />
              {competitors.map((c) => (
                <Line key={c.id} type="monotone" dataKey={c.name} stroke={c.color} strokeWidth={1.5} dot={false} strokeOpacity={0.85} isAnimationActive={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      <SectionCard
        title="Format mix"
        description="Share of posts by format — select up to 4 competitors"
        className="lg:col-span-2"
        actions={
          <div className="flex flex-wrap gap-1.5">
            {competitors.map((c) => {
              const on = selected.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggle(c.id)}
                  className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors", on ? "border-transparent text-background" : "border-border bg-surface text-muted-foreground hover:text-foreground")}
                  style={on ? { background: c.color } : undefined}
                  aria-pressed={on}
                >
                  <span className="size-1.5 rounded-full" style={{ background: on ? "currentColor" : c.color }} />
                  {shortName(c.name)}
                </button>
              );
            })}
          </div>
        }
      >
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="75%">
                <PolarGrid stroke="color-mix(in oklch, var(--foreground) 12%, transparent)" />
                <PolarAngleAxis dataKey="format" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} axisLine={false} />
                <Tooltip content={<ChartTooltip formatter={(v) => `${v}%`} />} />
                <Radar name="You" dataKey="You" stroke={YOU_COLOR} fill={YOU_COLOR} fillOpacity={0.25} strokeWidth={2} isAnimationActive={false} />
                {selectedCompetitors.map((c) => (
                  <Radar key={c.id} name={c.name} dataKey={c.name} stroke={c.color} fill={c.color} fillOpacity={0.12} strokeWidth={1.5} isAnimationActive={false} />
                ))}
              </RadarChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2 self-center">
            {[{ name: "You", color: YOU_COLOR, mix: you.formatMix }, ...selectedCompetitors.map((c) => ({ name: c.name, color: c.color, mix: c.formatMix }))].map((row) => (
              <div key={row.name} className="rounded-md bg-surface p-2.5">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                  <span className="size-2 rounded-full" style={{ background: row.color }} />
                  <span className="truncate">{row.name}</span>
                </div>
                <div className="flex h-2 overflow-hidden rounded-full bg-muted">
                  {(["reel", "carousel", "image", "video"] as const).map((f, i) => (
                    <div key={f} title={`${f} ${row.mix[f]}%`} style={{ width: `${row.mix[f]}%`, background: row.color, opacity: 1 - i * 0.22 }} />
                  ))}
                </div>
                <div className="mt-1 flex justify-between text-[10px] text-muted-foreground tabular">
                  <span>Reel {row.mix.reel}%</span>
                  <span>Car. {row.mix.carousel}%</span>
                  <span>Img {row.mix.image}%</span>
                  <span>Vid {row.mix.video}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
