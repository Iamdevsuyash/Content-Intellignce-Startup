"use client";

import { fmtNum } from "@/lib/analytics/aggregate";

interface Entry {
  name?: string;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

interface Props {
  active?: boolean;
  payload?: Entry[];
  label?: string | number;
  formatter?: (value: number, name: string) => string;
  labelFormatter?: (label: string | number) => string;
}

/** Shared Recharts tooltip with the app's surface styling. */
export function ChartTooltip({ active, payload, label, formatter, labelFormatter }: Props) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      {label !== undefined && <div className="mb-1.5 font-medium text-foreground">{labelFormatter ? labelFormatter(label) : label}</div>}
      <div className="space-y-1">
        {payload.map((p, i) => {
          const name = String(p.name ?? p.dataKey ?? "");
          const value = typeof p.value === "number" ? p.value : Number(p.value ?? 0);
          return (
            <div key={i} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span className="size-2 rounded-full" style={{ background: p.color }} />
                {name}
              </span>
              <span className="font-medium tabular text-foreground">{formatter ? formatter(value, name) : fmtNum(value)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
