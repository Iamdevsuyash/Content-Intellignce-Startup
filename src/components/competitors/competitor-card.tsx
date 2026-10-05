"use client";

import { ArrowUpRight, MapPin, Trash2 } from "lucide-react";
import { Sparkline } from "@/components/charts/sparkline";
import { PlatformBadge } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { fmtNum } from "@/lib/analytics/aggregate";
import type { Competitor } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { YouStats } from "./competitors-view";

interface Props {
  competitor: Competitor;
  you: YouStats;
  onOpen: () => void;
  onRemove: () => void;
}

function Delta({ value, suffix = "" }: { value: number; suffix?: string }) {
  const up = value >= 0;
  return <span className={cn("text-[10.5px] font-medium tabular", up ? "text-success" : "text-destructive")}>{up ? "+" : ""}{Math.round(value * 10) / 10}{suffix} vs you</span>;
}

export function CompetitorCard({ competitor: c, you, onOpen, onRemove }: Props) {
  const growth = c.followerHistory.length > 1 ? ((c.followers - c.followerHistory[0]) / Math.max(c.followerHistory[0], 1)) * 100 : 0;
  return (
    <Card className="group relative gap-3 p-5" style={{ boxShadow: `inset 3px 0 0 ${c.color}` }}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button type="button" onClick={onOpen} className="flex items-center gap-1 text-left text-[15px] font-semibold tracking-tight hover:text-primary">
            <span className="truncate">{c.name}</span>
            <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
          </button>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span className="truncate">{c.handle}</span>
            <span className="inline-flex items-center gap-0.5">
              <MapPin className="size-3" />
              {c.location.split(",")[0]}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <PlatformBadge platform={c.platform} showLabel={false} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100" onClick={onRemove} aria-label={`Remove ${c.name}`}>
                <Trash2 className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Remove</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-2xl font-semibold leading-none tracking-tight tabular">{fmtNum(c.followers)}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            followers · <span className={cn("font-medium", growth >= 0 ? "text-success" : "text-destructive")}>{growth >= 0 ? "+" : ""}{Math.round(growth)}%</span> in 6 months
          </div>
        </div>
        <div className="h-10 w-28">
          <Sparkline data={c.followerHistory} color={c.color} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-md bg-surface p-2.5">
        <div>
          <div className="text-[10.5px] uppercase tracking-wide text-muted-foreground">Posts / wk</div>
          <div className="text-sm font-semibold tabular">{c.postsPerWeek}</div>
          <Delta value={c.postsPerWeek - you.postsPerWeek} />
        </div>
        <div>
          <div className="text-[10.5px] uppercase tracking-wide text-muted-foreground">Avg ER</div>
          <div className="text-sm font-semibold tabular">{c.avgEngagementRate}%</div>
          <Delta value={c.avgEngagementRate - you.avgEngagementRate} suffix=" pts" />
        </div>
        <div>
          <div className="text-[10.5px] uppercase tracking-wide text-muted-foreground">Avg reach</div>
          <div className="text-sm font-semibold tabular">{fmtNum(c.avgReach)}</div>
          <Delta value={Math.round(((c.avgReach - you.avgReach) / Math.max(you.avgReach, 1)) * 100)} suffix="%" />
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-[11px]">
          <span className="text-muted-foreground">Trend adoption</span>
          <span className="font-medium tabular">{c.trendAdoption}/100</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${c.trendAdoption}%`, background: c.color }} />
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {c.topTopics.slice(0, 4).map((t) => (
          <span key={t} className="rounded-sm border border-border bg-surface px-1.5 py-0.5 text-[11px] text-foreground/80">
            {t}
          </span>
        ))}
      </div>
    </Card>
  );
}
