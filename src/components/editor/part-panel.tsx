"use client";

import { ArrowLeft, ArrowRight, Play, Scissors, Trash2 } from "lucide-react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { formatTime } from "@/lib/editor/cut";
import { movePart, removePart, setPhotoLength } from "@/lib/editor/default-plan";
import { MIN_SEGMENT_SEC, PHOTO_MAX_SEC, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { JoinPicker } from "./join-picker";

interface PartPanelProps {
  plan: EditPlan;
  library: Asset[];
  segmentId: string;
  busy: boolean;
  onPlan: (plan: EditPlan) => void;
  /** Opens the trim screen for this video part. */
  onTrim: () => void;
  /** Plays just this part in the player. */
  onPlay: () => void;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** What can be done to the video or photo part picked on the timeline: play it alone, trim it or set its time, change how it starts, move or remove it. (A meme part opens in the Memes tab.) */
export function PartPanel({ plan, library, segmentId, busy, onPlan, onTrim, onPlay }: PartPanelProps) {
  const t = useT();
  const index = plan.segments.findIndex((s) => s.id === segmentId);
  const seg = plan.segments[index];
  if (!seg) return null;
  const source = plan.sources.find((s) => s.id === seg.sourceId);
  const asset = source && source.kind !== "meme" ? library.find((a) => a.id === source.assetId) : undefined;
  const length = seg.endSec - seg.startSec;
  const isVideo = source?.kind === "video";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        {asset ? <AssetThumb asset={asset} className="aspect-[3/4] w-12 shrink-0 rounded-md" /> : <span className="block aspect-[3/4] w-12 shrink-0 rounded-md bg-muted" />}
        <div className="min-w-0">
          <div className="text-sm font-semibold">{t("editor.part.of", { n: index + 1, total: plan.segments.length })}</div>
          <div className="text-[13px] text-muted-foreground">
            {isVideo ? `${t("editor.edit.videoPart", { sec: round1(length) })} · ${formatTime(seg.startSec)} – ${formatTime(seg.endSec)}` : t("editor.part.photo")}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {isVideo && (
          <Button type="button" disabled={busy} onClick={onTrim}>
            <Scissors className="size-4" /> {t("editor.part.trim")}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={busy} onClick={onPlay}>
          <Play className="size-4" /> {t("editor.part.play")}
        </Button>
      </div>

      {!isVideo && (
        <div className="space-y-2 md:max-w-sm">
          <div className="text-sm">{t("editor.edit.photoLength", { sec: round1(length) })}</div>
          <Slider min={MIN_SEGMENT_SEC} max={PHOTO_MAX_SEC} step={0.5} value={[length]} disabled={busy} aria-label={t("editor.edit.photoLength", { sec: round1(length) })} onValueChange={([v]) => onPlan(setPhotoLength(plan, seg.id, v))} />
        </div>
      )}

      {index > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">{t("editor.part.starts")}</span>
          <JoinPicker plan={plan} segmentId={seg.id} part={index + 1} disabled={busy} plain onPlan={onPlan} />
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t pt-3">
        <Button type="button" size="sm" variant="outline" disabled={busy || index === 0} onClick={() => onPlan(movePart(plan, seg.id, -1))}>
          <ArrowLeft className="size-4 rtl:rotate-180" /> {t("editor.edit.moveUp")}
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={busy || index === plan.segments.length - 1} onClick={() => onPlan(movePart(plan, seg.id, 1))}>
          <ArrowRight className="size-4 rtl:rotate-180" /> {t("editor.edit.moveDown")}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={() => onPlan(removePart(plan, seg.id))}>
          <Trash2 className="size-4" /> {t("editor.edit.remove")}
        </Button>
      </div>
    </div>
  );
}
