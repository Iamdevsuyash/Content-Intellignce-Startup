"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { GENERATION_STAGES, type ContentGeneration } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isVideo, outputNoun, stageLabels } from "./model";

/** Order-tracking style checklist of the stages, with elapsed time. */
export function PostProgress({ generation }: { generation: ContentGeneration }) {
  const elapsed = useElapsed(generation.createdAt);
  const retrying = GENERATION_STAGES.some((s) => (generation.stages[s]?.attempts ?? 0) > 1 && generation.stages[s]?.status === "running");

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold">{generation.status === "queued" ? "Getting started…" : `Making your ${outputNoun(generation)}…`}</h3>
        <span className="tabular text-xs text-muted-foreground" suppressHydrationWarning>
          {elapsed}
        </span>
      </div>

      <ol className="space-y-0">
        {GENERATION_STAGES.map((stage, i) => {
          const rec = generation.stages[stage];
          const label = stageLabels(generation.format)[stage];
          const done = rec?.status === "completed" || rec?.status === "skipped";
          const running = rec?.status === "running" || (generation.status === "queued" && i === 0);
          const text = rec?.status === "skipped" ? (label.skipped ?? label.done) : done ? label.done : label.doing;
          return (
            <li key={stage} className="relative flex gap-3 pb-4 last:pb-0">
              {i < GENERATION_STAGES.length - 1 && (
                <span className={cn("absolute left-[11px] top-6 h-[calc(100%-20px)] w-px", done ? "bg-success/50" : "bg-border")} aria-hidden />
              )}
              <span
                className={cn(
                  "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold",
                  done && "border-success bg-success text-white",
                  running && "border-primary bg-primary/10 text-primary",
                  !done && !running && "border-border bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3.5" /> : running ? <Loader2 className="size-3.5 animate-spin" /> : i + 1}
              </span>
              <span className={cn("pt-0.5 text-sm", done ? "text-foreground" : running ? "font-medium text-foreground" : "text-muted-foreground")}>
                {text}
                {running && (rec?.attempts ?? 0) > 1 && <span className="font-normal text-muted-foreground"> — improving it</span>}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="rounded-lg bg-muted/60 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
        {retrying
          ? `Our quality check found something to fix, so Sitare is improving the ${outputNoun(generation)} before showing it to you.`
          : `Usually ready in ${isVideo(generation) ? "about two minutes" : "under a minute"}. You can leave this page — the ${outputNoun(generation)} will be waiting in Your posts.`}
      </p>
    </div>
  );
}

function useElapsed(since: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}
