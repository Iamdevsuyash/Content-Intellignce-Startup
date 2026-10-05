"use client";

import Link from "next/link";
import { useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ArrowRight, CalendarPlus, Eye, Flame, Heart, Lightbulb, Loader2, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { SectionCard } from "@/components/shared/section-card";
import { ScoreRing, scoreColor, scoreLabel } from "@/components/shared/score-ring";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AIMeta } from "@/lib/ai/browser";
import type { PredictionNarrative } from "@/lib/ai/schemas";
import { fmtNum } from "@/lib/analytics/aggregate";
import { FEATURES } from "@/lib/features";
import type { ScoreResult } from "@/lib/scoring/performance-score";
import type { ContentCategory, ContentFormat, Platform } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addToCalendar } from "./calendar-actions";
import { FactorRadar } from "./factor-radar";

interface Props {
  score: ScoreResult;
  narrative: PredictionNarrative;
  meta: AIMeta | null;
  idea: string;
  platform: Platform;
  format: ContentFormat;
  category: ContentCategory;
  onUseHook: (hook: string) => void;
}

export function PredictionResults({ score, narrative, meta, idea, platform, format, category, onUseHook }: Props) {
  const [adding, setAdding] = useState(false);
  const color = scoreColor(score.score);

  const add = async () => {
    setAdding(true);
    try {
      const item = await addToCalendar({
        title: (narrative.improvedHook || idea).slice(0, 120),
        platform,
        format,
        category,
        source: "ai",
        predictedScore: score.score,
        notes: `Idea: ${idea}\nPredicted score ${score.score}/100 (grade ${score.grade}).`,
      });
      toast.success("Added to calendar", { description: `"${item.title}" saved as an idea for ${item.date}.` });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add to calendar");
    } finally {
      setAdding(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="space-y-4">
      {/* Headline */}
      <Card className="gap-0 p-5 md:p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <div className="flex items-center gap-5">
            <ScoreRing score={score.score} size={128} stroke={10} label="of 100" />
            <div>
              <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Content potential</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-semibold tracking-tight" style={{ color }}>
                  Grade {score.grade}
                </span>
                <span className="text-sm text-muted-foreground">{scoreLabel(score.score)}</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <AIMetaBadge meta={meta} />
              </div>
            </div>
          </div>
          <div className="grid flex-1 grid-cols-3 gap-2 md:gap-3">
            <Tile icon={Eye} label="Expected reach" value={fmtNum(score.expectedReach.mid)} sub={`${fmtNum(score.expectedReach.low)} – ${fmtNum(score.expectedReach.high)}`} />
            <Tile icon={Heart} label="Expected engagement" value={`${score.expectedEngagementRate}%`} sub="engagement rate" />
            <Tile icon={Flame} label="Virality probability" value={`${score.viralityProbability}%`} sub={score.viralityProbability >= 40 ? "high potential" : score.viralityProbability >= 20 ? "possible" : "unlikely"} />
          </div>
        </div>
        <p className="mt-5 text-sm leading-relaxed text-foreground/85">{narrative.summary}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button asChild size="sm" className="gap-1.5">
            <Link href={`/generator?topic=${encodeURIComponent(idea.slice(0, 280))}`}>
              <Sparkles className="size-4" /> Script this idea
            </Link>
          </Button>
          {FEATURES.calendar && (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={add} disabled={adding}>
              {adding ? <Loader2 className="size-4 animate-spin" /> : <CalendarPlus className="size-4" />} Add to calendar
            </Button>
          )}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        {/* Factor breakdown */}
        <SectionCard title="Why this score" description="Seven weighted factors. Each bar is the factor score; the weight shows how much it counts.">
          <div className="space-y-4">
            {score.factors.map((f, i) => (
              <motion.div key={f.key} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium">{f.label}</span>
                    <span className="rounded-sm bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground tabular">{Math.round(f.weight * 100)}% weight</span>
                  </div>
                  <span className="text-sm font-semibold tabular" style={{ color: scoreColor(f.score) }}>
                    {f.score}
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-foreground/10">
                  <motion.div className="h-full rounded-full" style={{ background: scoreColor(f.score) }} initial={{ width: 0 }} animate={{ width: `${f.score}%` }} transition={{ duration: 0.6, delay: i * 0.05 }} />
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">{f.explanation}</p>
                {f.suggestion && (
                  <p className="mt-1 flex items-start gap-1.5 text-xs text-warning">
                    <Lightbulb className="mt-0.5 size-3 shrink-0" />
                    {f.suggestion}
                  </p>
                )}
              </motion.div>
            ))}
          </div>
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Factor profile" contentClassName="pt-0">
            <FactorRadar factors={score.factors} />
          </SectionCard>
          <SectionCard title="Matched trends" description={score.matchedTrends.length ? "Live trends this idea taps into" : undefined}>
            {score.matchedTrends.length ? (
              <div className="flex flex-wrap gap-1.5">
                {score.matchedTrends.map((t) => (
                  <TrendChip key={t.id}>
                    {t.name}
                    <span className="text-[10px] text-primary/70 tabular">{t.similarity}%</span>
                  </TrendChip>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                No active trend matched.
                {FEATURES.trends && (
                  <>
                    {" "}
                    <Link href="/trends" className="text-primary underline-offset-2 hover:underline">
                      Browse trends
                    </Link>{" "}
                    to anchor this idea.
                  </>
                )}
              </p>
            )}
          </SectionCard>
        </div>
      </div>

      {/* AI suggestions */}
      <SectionCard title="Suggested improvements" description="Concrete edits ranked by expected lift" actions={<AIMetaBadge meta={meta} />}>
        <div className="space-y-4">
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-4">
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wide text-primary">
              <Wand2 className="size-3.5" /> Improved hook
            </div>
            <p className="mt-1.5 text-[15px] font-medium leading-snug">“{narrative.improvedHook}”</p>
            <Button size="sm" variant="secondary" className="mt-3 h-7 gap-1 text-xs" onClick={() => onUseHook(narrative.improvedHook)}>
              Use this hook <ArrowRight className="size-3" />
            </Button>
          </div>
          <ol className="space-y-2">
            {narrative.improvements.map((imp, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-[11px] font-semibold text-success tabular">{i + 1}</span>
                <span className="text-foreground/85">{imp}</span>
              </li>
            ))}
          </ol>
          {narrative.risks.length > 0 && (
            <div className={cn("rounded-lg border border-warning/30 bg-warning/8 p-3.5")}>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-warning">
                <AlertTriangle className="size-3.5" /> Risks to watch
              </div>
              <ul className="mt-1.5 space-y-1 text-xs text-foreground/80">
                {narrative.risks.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </SectionCard>
    </motion.div>
  );
}

function Tile({ icon: Icon, label, value, sub }: { icon: typeof Eye; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <Icon className="size-3.5" />
        <span className="truncate">{label}</span>
      </div>
      <div className="mt-1.5 text-xl font-semibold tabular leading-none">{value}</div>
      <div className="mt-1 truncate text-[11px] text-muted-foreground">{sub}</div>
    </div>
  );
}

/** Matched-trend tag; links to the trends page when that module is enabled. */
function TrendChip({ children }: { children: React.ReactNode }) {
  const className = "inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-xs font-medium text-primary";
  if (!FEATURES.trends) return <span className={className}>{children}</span>;
  return (
    <Link href="/trends" className={cn(className, "hover:bg-primary/15")}>
      {children}
    </Link>
  );
}
