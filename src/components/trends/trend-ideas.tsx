"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarPlus, Gauge, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { FormatBadge } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import type { TrendDiscovery } from "@/lib/ai/schemas";
import { FEATURES } from "@/lib/features";
import type { ContentFormat, Trend } from "@/lib/types";
import { addToCalendar } from "@/components/predict/calendar-actions";

type Idea = TrendDiscovery["recommendations"][number]["ideas"][number];

export function IdeaRow({ idea, trend }: { idea: Idea; trend: Trend }) {
  const [adding, setAdding] = useState(false);
  const add = async () => {
    setAdding(true);
    try {
      const item = await addToCalendar({
        title: idea.title,
        platform: trend.platforms[0] ?? "instagram",
        format: idea.format as ContentFormat,
        category: "trend",
        source: "trend",
        predictedScore: trend.opportunityScore,
        notes: `Hook: ${idea.hook}\nWhy now: ${idea.whyNow}`,
      });
      toast.success("Added to calendar", { description: `"${item.title}" scheduled as an idea for ${item.date}.` });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add to calendar");
    } finally {
      setAdding(false);
    }
  };
  return (
    <div className="rounded-lg border border-border bg-surface p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium leading-snug">{idea.title}</div>
          <p className="mt-1 text-xs italic text-muted-foreground">“{idea.hook}”</p>
        </div>
        <FormatBadge format={idea.format as ContentFormat} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">Why now: </span>
        {idea.whyNow}
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
          <Link href={`/generator?topic=${encodeURIComponent(idea.title)}`}>
            <Sparkles className="size-3" /> Script it
          </Link>
        </Button>
        {FEATURES.predict && (
          <Button asChild size="sm" variant="outline" className="h-7 gap-1 text-xs">
            <Link href={`/predict?idea=${encodeURIComponent(`${idea.hook} ${idea.title}`)}`}>
              <Gauge className="size-3" /> Predict
            </Link>
          </Button>
        )}
        {FEATURES.calendar && (
          <Button size="sm" variant="secondary" className="h-7 gap-1 text-xs" onClick={add} disabled={adding}>
            {adding ? <Loader2 className="size-3 animate-spin" /> : <CalendarPlus className="size-3" />} Add to calendar
          </Button>
        )}
      </div>
    </div>
  );
}

export function IdeasSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="animate-pulse rounded-lg border border-border bg-surface p-3.5">
          <div className="h-3.5 w-3/4 rounded bg-foreground/10" />
          <div className="mt-2 h-3 w-1/2 rounded bg-foreground/10" />
          <div className="mt-3 h-3 w-full rounded bg-foreground/10" />
        </div>
      ))}
    </div>
  );
}
