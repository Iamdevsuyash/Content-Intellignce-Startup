"use client";

import { CartesianGrid, Cell, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { SectionCard } from "@/components/shared/section-card";
import { fmtNum } from "@/lib/analytics/aggregate";
import type { Trend, TrendLabel } from "@/lib/types";

const LABEL_COLOR: Record<TrendLabel, string> = {
  Exploding: "var(--destructive)",
  "Early Opportunity": "var(--success)",
  Growing: "var(--chart-1)",
  Rising: "var(--chart-2)",
};

interface Point {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  label: TrendLabel;
  opportunity: number;
}

function MapTooltip({ active, payload }: { active?: boolean; payload?: { payload: Point }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      <div className="mb-1 font-medium">{p.name}</div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-muted-foreground">
        <span>Growth</span>
        <span className="text-right font-medium tabular text-foreground">+{p.y}%</span>
        <span>Competition</span>
        <span className="text-right font-medium tabular text-foreground">{p.x}</span>
        <span>Volume</span>
        <span className="text-right font-medium tabular text-foreground">{fmtNum(p.z)}</span>
        <span>Opportunity</span>
        <span className="text-right font-medium tabular text-foreground">{p.opportunity}</span>
      </div>
    </div>
  );
}

export function OpportunityMap({ trends, onSelect }: { trends: Trend[]; onSelect: (t: Trend) => void }) {
  const points: Point[] = trends.map((t) => ({ id: t.id, name: t.name, x: t.competition, y: t.growthRate, z: t.volume, label: t.label, opportunity: t.opportunityScore }));
  return (
    <SectionCard
      title="Opportunity map"
      description="Top-left is the sweet spot: fast growth with little competition. Bubble size = weekly volume."
      actions={
        <div className="hidden flex-wrap items-center gap-3 text-[11px] text-muted-foreground sm:flex">
          {(Object.keys(LABEL_COLOR) as TrendLabel[]).map((l) => (
            <span key={l} className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: LABEL_COLOR[l] }} />
              {l}
            </span>
          ))}
        </div>
      }
    >
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis type="number" dataKey="x" name="Competition" domain={[0, 100]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} label={{ value: "Competition →", position: "insideBottomRight", offset: -4, fontSize: 11, fill: "var(--muted-foreground)" }} />
            <YAxis type="number" dataKey="y" name="Growth" domain={[0, 100]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={36} label={{ value: "Growth %", angle: -90, position: "insideLeft", fontSize: 11, fill: "var(--muted-foreground)" }} />
            <ZAxis type="number" dataKey="z" range={[120, 900]} />
            <Tooltip content={<MapTooltip />} cursor={{ strokeDasharray: "3 3" }} />
            <Scatter data={points} onClick={(p) => {
              const t = trends.find((x) => x.id === (p as unknown as Point).id);
              if (t) onSelect(t);
            }} className="cursor-pointer">
              {points.map((p) => (
                <Cell key={p.id} fill={LABEL_COLOR[p.label]} fillOpacity={0.75} stroke={LABEL_COLOR[p.label]} />
              ))}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    </SectionCard>
  );
}
