"use client";

import { useState } from "react";
import { Download, Laugh, Loader2, RotateCcw, Scissors, SunMedium, Type, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requestRender, type RenderedEdit } from "@/lib/editor/client";
import { lengthOf } from "@/lib/editor/default-plan";
import { fitOverlays } from "@/lib/editor/overlays";
import { EDITOR_MAX_SEC, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { CardsPanel } from "./cards-panel";
import { Cutter } from "./cutter";
import { LightPanel, type LightPreview } from "./light-panel";
import { MemesPanel } from "./memes-panel";
import { PartsList } from "./parts-list";
import { TipsStrip } from "./tips-strip";

interface EditStepProps {
  plan: EditPlan;
  library: Asset[];
  disabled: boolean;
  onPlan: (plan: EditPlan) => void;
  onRestart: () => void;
}

type Tool = "cut" | "light" | "cards" | "memes";
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The editing screen: tools for the chosen part on top (cut, light), the parts and their transitions below. */
export function EditStep({ plan, library, disabled, onPlan: setPlan, onRestart }: EditStepProps) {
  const t = useT();
  // A cut can shorten the video, so the hook and the closing card are re-placed after every change.
  const onPlan = (next: EditPlan) => setPlan(fitOverlays(next));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RenderedEdit | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("cut");
  const total = lengthOf(plan);
  const tooLong = total > EDITOR_MAX_SEC + 0.001;
  const sourceById = new Map(plan.sources.map((s) => [s.id, s]));
  const assetOf = (sourceId: string) => library.find((a) => a.id === sourceById.get(sourceId)?.assetId);
  const isVideoPart = (segmentId: string) => sourceById.get(plan.segments.find((s) => s.id === segmentId)?.sourceId ?? "")?.kind === "video";

  // The part shown in the tools: the one the user picked (else the first part); the cutter needs a video part.
  const shownId = picked && plan.segments.some((s) => s.id === picked) ? picked : (plan.segments[0]?.id ?? null);
  const cutId = shownId && isVideoPart(shownId) ? shownId : (plan.segments.find((s) => isVideoPart(s.id))?.id ?? null);
  const cutAsset = cutId ? assetOf(plan.segments.find((s) => s.id === cutId)!.sourceId) : undefined;
  const shownIndex = plan.segments.findIndex((s) => s.id === shownId);
  const shown = plan.segments[shownIndex];
  const shownAsset = shown ? assetOf(shown.sourceId) : undefined;
  const preview: LightPreview | null = shown && shownAsset ? { kind: isVideoPart(shown.id) ? "video" : "photo", src: assetFileUrl(shownAsset.id), atSec: shown.startSec, part: shownIndex + 1 } : null;

  // Frames for the card previews: the hook sits on the first part, the closing card on the last.
  const frameOf = (index: number, atEnd: boolean): LightPreview | null => {
    const seg = plan.segments[index];
    const asset = seg ? assetOf(seg.sourceId) : undefined;
    if (!seg || !asset) return null;
    const isVideo = isVideoPart(seg.id);
    return { kind: isVideo ? "video" : "photo", src: assetFileUrl(asset.id), atSec: atEnd ? Math.max(seg.startSec, seg.endSec - 0.1) : seg.startSec, part: index + 1 };
  };
  const cardPreviews = { hook: frameOf(0, false), followup: frameOf(plan.segments.length - 1, true) };

  const pick = (segmentId: string, cut?: boolean) => {
    setPicked(segmentId);
    if (cut) setTool("cut");
  };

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
      <div className="space-y-5">
        {busy && <p className="text-sm text-muted-foreground" role="status">{t("editor.edit.exporting")}</p>}
        {tooLong && <p className="text-sm text-destructive" role="alert">{t("editor.edit.tooLong", { max: EDITOR_MAX_SEC })}</p>}
        {plan.segments.length === 0 ? (
          <EmptyState icon={Wand2} title={t("editor.edit.noParts")} />
        ) : (
          <>
            <TipsStrip plan={plan} />
            <Tabs value={tool} onValueChange={(v) => setTool(v as Tool)}>
              <TabsList className="h-auto w-full flex-wrap justify-start sm:w-fit">
                <TabsTrigger value="cut" className="gap-1.5 px-3">
                  <Scissors className="size-3.5" /> {t("editor.tools.cut")}
                </TabsTrigger>
                <TabsTrigger value="light" className="gap-1.5 px-3">
                  <SunMedium className="size-3.5" /> {t("editor.tools.light")}
                </TabsTrigger>
                <TabsTrigger value="cards" className="gap-1.5 px-3">
                  <Type className="size-3.5" /> {t("editor.tools.cards")}
                </TabsTrigger>
                <TabsTrigger value="memes" className="gap-1.5 px-3">
                  <Laugh className="size-3.5" /> {t("editor.memes.tab")}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="cut" className="pt-3">
                {cutId && cutAsset ? (
                  <Cutter key={cutId} plan={plan} segmentId={cutId} src={assetFileUrl(cutAsset.id)} look={plan.look} onPlan={onPlan} />
                ) : (
                  <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">{t("editor.edit.noVideoToCut")}</p>
                )}
              </TabsContent>
              <TabsContent value="light" className="pt-3">
                <LightPanel plan={plan} preview={preview} disabled={busy} onPlan={onPlan} />
              </TabsContent>
              <TabsContent value="cards" className="pt-3">
                <CardsPanel plan={plan} previews={cardPreviews} disabled={busy} onPlan={onPlan} />
              </TabsContent>
              <TabsContent value="memes" className="pt-3">
                <MemesPanel plan={plan} library={library} locked={disabled} />
              </TabsContent>
            </Tabs>
            <PartsList plan={plan} library={library} activeId={tool === "cut" ? cutId : shownId} busy={busy} onPlan={onPlan} onPick={pick} />
          </>
        )}
      </div>
    </SectionCard>
  );
}
