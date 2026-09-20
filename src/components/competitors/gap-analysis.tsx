"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { AlertTriangle, RefreshCw, ShieldCheck, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { CompetitorAnalysis } from "@/lib/ai/schemas";
import { cn } from "@/lib/utils";

const OPP: Record<CompetitorAnalysis["gaps"][number]["opportunity"], string> = {
  high: "bg-success/15 text-success border-success/30",
  medium: "bg-warning/15 text-warning border-warning/30",
  low: "bg-muted text-muted-foreground border-border",
};

export function GapAnalysis() {
  const [data, setData] = useState<CompetitorAnalysis | null>(null);
  const [meta, setMeta] = useState<AIMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Initial load: state is only touched inside promise callbacks (never synchronously in the effect).
  useEffect(() => {
    let cancelled = false;
    callAI<CompetitorAnalysis>("/api/ai/competitors")
      .then((res) => {
        if (cancelled) return;
        setData(res.data);
        setMeta(res.meta);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Analysis failed";
        setError(msg);
        toast.error(msg);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await callAI<CompetitorAnalysis>("/api/ai/competitors");
      setData(res.data);
      setMeta(res.meta);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Analysis failed";
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <SectionCard
      title="Content gap analysis"
      description="AI-generated: where competitors win, where you win, and what to own next"
      actions={
        <>
          <AIMetaBadge meta={meta} />
          <Button variant="outline" size="sm" onClick={load} disabled={loading} className="gap-1.5">
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
        </>
      }
    >
      {loading && !data ? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-11/12" />
          <Skeleton className="h-4 w-3/4" />
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-32 rounded-lg" />
            ))}
          </div>
        </div>
      ) : error && !data ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>
      ) : data ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={cn("space-y-5", loading && "opacity-60")}>
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-4">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary">
              <Sparkles className="size-3.5" />
              Summary
            </div>
            <p className="text-sm leading-relaxed">{data.summary}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">Your position:</span> {data.yourPosition}
            </p>
          </div>

          <div>
            <h4 className="mb-2 text-sm font-semibold">Gaps you can own</h4>
            <div className="grid gap-3 sm:grid-cols-2">
              {data.gaps.map((g, i) => (
                <motion.div key={g.topic} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="flex flex-col rounded-lg border border-border bg-surface p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-medium">{g.topic}</div>
                    <span className={cn("shrink-0 rounded-sm border px-1.5 py-0.5 text-[10.5px] font-semibold capitalize", OPP[g.opportunity])}>{g.opportunity} opportunity</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{g.description}</p>
                  {g.competitorsDoingIt.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {g.competitorsDoingIt.map((n) => (
                        <span key={n} className="rounded-sm bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                          {n}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 flex items-end justify-between gap-2 border-t border-border pt-2.5">
                    <p className="text-xs">
                      <span className="text-muted-foreground">Try: </span>
                      {g.suggestedContent}
                    </p>
                    <Button asChild variant="secondary" size="xs" className="shrink-0 gap-1">
                      <Link href={`/generator?topic=${encodeURIComponent(g.suggestedContent)}`}>
                        <Wand2 className="size-3" />
                        Script it
                      </Link>
                    </Button>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-border p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-destructive">
                <AlertTriangle className="size-3.5" />
                Threats
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed">
                {data.threats.map((t) => (
                  <li key={t} className="flex gap-2">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-destructive" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-border p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-success">
                <ShieldCheck className="size-3.5" />
                Your advantages
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed">
                {data.advantages.map((t) => (
                  <li key={t} className="flex gap-2">
                    <span className="mt-1.5 size-1 shrink-0 rounded-full bg-success" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div>
            <h4 className="mb-2 text-sm font-semibold">Recommended moves</h4>
            <ol className="space-y-1.5">
              {data.recommendations.map((r, i) => (
                <li key={r} className="flex gap-2.5 text-sm">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-semibold text-primary tabular">{i + 1}</span>
                  <span className="text-foreground/90">{r}</span>
                </li>
              ))}
            </ol>
          </div>
        </motion.div>
      ) : null}
    </SectionCard>
  );
}
