"use client";

import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import type { ScoreFactor } from "@/lib/scoring/performance-score";

function RadarTip({ active, payload }: { active?: boolean; payload?: { payload: { label: string; score: number; weight: number } }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <div className="font-medium">{p.label}</div>
      <div className="text-muted-foreground">
        Score <span className="font-medium tabular text-foreground">{p.score}</span> · weight {Math.round(p.weight * 100)}%
      </div>
    </div>
  );
}

export function FactorRadar({ factors }: { factors: ScoreFactor[] }) {
  const data = factors.map((f) => ({ label: f.label.replace(" Strength", "").replace(" Relevance", "").replace(" Interest", "").replace(" Fit", "").replace("Posting ", ""), score: f.score, weight: f.weight }));
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={data} outerRadius="72%">
          <PolarGrid stroke="color-mix(in oklch, var(--foreground) 12%, transparent)" />
          <PolarAngleAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
          <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
          <Tooltip content={<RadarTip />} />
          <Radar dataKey="score" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.28} strokeWidth={2} isAnimationActive />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
