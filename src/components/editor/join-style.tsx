"use client";

import { joinStyleOf, setAllJoins } from "@/lib/editor/cut";
import { TRANSITION_KINDS, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { JOIN_KIND } from "./join-picker";

interface JoinStyleProps {
  plan: EditPlan;
  disabled?: boolean;
  onPlan: (plan: EditPlan) => void;
}

/**
 * How every change of shot happens, in one tap: the simple way to join clips (and the memes between them). A single
 * join can still be changed on its part. Hidden when the video is one shot.
 */
export function JoinStyle({ plan, disabled, onPlan }: JoinStyleProps) {
  const t = useT();
  const style = joinStyleOf(plan);
  if (style === null) return null;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("editor.joins.title")}>
        <span className="me-1 text-sm font-medium">{t("editor.joins.title")}</span>
        {TRANSITION_KINDS.map((k) => {
          const { icon: Icon, label } = JOIN_KIND[k];
          return (
            <button
              key={k}
              type="button"
              disabled={disabled}
              aria-pressed={style === k}
              onClick={() => onPlan(setAllJoins(plan, k))}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                style === k ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:border-primary/50",
              )}
            >
              <Icon className="size-3.5" /> {t(label)}
            </button>
          );
        })}
      </div>
      <p className="text-[13px] text-muted-foreground">{t(style === "mixed" ? "editor.joins.mixed" : "editor.joins.hint")}</p>
    </div>
  );
}
