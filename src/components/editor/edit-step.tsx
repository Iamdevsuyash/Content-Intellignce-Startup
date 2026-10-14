"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Download, Loader2, RotateCcw, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { AssetThumb, assetFileUrl } from "@/components/assets/asset-thumb";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { requestRender, type RenderedEdit } from "@/lib/editor/client";
import { lengthOf, movePart, removePart, setPhotoLength } from "@/lib/editor/default-plan";
import { EDITOR_MAX_SEC, MIN_SEGMENT_SEC, PHOTO_MAX_SEC, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";

interface EditStepProps {
  plan: EditPlan;
  library: Asset[];
  disabled: boolean;
  onPlan: (plan: EditPlan) => void;
  onRestart: () => void;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The parts of the video in order. The cutting tools replace the plain list in the next change. */
export function EditStep({ plan, library, disabled, onPlan, onRestart }: EditStepProps) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RenderedEdit | null>(null);
  const total = lengthOf(plan);
  const tooLong = total > EDITOR_MAX_SEC + 0.001;
  const sourceById = new Map(plan.sources.map((s) => [s.id, s]));
  const assetOf = (sourceId: string) => library.find((a) => a.id === sourceById.get(sourceId)?.assetId);

  const make = async () => {
    setBusy(true);
    try {
      setResult(await requestRender(plan));
    } catch (err) {
      toast.error(`${t("editor.edit.failed")}: ${err instanceof Error ? err.message : ""}`);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <SectionCard title={t("editor.edit.done")} actions={<Button type="button" size="sm" variant="outline" onClick={onRestart}><RotateCcw className="size-4" /> {t("editor.edit.again")}</Button>}>
        <div className="flex flex-col items-center gap-4">
          <video src={assetFileUrl(result.asset.id)} controls playsInline className="aspect-[9/16] max-h-[70vh] rounded-xl bg-black" />
          <Button asChild>
            <a href={assetFileUrl(result.asset.id)} download>
              <Download className="size-4" /> {t("editor.edit.download")}
            </a>
          </Button>
          {result.skippedOverlays > 0 && <p className="text-xs text-muted-foreground">{t("editor.edit.skipped")}</p>}
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title={t("editor.edit.title")}
      description={t("editor.edit.total", { sec: round1(total) })}
      actions={
        <Button type="button" onClick={() => void make()} disabled={disabled || busy || tooLong || plan.segments.length === 0}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} {t("editor.edit.export")}
        </Button>
      }
    >
      <div className="space-y-4">
        {busy && <p className="text-sm text-muted-foreground" role="status">{t("editor.edit.exporting")}</p>}
        {tooLong && <p className="text-sm text-destructive" role="alert">{t("editor.edit.tooLong", { max: EDITOR_MAX_SEC })}</p>}
        {plan.segments.length === 0 ? (
          <EmptyState icon={Wand2} title={t("editor.edit.noParts")} />
        ) : (
          <ol className="space-y-3">
            {plan.segments.map((seg, i) => {
              const source = sourceById.get(seg.sourceId);
              const asset = assetOf(seg.sourceId);
              const length = seg.endSec - seg.startSec;
              return (
                <li key={seg.id} className="flex items-center gap-3 rounded-lg border border-border p-2.5">
                  {asset && <AssetThumb asset={asset} className="aspect-[3/4] w-14 shrink-0 rounded-md" />}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-sm font-medium">{t("editor.edit.part", { n: i + 1 })}</div>
                    {source?.kind === "photo" ? (
                      <div className="space-y-1">
                        <div className="text-xs text-muted-foreground">{t("editor.edit.photoLength", { sec: round1(length) })}</div>
                        <Slider min={MIN_SEGMENT_SEC} max={PHOTO_MAX_SEC} step={0.5} value={[length]} onValueChange={([v]) => onPlan(setPhotoLength(plan, seg.id, v))} aria-label={t("editor.edit.photoLength", { sec: round1(length) })} disabled={busy} />
                      </div>
                    ) : (
                      <div className="text-xs text-muted-foreground">{t("editor.edit.videoPart", { sec: round1(length) })}</div>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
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
              );
            })}
          </ol>
        )}
      </div>
    </SectionCard>
  );
}
