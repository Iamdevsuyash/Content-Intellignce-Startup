"use client";

import { Blend, MoveRight, PanelLeftOpen, Scissors, Wind, ZoomIn, type LucideIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { joinRoom, setJoin } from "@/lib/editor/cut";
import { DEFAULT_TRANSITION_SEC, TRANSITION_KINDS, TRANSITION_RANGE, type EditPlan, type TransitionKind } from "@/lib/editor/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Icon and name of each transition, shared with the style row (`join-style.tsx`). */
export const JOIN_KIND: Record<TransitionKind, { icon: LucideIcon; label: MessageKey }> = {
  cut: { icon: Scissors, label: "editor.join.cut" },
  fade: { icon: Blend, label: "editor.join.fade" },
  slide: { icon: MoveRight, label: "editor.join.slide" },
  wipe: { icon: PanelLeftOpen, label: "editor.join.wipe" },
  zoom: { icon: ZoomIn, label: "editor.join.zoom" },
  whip: { icon: Wind, label: "editor.join.whip" },
};

interface JoinPickerProps {
  plan: EditPlan;
  segmentId: string;
  /** 1-based number of the part this join starts. */
  part: number;
  disabled?: boolean;
  /** Just the chip, without the line it sits on between two parts in a list. */
  plain?: boolean;
  onPlan: (plan: EditPlan) => void;
}

/** The chip between two parts: shows how the later part begins and lets the user pick a transition. */
export function JoinPicker({ plan, segmentId, part, disabled, plain, onPlan }: JoinPickerProps) {
  const t = useT();
  const join = plan.segments.find((s) => s.id === segmentId)?.transitionIn;
  const kind: TransitionKind = join?.kind ?? "cut";
  const length = join && join.kind !== "cut" ? join.durationSec : DEFAULT_TRANSITION_SEC;
  const room = joinRoom(plan, segmentId);
  const { icon: Icon, label } = JOIN_KIND[kind];
  const name = kind === "cut" ? t(label) : `${t(label)} · ${length} s`;

  return (
    <div className={cn("relative flex", plain ? "" : "justify-center py-0.5")}>
      {!plain && <span aria-hidden className="absolute inset-x-8 top-1/2 h-px bg-border" />}
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={t("editor.join.change", { n: part, kind: name })}
            className={cn(
              "relative inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs shadow-sm transition hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              kind === "cut" ? "border-border text-muted-foreground" : "border-primary/40 text-primary",
            )}
          >
            <Icon className="size-3.5" /> {name}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72 space-y-3">
          <div className="text-sm font-medium">{t("editor.join.title", { n: part })}</div>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("editor.join.title", { n: part })}>
            {TRANSITION_KINDS.map((k) => {
              const { icon: KIcon, label: kLabel } = JOIN_KIND[k];
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={kind === k}
                  onClick={() => onPlan(setJoin(plan, segmentId, k, length))}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg border px-2 py-2 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    kind === k ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:border-primary/50",
                  )}
                >
                  <KIcon className="size-4" /> {t(kLabel)}
                </button>
              );
            })}
          </div>
          {kind !== "cut" && (
            <div className="space-y-2">
              <div className="text-xs text-muted-foreground">{t("editor.join.length", { sec: length })}</div>
              <Slider min={TRANSITION_RANGE.min} max={Math.max(TRANSITION_RANGE.min, room)} step={0.05} value={[length]} aria-label={t("editor.join.length", { sec: length })} onValueChange={([v]) => onPlan(setJoin(plan, segmentId, kind, v))} />
            </div>
          )}
          <p className="text-xs text-muted-foreground">{t("editor.join.hint")}</p>
        </PopoverContent>
      </Popover>
    </div>
  );
}
