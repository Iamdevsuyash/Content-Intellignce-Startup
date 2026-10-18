"use client";

import { Fragment } from "react";
import { ArrowDown, ArrowUp, Scissors, Trash2 } from "lucide-react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { formatTime } from "@/lib/editor/cut";
import { movePart, removePart, setPhotoLength } from "@/lib/editor/default-plan";
import { MIN_SEGMENT_SEC, PHOTO_MAX_SEC, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";
import { JoinPicker } from "./join-picker";

interface PartsListProps {
  plan: EditPlan;
  library: Asset[];
  /** The part shown in the tools above. */
  activeId: string | null;
  busy: boolean;
  onPlan: (plan: EditPlan) => void;
  /** Show a part in the tools; `cut` also switches to the cutting tool. */
  onPick: (segmentId: string, cut?: boolean) => void;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The parts in order, with the transition chip between each pair. */
export function PartsList({ plan, library, activeId, busy, onPlan, onPick }: PartsListProps) {
  const t = useT();
  const sourceById = new Map(plan.sources.map((s) => [s.id, s]));
  const assetOf = (sourceId: string) => library.find((a) => a.id === sourceById.get(sourceId)?.assetId);

  return (
    <ol className="space-y-1">
      {plan.segments.map((seg, i) => {
        const source = sourceById.get(seg.sourceId);
        const asset = assetOf(seg.sourceId);
        const length = seg.endSec - seg.startSec;
        return (
          <Fragment key={seg.id}>
            {i > 0 && (
              <li className="list-none">
                <JoinPicker plan={plan} segmentId={seg.id} part={i + 1} disabled={busy} onPlan={onPlan} />
              </li>
            )}
            <li className={cn("flex items-center gap-3 rounded-lg border p-2.5 transition", seg.id === activeId ? "border-primary bg-primary/5" : "border-border")}>
              <button type="button" onClick={() => onPick(seg.id)} aria-label={t("editor.edit.showPart", { n: i + 1 })} className="shrink-0 overflow-hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {asset ? <AssetThumb asset={asset} className="aspect-[3/4] w-14" /> : <span className="block aspect-[3/4] w-14 bg-muted" />}
              </button>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-sm font-medium">{t("editor.edit.part", { n: i + 1 })}</div>
                {source?.kind === "photo" ? (
                  <div className="space-y-1">
                    <div className="text-xs text-muted-foreground">{t("editor.edit.photoLength", { sec: round1(length) })}</div>
                    <Slider min={MIN_SEGMENT_SEC} max={PHOTO_MAX_SEC} step={0.5} value={[length]} onValueChange={([v]) => onPlan(setPhotoLength(plan, seg.id, v))} aria-label={t("editor.edit.photoLength", { sec: round1(length) })} disabled={busy} />
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">
                    {t("editor.edit.videoPart", { sec: round1(length) })} · {formatTime(seg.startSec)} – {formatTime(seg.endSec)}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 gap-1">
                {source?.kind === "video" && (
                  <Button type="button" size="icon" variant={seg.id === activeId ? "secondary" : "ghost"} aria-label={t("editor.edit.cutThis")} aria-pressed={seg.id === activeId} disabled={busy} onClick={() => onPick(seg.id, true)}>
                    <Scissors className="size-4" />
                  </Button>
                )}
                <Button type="button" size="icon" variant="ghost" aria-label={t("editor.edit.moveUp")} disabled={busy || i === 0} onClick={() => onPlan(movePart(plan, seg.id, -1))}>
                  <ArrowUp className="size-4" />
                </Button>
                <Button type="button" size="icon" variant="ghost" aria-label={t("editor.edit.moveDown")} disabled={busy || i === plan.segments.length - 1} onClick={() => onPlan(movePart(plan, seg.id, 1))}>
                  <ArrowDown className="size-4" />
                </Button>
                <Button type="button" size="icon" variant="ghost" aria-label={t("editor.edit.remove")} disabled={busy} onClick={() => onPlan(removePart(plan, seg.id))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
