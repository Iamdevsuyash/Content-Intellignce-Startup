"use client";

import { useEffect, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { Sparkline } from "@/components/charts/sparkline";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { PlatformBadge, TrendLabelBadge } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { TrendDiscovery } from "@/lib/ai/schemas";
import { fmtNum } from "@/lib/analytics/aggregate";
import type { Trend } from "@/lib/types";
import { TREND_TYPE_META } from "./trend-card";
import { IdeaRow, IdeasSkeleton } from "./trend-ideas";
import { TrendMeters } from "./trend-meters";

interface Props {
  trend: Trend | null;
  onOpenChange: (open: boolean) => void;
}

export function TrendSheet({ trend, onOpenChange }: Props) {
  // Result is keyed by trend id so switching trends never shows stale ideas; loading is derived.
  const [state, setState] = useState<{ id: string; run: number; ideas?: TrendDiscovery; meta?: AIMeta; error?: string } | null>(null);
  const [run, setRun] = useState(0);
  const trendId = trend?.id;

  useEffect(() => {
    if (!trendId) return;
    let cancelled = false;
    callAI<TrendDiscovery>("/api/ai/trends", { trendIds: [trendId] })
      .then((res) => !cancelled && setState({ id: trendId, run, ideas: res.data, meta: res.meta }))
      .catch((err: unknown) => !cancelled && setState({ id: trendId, run, error: err instanceof Error ? err.message : "Could not generate ideas" }));
    return () => {
      cancelled = true;
    };
  }, [trendId, run]);

  const current = state && state.id === trendId && state.run === run ? state : null;
  const loading = Boolean(trendId) && !current;
  const error = current?.error ?? null;
  const ideas = current?.ideas ?? null;
  const meta = current?.meta ?? null;
  const regenerate = () => setRun((r) => r + 1);

  const rec = ideas?.recommendations.find((r) => r.trendId === trend?.id) ?? ideas?.recommendations[0];

  return (
    <Sheet open={Boolean(trend)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto scrollbar-thin sm:max-w-xl">
        {trend && (
          <>
            <SheetHeader className="pb-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <TrendLabelBadge label={trend.label} />
                <span className="text-[11px] text-muted-foreground">{TREND_TYPE_META[trend.type].label}</span>
                {trend.peakWindow && <span className="text-[11px] text-warning">· Peaks {trend.peakWindow}</span>}
              </div>
              <SheetTitle className="text-lg leading-snug">{trend.name}</SheetTitle>
              <SheetDescription className="text-xs leading-relaxed">{trend.description}</SheetDescription>
            </SheetHeader>

            <div className="space-y-6 px-4 pb-6">
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Opportunity" value={`${trend.opportunityScore}`} />
                <Stat label="Weekly growth" value={`+${trend.growthRate}%`} />
                <Stat label="Weekly volume" value={fmtNum(trend.volume)} />
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">12-week interest</div>
                <div className="h-20 rounded-lg border border-border bg-surface p-2">
                  <Sparkline data={trend.history} color="var(--chart-1)" />
                </div>
              </div>

              <TrendMeters trend={trend} />

              <div className="flex flex-wrap items-center gap-1.5">
                {trend.platforms.map((p) => (
                  <PlatformBadge key={p} platform={p} />
                ))}
                {trend.relatedHashtags.map((h) => (
                  <span key={h} className="rounded-sm bg-accent px-1.5 py-0.5 text-[11px] text-accent-foreground">#{h}</span>
                ))}
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="size-4 text-primary" />
                    <span className="text-sm font-semibold">AI content ideas</span>
                    <AIMetaBadge meta={meta} />
                  </div>
                  <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={regenerate} disabled={loading}>
                    <RefreshCw className={loading ? "size-3 animate-spin" : "size-3"} /> Regenerate
                  </Button>
                </div>
                {loading && <IdeasSkeleton />}
                {!loading && error && (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                    {error}
                    <Button size="sm" variant="outline" className="ml-2 h-6 text-[11px]" onClick={regenerate}>
                      Retry
                    </Button>
                  </div>
                )}
                {!loading && !error && rec && (
                  <div className="space-y-2">
                    {rec.ideas.map((idea, i) => (
                      <IdeaRow key={i} idea={idea} trend={trend} />
                    ))}
                  </div>
                )}
                {!loading && !error && !rec && (
                  <div className="space-y-2">
                    {trend.contentIdeas.map((idea, i) => (
                      <IdeaRow key={i} idea={{ title: idea, hook: idea, format: "reel", whyNow: "Curated from trend data." }} trend={trend} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2.5">
      <div className="text-[10.5px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular">{value}</div>
    </div>
  );
}
