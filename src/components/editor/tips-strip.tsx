"use client";

import { useEffect, useMemo, useState } from "react";
import { Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tipsFor } from "@/lib/editor/tips";
import type { EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";

const HIDDEN_KEY = "sitare.editor.tips.hidden";

/** One tip at a time above the tools; it follows the plan and disappears when nothing needs saying. */
export function TipsStrip({ plan }: { plan: EditPlan }) {
  const t = useT();
  // Hidden until the browser's choice is read, so a hidden strip never flashes.
  const [hidden, setHidden] = useState(true);
  const [shownId, setShownId] = useState<string | null>(null);
  const tips = useMemo(() => tipsFor(plan), [plan]);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        setHidden(window.localStorage.getItem(HIDDEN_KEY) === "1");
      } catch {
        setHidden(false);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  if (hidden || tips.length === 0) return null;
  // Keep the tip the owner is reading while it still applies; otherwise fall back to the most important.
  const index = Math.max(0, tips.findIndex((tip) => tip.id === shownId));
  const tip = tips[index];

  const hide = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(HIDDEN_KEY, "1");
    } catch {
      /* the strip still hides for this visit */
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
      <Lightbulb className="size-4 shrink-0 text-primary" aria-hidden />
      <p className="min-w-48 flex-1">
        <span className="sr-only">{t("editor.tips.label")}: </span>
        {t(`editor.tips.${tip.id}`, tip.values)}
      </p>
      <div className="flex shrink-0 items-center gap-1">
        {tips.length > 1 && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setShownId(tips[(index + 1) % tips.length].id)}>
            {t("editor.tips.next")}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={hide}>
          {t("editor.tips.hide")}
        </Button>
      </div>
    </div>
  );
}
