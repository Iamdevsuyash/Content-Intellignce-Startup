"use client";

import { Play, Scissors } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { splitPart } from "@/lib/editor/cut";
import { frameAt, type PartSpan } from "@/lib/editor/preview";
import { MIN_SEGMENT_SEC, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import { usePlayback, type PlaybackClock } from "./use-playback";

interface QuickActionsProps {
  plan: EditPlan;
  spans: PartSpan[];
  clock: PlaybackClock;
  disabled?: boolean;
  onPlan: (plan: EditPlan) => void;
}

/**
 * The two things owners do most, right under the player and acting where it is: cut the clip on screen in two, and
 * play just the part on screen to see it on its own (with the transition into it). Only this redraws while it plays.
 */
export function QuickActions({ plan, spans, clock, disabled, onPlan }: QuickActionsProps) {
  const t = useT();
  const { time } = usePlayback(clock);
  const main = frameAt(spans, time)?.main;
  if (!main) return null;
  const n = main.span.index + 1;
  const cut = main.span.kind === "video" ? splitPart(plan, main.span.id, main.atSec) : plan;

  const onCut = () => {
    if (cut === plan) return void toast.error(t("editor.cut.splitTooSmall", { sec: MIN_SEGMENT_SEC }));
    clock.pause();
    onPlan(cut);
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={disabled || main.span.kind !== "video"} onClick={onCut} title={main.span.kind === "video" ? undefined : t("editor.quick.cutVideoOnly")}>
        <Scissors className="size-4" /> {t("editor.quick.cutHere")}
      </Button>
      <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => clock.playRange(main.span.startSec, main.span.endSec)}>
        <Play className="size-4" /> {t("editor.quick.playPart", { n })}
      </Button>
    </div>
  );
}
