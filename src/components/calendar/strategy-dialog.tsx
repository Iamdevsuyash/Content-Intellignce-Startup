"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { CalendarPlus, Loader2, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { CategoryBadge, FormatBadge, PlatformIcon, ScorePill } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { StrategyPlan } from "@/lib/ai/schemas";
import { PLATFORM_META, type CalendarItem, type Platform } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addDays, fmtTime, shortDate, startOfWeek } from "./date-utils";

const GOALS = ["Grow followers", "More enquiries", "Engagement", "Authority"];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  platforms: Platform[];
  onAddAll: (items: CalendarItem[]) => Promise<void>;
}

export function StrategyDialog({ open, onOpenChange, today, platforms, onAddAll }: Props) {
  const [startDate, setStartDate] = useState(addDays(today, 1));
  const [days, setDays] = useState(30);
  const [postsPerWeek, setPostsPerWeek] = useState(5);
  const [goals, setGoals] = useState<string[]>(["Grow followers", "More enquiries"]);
  const [selPlatforms, setSelPlatforms] = useState<Platform[]>(platforms);
  const [plan, setPlan] = useState<StrategyPlan | null>(null);
  const [meta, setMeta] = useState<AIMeta | null>(null);
  const [busy, setBusy] = useState<"generate" | "add" | null>(null);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const generate = async () => {
    setBusy("generate");
    try {
      const res = await callAI<StrategyPlan>("/api/ai/strategy", { startDate, days, postsPerWeek, goals, platforms: selPlatforms.length ? selPlatforms : undefined });
      setPlan(res.data);
      setMeta(res.meta);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate strategy");
    } finally {
      setBusy(null);
    }
  };

  const addAll = async () => {
    if (!plan) return;
    setBusy("add");
    const stamp = Date.now();
    const items: CalendarItem[] = plan.items.map((it, i) => ({
      id: `cal_ai_${stamp}_${i}`,
      workspaceId: "",
      title: it.title,
      date: it.date,
      time: it.time,
      platform: it.platform as Platform,
      format: it.format as CalendarItem["format"],
      category: it.category as CalendarItem["category"],
      status: "idea",
      notes: [it.hook, it.notes].filter(Boolean).join("\n\n"),
      predictedScore: Math.round(it.predictedScore),
      source: it.source,
    }));
    try {
      await onAddAll(items);
      onOpenChange(false);
      setPlan(null);
    } finally {
      setBusy(null);
    }
  };

  const weeks = useMemo(() => {
    if (!plan) return [];
    const map = new Map<string, StrategyPlan["items"]>();
    plan.items.forEach((it) => {
      const k = startOfWeek(it.date);
      map.set(k, [...(map.get(k) ?? []), it]);
    });
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }, [plan]);

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 p-0 sm:max-w-3xl">
        <DialogHeader className="border-b border-border px-6 py-4">
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" />
            Generate monthly content strategy
          </DialogTitle>
          <DialogDescription>A personalised {days}-day plan built from your best-performing categories, posting hours and live trends.</DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 scrollbar-thin">
          {!plan ? (
            <div className="grid gap-5 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="strat-start">Start date</Label>
                <Input id="strat-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label>Duration</Label>
                <div className="flex gap-1.5">
                  {[14, 21, 30].map((d) => (
                    <Button key={d} type="button" variant={days === d ? "default" : "outline"} size="sm" onClick={() => setDays(d)}>
                      {d} days
                    </Button>
                  ))}
                </div>
              </div>
              <div className="grid gap-2 md:col-span-2">
                <div className="flex items-center justify-between">
                  <Label>Posts per week</Label>
                  <span className="text-sm font-semibold tabular">{postsPerWeek}</span>
                </div>
                <Slider min={3} max={7} step={1} value={[postsPerWeek]} onValueChange={(v) => setPostsPerWeek(v[0] ?? 5)} />
                <div className="flex justify-between text-[10.5px] text-muted-foreground">
                  <span>3 · sustainable</span>
                  <span>7 · aggressive</span>
                </div>
              </div>
              <div className="grid gap-2">
                <Label>Goals</Label>
                <div className="flex flex-wrap gap-1.5">
                  {GOALS.map((g) => (
                    <button key={g} type="button" onClick={() => setGoals((s) => toggle(s, g))} aria-pressed={goals.includes(g)} className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", goals.includes(g) ? "border-primary bg-primary/15 text-primary" : "border-border bg-surface text-muted-foreground hover:text-foreground")}>
                      {g}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid gap-2">
                <Label>Platforms</Label>
                <div className="flex flex-wrap gap-1.5">
                  {platforms.map((p) => (
                    <button key={p} type="button" onClick={() => setSelPlatforms((s) => toggle(s, p))} aria-pressed={selPlatforms.includes(p)} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors", selPlatforms.includes(p) ? "border-primary bg-primary/15 text-primary" : "border-border bg-surface text-muted-foreground hover:text-foreground")}>
                      <PlatformIcon platform={p} className="size-3.5" />
                      {PLATFORM_META[p].label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wide text-primary">Theme</div>
                  <div className="text-lg font-semibold tracking-tight">{plan.theme}</div>
                  <p className="mt-1 text-xs text-muted-foreground">{plan.weeklyCadence}</p>
                </div>
                <AIMetaBadge meta={meta} />
              </div>

              <div>
                <div className="mb-2 text-sm font-semibold">Content pillars</div>
                <div className="space-y-2">
                  {plan.pillars.map((p, i) => (
                    <div key={p.name}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium">{p.name}</span>
                        <span className="text-muted-foreground tabular">{p.share}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <motion.div initial={{ width: 0 }} animate={{ width: `${p.share}%` }} transition={{ duration: 0.6, delay: i * 0.05 }} className="h-full rounded-full" style={{ background: `var(--chart-${(i % 5) + 1})` }} />
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-muted-foreground">{p.why}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-sm font-semibold">
                  {plan.items.length} posts across {weeks.length} weeks
                </div>
                <div className="space-y-4">
                  {weeks.map(([weekStart, items], wi) => (
                    <div key={weekStart}>
                      <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                        Week {wi + 1} · from {shortDate(weekStart)}
                      </div>
                      <ul className="divide-y divide-border rounded-md border border-border">
                        {items.map((it, i) => (
                          <li key={`${it.date}-${i}`} className="flex items-start gap-3 px-3 py-2">
                            <div className="w-16 shrink-0 text-[11px] text-muted-foreground tabular">
                              <div className="font-medium text-foreground">{shortDate(it.date)}</div>
                              <div>{fmtTime(it.time)}</div>
                            </div>
                            <span className="mt-0.5 shrink-0" style={{ color: PLATFORM_META[it.platform as Platform].color }}>
                              <PlatformIcon platform={it.platform as Platform} className="size-3.5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium leading-tight">{it.title}</div>
                              <div className="mt-0.5 text-xs italic text-muted-foreground">&ldquo;{it.hook}&rdquo;</div>
                              <div className="mt-1 flex flex-wrap items-center gap-1">
                                <FormatBadge format={it.format as CalendarItem["format"]} className="text-[10px]" />
                                <CategoryBadge category={it.category as CalendarItem["category"]} />
                                {it.source === "trend" && <span className="rounded-sm bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">Trend</span>}
                              </div>
                            </div>
                            <ScorePill score={it.predictedScore} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </div>

        <DialogFooter className="border-t border-border px-6 py-4">
          {!plan ? (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy !== null}>
                Cancel
              </Button>
              <Button onClick={generate} disabled={busy !== null || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)} className="gap-1.5">
                {busy === "generate" ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
                Generate plan
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => setPlan(null)} disabled={busy !== null}>
                Adjust options
              </Button>
              <Button variant="secondary" onClick={generate} disabled={busy !== null} className="gap-1.5">
                {busy === "generate" ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
                Regenerate
              </Button>
              <Button onClick={addAll} disabled={busy !== null} className="gap-1.5">
                {busy === "add" ? <Loader2 className="size-4 animate-spin" /> : <CalendarPlus className="size-4" />}
                Add all {plan.items.length} to calendar
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
