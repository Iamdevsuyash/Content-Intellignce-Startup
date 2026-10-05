"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Clock, Lightbulb, RefreshCw, Sparkles, TrendingUp, Users, Zap, type LucideIcon } from "lucide-react";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { ScoreRing, scoreLabel } from "@/components/shared/score-ring";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { ContentAnalysis } from "@/lib/ai/schemas";
import { FEATURES, type FeatureKey } from "@/lib/features";
import type { Insight, RecommendedAction } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  initialInsights: Insight[];
  initialActions: RecommendedAction[];
  initialScore: number;
}

const CATEGORY_ICON: Record<Insight["category"], LucideIcon> = {
  performance: Zap,
  timing: Clock,
  format: Sparkles,
  audience: Users,
  trend: TrendingUp,
  competitor: Users,
};

const IMPACT_STYLE: Record<Insight["impact"], string> = {
  high: "bg-success/15 text-success",
  medium: "bg-chart-2/15 text-chart-2",
  low: "bg-muted text-muted-foreground",
};

export function AIInsightsPanel({ initialInsights, initialActions, initialScore }: Props) {
  const [analysis, setAnalysis] = useState<ContentAnalysis | null>(null);
  const [meta, setMeta] = useState<AIMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await callAI<ContentAnalysis>("/api/ai/analyze");
      setAnalysis(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load insights");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Deferred so the initial render (with server-derived data) paints before the AI request starts.
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  const insights = analysis?.insights ?? initialInsights;
  const actions = analysis?.actions ?? initialActions;
  const score = analysis?.contentScore ?? initialScore;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <SectionCard
        title="AI Content Score"
        description="Overall health of your content strategy"
        actions={<AIMetaBadge meta={meta} />}
      >
        <div className="flex items-center gap-5">
          <ScoreRing score={score} size={112} stroke={9} label={scoreLabel(score)} />
          <div className="min-w-0 flex-1 text-xs text-muted-foreground">
            {loading && !analysis ? (
              <div className="space-y-2">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-5/6" />
                <Skeleton className="h-3 w-4/6" />
              </div>
            ) : (
              <p className="leading-relaxed">{analysis?.summary ?? "Score blends reach, engagement and save-rate across your recent posts, weighted by format and posting time."}</p>
            )}
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <StrengthList title="Strengths" tone="success" items={analysis?.strengths} loading={loading && !analysis} />
          <StrengthList title="Weaknesses" tone="destructive" items={analysis?.weaknesses} loading={loading && !analysis} />
        </div>
        {error && (
          <div className="mt-3 flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            <span className="truncate">{error}</span>
            <Button size="xs" variant="ghost" onClick={load}>
              Retry
            </Button>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="AI insights"
        description="What the data says about your content"
        actions={
          <Button variant="ghost" size="icon-sm" onClick={load} disabled={loading} aria-label="Refresh insights">
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </Button>
        }
        contentClassName="px-3"
      >
        <AnimatePresence mode="popLayout">
          <ul className="space-y-1">
            {insights.slice(0, 5).map((ins, i) => {
              const Icon = CATEGORY_ICON[ins.category] ?? Lightbulb;
              return (
                <motion.li
                  key={ins.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="group rounded-md px-2 py-2.5 transition-colors hover:bg-accent/50"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 rounded-md bg-primary/10 p-1.5 text-primary">
                      <Icon className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[13px] font-medium leading-snug">{ins.title}</span>
                        <span className={cn("rounded-sm px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide", IMPACT_STYLE[ins.impact])}>{ins.impact}</span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{ins.body}</p>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </AnimatePresence>
      </SectionCard>

      <SectionCard title="Recommended actions" description="Highest-impact moves for this week" contentClassName="px-3">
        <ul className="space-y-1">
          {actions.slice(0, 5).map((a, i) => (
            <motion.li key={a.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={actionHref(a.href)} className="group flex items-start gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-accent/50">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-[11px] font-semibold tabular text-muted-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-medium leading-snug">{a.title}</div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{a.description}</p>
                  <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                    <span className="rounded-sm bg-success/12 px-1.5 py-0.5 font-medium text-success">{a.expectedLift}</span>
                    <span className="capitalize text-muted-foreground">{a.effort} effort</span>
                  </div>
                </div>
                <ArrowRight className="mt-1 size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </Link>
            </motion.li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}

function StrengthList({ title, tone, items, loading }: { title: string; tone: "success" | "destructive"; items?: string[]; loading: boolean }) {
  return (
    <div>
      <div className={cn("mb-1.5 text-[11px] font-semibold uppercase tracking-wide", tone === "success" ? "text-success" : "text-destructive")}>{title}</div>
      {loading ? (
        <div className="space-y-1.5">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-4/5" />
          <Skeleton className="h-3 w-3/5" />
        </div>
      ) : (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {(items ?? []).map((s, i) => (
            <li key={i} className="flex gap-2">
              <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", tone === "success" ? "bg-success" : "bg-destructive")} />
              <span>{s}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Action link, falling back to the generator when it points at a module that is switched off. */
function actionHref(href: string | undefined) {
  if (!href) return FEATURES.strategist ? "/strategist" : "/generator";
  const section = href.split(/[/?#]/)[1];
  return section in FEATURES && !FEATURES[section as FeatureKey] ? "/generator" : href;
}
