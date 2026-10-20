"use client";

import { motion } from "framer-motion";
import { ArrowRight, Loader2, Wand2 } from "lucide-react";
import { useState } from "react";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { EmptyState } from "@/components/shared/empty-state";
import { ScorePill } from "@/components/shared/badges";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { OptimizedContent } from "@/lib/ai/schemas";
import { PLATFORM_META, PLATFORMS, type Platform } from "@/lib/types";
import { CopyButton } from "./copy-button";

type Goal = "reach" | "engagement" | "saves" | "conversions";

const SAMPLE = "Teeth whitening offer this month.\nGet 20% off professional whitening at our clinic. Call now to book.";

export function OptimizePanel({ defaultPlatform }: { defaultPlatform: Platform }) {
  const [content, setContent] = useState("");
  const [platform, setPlatform] = useState<Platform>(defaultPlatform);
  const [goal, setGoal] = useState<Goal>("engagement");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ data: OptimizedContent; meta: AIMeta } | null>(null);

  const run = async () => {
    setLoading(true);
    setError(null);
    try {
      setResult(await callAI<OptimizedContent>("/api/ai/optimize", { content, platform, goal }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Optimisation failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <Card className="gap-4 p-5">
        <div className="space-y-1.5">
          <Label htmlFor="opt-content">Paste your caption or script</Label>
          <Textarea id="opt-content" rows={9} value={content} onChange={(e) => setContent(e.target.value)} placeholder={SAMPLE} maxLength={3000} />
          {!content && (
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => setContent(SAMPLE)}>
              Use sample
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Platform</Label>
            <Select value={platform} onValueChange={(v) => setPlatform(v as Platform)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLATFORMS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PLATFORM_META[p].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Optimise for</Label>
            <Select value={goal} onValueChange={(v) => setGoal(v as Goal)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="reach">Reach</SelectItem>
                <SelectItem value="engagement">Engagement</SelectItem>
                <SelectItem value="saves">Saves</SelectItem>
                <SelectItem value="conversions">Conversions</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button className="w-full gap-2" onClick={run} disabled={loading || content.trim().length < 5}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
          {loading ? "Optimising…" : "Optimise content"}
        </Button>
        {error && <p className="text-xs text-destructive">{error}</p>}
      </Card>

      {!result ? (
        <EmptyState icon={Wand2} title="Optimised version appears here" description="NexoraLabsAI rewrites the hook, structures the body and adds a goal-specific CTA — and shows the before/after score." className="min-h-[360px]" />
      ) : (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
          <Card className="gap-3 p-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium">Hook score</span>
              <ScorePill score={result.data.scoreBefore} />
              <ArrowRight className="size-4 text-muted-foreground" />
              <ScorePill score={result.data.scoreAfter} />
              <span className="text-xs text-success">+{result.data.scoreAfter - result.data.scoreBefore} pts</span>
              <AIMetaBadge meta={result.meta} className="ml-auto" />
            </div>
          </Card>
          <SectionCard title="Optimised content" actions={<CopyButton text={result.data.optimized} />}>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{result.data.optimized}</p>
          </SectionCard>
          <div className="grid gap-4 md:grid-cols-2">
            <SectionCard title="What changed">
              <ul className="space-y-2.5">
                {result.data.changes.map((c, i) => (
                  <li key={i} className="text-sm">
                    <div className="font-medium">{c.what}</div>
                    <div className="text-xs text-muted-foreground">{c.why}</div>
                  </li>
                ))}
              </ul>
            </SectionCard>
            <div className="space-y-4">
              <SectionCard title="Alternative hooks">
                <ul className="space-y-1.5">
                  {result.data.hookOptions.map((h) => (
                    <li key={h} className="flex items-start justify-between gap-2 rounded-xl bg-surface px-3 py-2 text-xs">
                      <span>{h}</span>
                      <CopyButton text={h} label="" className="h-6 px-1.5" />
                    </li>
                  ))}
                </ul>
              </SectionCard>
              <SectionCard title="Hashtags" actions={<CopyButton text={result.data.hashtags.map((h) => `#${h}`).join(" ")} label="Copy all" />}>
                <div className="flex flex-wrap gap-1.5">
                  {result.data.hashtags.map((h) => (
                    <span key={h} className="rounded-sm bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                      #{h}
                    </span>
                  ))}
                </div>
              </SectionCard>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}
