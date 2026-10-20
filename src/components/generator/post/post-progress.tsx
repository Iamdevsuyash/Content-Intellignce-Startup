"use client";

import { Loader2 } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { useT } from "@/lib/i18n/client";
import { GENERATION_STAGES, type ContentGeneration } from "@/lib/types";
import { currentStageOf, isVideo, progressPercent, stageLabels } from "./model";

/** What is happening right now: one bar and one sentence, not a checklist of steps. */
export function PostProgress({ generation }: { generation: ContentGeneration }) {
  const t = useT();
  const video = isVideo(generation);
  const queued = generation.status === "queued";
  const stage = currentStageOf(generation);
  const record = generation.stages[stage];
  const improving = record?.status === "running" && (record.attempts ?? 0) > 1;
  const retrying = GENERATION_STAGES.some((s) => generation.stages[s]?.status === "running" && (generation.stages[s]?.attempts ?? 0) > 1);
  const title = queued ? t("post.progress.starting") : t(video ? "post.progress.makingVideo" : "post.progress.makingPost");

  return (
    <div className="space-y-5" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Loader2 className="size-5 animate-spin" aria-hidden />
        </span>
        <h3 className="text-lg font-semibold leading-tight">{title}</h3>
      </div>

      <div className="space-y-2">
        <Progress value={progressPercent(generation)} aria-label={title} className="h-3" />
        <p className="text-sm font-medium">
          {stageLabels(generation.format, t)[stage].doing}…
          {improving && <span className="font-normal text-muted-foreground">{t("post.progress.improving")}</span>}
        </p>
      </div>

      <p className="text-sm leading-relaxed text-muted-foreground">
        {retrying ? t(video ? "post.progress.retryingVideo" : "post.progress.retryingPost") : t(video ? "post.progress.usuallyVideo" : "post.progress.usuallyPost")}
      </p>
    </div>
  );
}
