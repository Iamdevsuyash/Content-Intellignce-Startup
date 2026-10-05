"use client";

import { useMemo } from "react";
import type { Competitor } from "@/lib/types";

export function PopularTopics({ competitors }: { competitors: Competitor[] }) {
  const rows = useMemo(() => {
    const map = new Map<string, { count: number; names: string[] }>();
    competitors.forEach((c) => c.topTopics.forEach((t) => {
      const e = map.get(t) ?? { count: 0, names: [] };
      e.count += 1;
      e.names.push(c.name);
      map.set(t, e);
    }));
    return [...map.entries()].map(([topic, v]) => ({ topic, ...v })).sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic)).slice(0, 8);
  }, [competitors]);
  const max = rows[0]?.count ?? 1;

  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.topic}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium">{r.topic}</span>
            <span className="text-muted-foreground tabular">{r.count} of {competitors.length}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-chart-2" style={{ width: `${(r.count / max) * 100}%` }} />
          </div>
          <div className="mt-1 truncate text-[10.5px] text-muted-foreground">{r.names.join(", ")}</div>
        </li>
      ))}
    </ul>
  );
}
