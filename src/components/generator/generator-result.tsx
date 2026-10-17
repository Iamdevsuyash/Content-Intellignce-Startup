"use client";

import { motion } from "framer-motion";
import { CalendarPlus, Gauge, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { EmptyState } from "@/components/shared/empty-state";
import { ScoreRing, scoreLabel } from "@/components/shared/score-ring";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { FEATURES } from "@/lib/features";
import { FORMAT_META, PLATFORM_META } from "@/lib/types";
import { CopyButton } from "./copy-button";
import type { Generation } from "./generator-workbench";

interface Props {
  generation: Generation | null;
  loading: boolean;
  error: string | null;
  onRegenerate: () => void;
  onSwapHook: (hook: string) => void;
}

function tomorrow() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function GeneratorResult({ generation, loading, error, onRegenerate, onSwapHook }: Props) {
  const [adding, setAdding] = useState(false);
  const router = useRouter();

  if (loading && !generation) return <ResultSkeleton />;

  if (!generation) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Your content will appear here"
        description="Fill in the brief on the left and hit Generate. You'll get a hook, script, scene breakdown, caption, hashtags and a predicted score."
        className="min-h-[420px]"
      />
    );
  }

  const { result, input, meta } = generation;
  const allText = [
    `HOOK\n${result.hook}`,
    `IDEA\n${result.idea}`,
    `SCRIPT\n${result.script}`,
    `SCENES\n${result.scenes.map((s) => `${s.scene}. [${s.duration}] ${s.visual} — ${s.audio}`).join("\n")}`,
    `CAPTION\n${result.caption}`,
    `HASHTAGS\n${result.hashtags.map((h) => `#${h}`).join(" ")}`,
    `CTA\n${result.cta}`,
  ].join("\n\n");

  const addToCalendar = async () => {
    setAdding(true);
    try {
      const res = await fetch("/api/calendar", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          id: `cal_${Date.now()}`,
          title: result.hook.slice(0, 80),
          date: tomorrow(),
          time: "19:00",
          platform: input.platform,
          format: input.contentType,
          category: "educational",
          status: "draft",
          notes: result.caption,
          predictedScore: result.predictedScore,
          source: "ai",
        }),
      });
      if (!res.ok) throw new Error("Failed to add");
      toast.success("Added to calendar as a draft", { description: `Scheduled for tomorrow at 7:00 PM on ${PLATFORM_META[input.platform].label}.`, action: { label: "Open", onClick: () => router.push("/calendar") } });
    } catch {
      toast.error("Could not add to calendar");
    } finally {
      setAdding(false);
    }
  };

  const predictHref = `/predict?idea=${encodeURIComponent(`${result.hook} ${result.idea}`)}&platform=${input.platform}&format=${input.contentType}`;

  return (
    <motion.div key={generation.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className={loading ? "space-y-4 opacity-60" : "space-y-4"}>
      {error && <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</div>}

      <Card className="gap-0 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <ScoreRing score={result.predictedScore} size={88} label={scoreLabel(result.predictedScore)} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>{PLATFORM_META[input.platform].label}</span>
              <span>·</span>
              <span>{FORMAT_META[input.contentType].label}</span>
              <span>·</span>
              <span className="capitalize">{input.tone}</span>
              <AIMetaBadge meta={meta} className="ml-auto" />
            </div>
            <h3 className="mt-2 text-lg font-semibold leading-snug tracking-tight">{result.hook}</h3>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {result.alternativeHooks.map((h) => (
                <button key={h} type="button" onClick={() => onSwapHook(h)} className="rounded-xl border border-border bg-surface px-2 py-1 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground" title="Use this hook">
                  {h}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
          <CopyButton text={allText} label="Copy all" className="text-foreground" />
          <Button variant="outline" size="sm" className="gap-1.5" onClick={onRegenerate} disabled={loading}>
            <RefreshCw className="size-3.5" /> Regenerate
          </Button>
          {FEATURES.predict && (
            <Button variant="outline" size="sm" className="gap-1.5" asChild>
              <Link href={predictHref}>
                <Gauge className="size-3.5" /> Predict performance
              </Link>
            </Button>
          )}
          {FEATURES.calendar && (
            <Button size="sm" className="gap-1.5" onClick={addToCalendar} disabled={adding}>
              <CalendarPlus className="size-3.5" /> {adding ? "Adding…" : "Add to calendar"}
            </Button>
          )}
        </div>
      </Card>

      <SectionCard title="Content idea">
        <p className="text-sm leading-relaxed text-foreground/90">{result.idea}</p>
      </SectionCard>

      <SectionCard title={input.contentType === "carousel" ? "Slide script" : "Script"} actions={<CopyButton text={result.script} />}>
        <pre className="whitespace-pre-wrap rounded-xl bg-surface p-4 font-mono text-[12.5px] leading-relaxed text-foreground/90">{result.script}</pre>
      </SectionCard>

      <SectionCard title="Scene breakdown" contentClassName="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">#</TableHead>
              <TableHead className="w-24">Duration</TableHead>
              <TableHead>Visual</TableHead>
              <TableHead>Audio / text</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.scenes.map((s) => (
              <TableRow key={s.scene}>
                <TableCell className="tabular text-muted-foreground">{s.scene}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{s.duration}</TableCell>
                <TableCell className="text-xs">{s.visual}</TableCell>
                <TableCell className="text-xs">{s.audio}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionCard>

      <div className="grid gap-4 md:grid-cols-2">
        <SectionCard title="Caption" actions={<CopyButton text={result.caption} />}>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{result.caption}</p>
        </SectionCard>
        <div className="space-y-4">
          <SectionCard title="Hashtags" actions={<CopyButton text={result.hashtags.map((h) => `#${h}`).join(" ")} label="Copy all" />}>
            <div className="flex flex-wrap gap-1.5">
              {result.hashtags.map((h) => (
                <span key={h} className="rounded-sm bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                  #{h}
                </span>
              ))}
            </div>
          </SectionCard>
          <SectionCard title="Call to action" actions={<CopyButton text={result.cta} />}>
            <p className="text-sm font-medium">{result.cta}</p>
          </SectionCard>
        </div>
      </div>
    </motion.div>
  );
}

function ResultSkeleton() {
  return (
    <div className="space-y-4">
      <Card className="p-5">
        <div className="flex gap-4">
          <Skeleton className="size-22 rounded-full" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-6 w-3/4" />
            <div className="flex gap-2">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-6 w-40" />
            </div>
          </div>
        </div>
      </Card>
      <Skeleton className="h-24 w-full rounded-2xl" />
      <Skeleton className="h-56 w-full rounded-2xl" />
      <Skeleton className="h-40 w-full rounded-2xl" />
    </div>
  );
}
