"use client";

import { useMemo, useState } from "react";
import { Check, Download, Laugh, Loader2, Pencil, RotateCcw, Rows3, SunMedium, Type, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requestRender, type RenderedEdit } from "@/lib/editor/client";
import { lengthOf } from "@/lib/editor/default-plan";
import { fitOverlaysReport, overlayOf } from "@/lib/editor/overlays";
import { partSpans, showTimeOf } from "@/lib/editor/preview";
import { EDITOR_MAX_SEC, type EditPlan, type Overlay } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { CardsPanel } from "./cards-panel";
import { Cutter } from "./cutter";
import { LightPanel } from "./light-panel";
import { MemesPanel } from "./memes-panel";
import { PartPanel } from "./part-panel";
import { PreviewPlayer } from "./preview-player";
import { StoryTimeline } from "./story-timeline";
import { TipsStrip } from "./tips-strip";
import { useOverlayImages } from "./use-overlay-images";
import { usePlaybackClock } from "./use-playback";

interface EditStepProps {
  plan: EditPlan;
  library: Asset[];
  disabled: boolean;
  onPlan: (plan: EditPlan) => void;
  onRestart: () => void;
}

type Tool = "part" | "light" | "cards" | "memes";
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The editing screen: the video plays on the left exactly as it will come out, the timeline beside it shows what
 * comes when, and the tools work on what is picked there (a part, the light, the words, the memes). Trimming a
 * video part opens its own screen and comes back with Done.
 */
export function EditStep({ plan, library, disabled, onPlan: setPlan, onRestart }: EditStepProps) {
  const t = useT();
  // A cut can shorten the video, so the cards and memes are re-placed after every change; a meme with no room left goes, and we say so.
  const onPlan = (next: EditPlan) => {
    const { plan: fitted, dropped } = fitOverlaysReport(next);
    if (dropped.length) toast.message(t("editor.memes.dropped"));
    setPlan(fitted);
  };
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RenderedEdit | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("part");
  const [trimming, setTrimming] = useState<string | null>(null);
  const [memeId, setMemeId] = useState<string | null>(null);
  const total = lengthOf(plan);
  const tooLong = total > EDITOR_MAX_SEC + 0.001;
  const spans = useMemo(() => partSpans(plan), [plan]);
  const clock = usePlaybackClock(total);
  const overlayImages = useOverlayImages(plan.overlays);

  // The part the tools work on: the one picked on the timeline, else the first.
  const selectedId = picked && plan.segments.some((s) => s.id === picked) ? picked : (plan.segments[0]?.id ?? null);
  const trimSeg = trimming ? plan.segments.find((s) => s.id === trimming) : undefined;
  const trimSource = trimSeg ? plan.sources.find((s) => s.id === trimSeg.sourceId) : undefined;
  const trimAsset = trimSource?.kind === "video" ? library.find((a) => a.id === trimSource.assetId) : undefined;

  const show = (sec: number) => {
    clock.pause();
    clock.seek(sec);
  };
  const selectPart = (segmentId: string) => {
    setPicked(segmentId);
    setTool("part");
  };
  const selectOverlay = (o: Overlay, seek = true) => {
    setTool(o.kind === "meme" ? "memes" : "cards");
    if (o.kind === "meme") setMemeId(o.id);
    if (seek) show(showTimeOf(o));
  };
  const showCard = (kind: "hook" | "followup") => {
    const card = overlayOf(plan, kind);
    if (card) show(showTimeOf(card));
    else show(kind === "hook" ? 0 : Math.max(0, total - 0.5));
  };
  const trim = (segmentId: string) => {
    clock.pause();
    setTrimming(segmentId);
  };

  const make = async () => {
    clock.pause();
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
      <SectionCard
        title={t("editor.edit.done")}
        actions={
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setResult(null)}>
              <Pencil className="size-4" /> {t("editor.edit.keepEditing")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={onRestart}>
              <RotateCcw className="size-4" /> {t("editor.edit.again")}
            </Button>
          </div>
        }
      >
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

  // Trimming is a screen of its own: the whole clip with the part kept marked on it, then back to the video.
  if (trimSeg && trimAsset) {
    const n = plan.segments.indexOf(trimSeg) + 1;
    return (
      <SectionCard
        title={t("editor.trim.title", { n })}
        description={t("editor.trim.help")}
        actions={
          <Button type="button" onClick={() => setTrimming(null)}>
            <Check className="size-4" /> {t("editor.trim.done")}
          </Button>
        }
      >
        <Cutter key={trimSeg.id} plan={plan} segmentId={trimSeg.id} src={assetFileUrl(trimAsset.id)} look={plan.look} onPlan={onPlan} />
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
            <div className="grid gap-6 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
              <div className="md:sticky md:top-4 md:self-start">
                <PreviewPlayer plan={plan} spans={spans} clock={clock} overlayImages={overlayImages} total={total} />
              </div>
              <div className="min-w-0 space-y-5">
                <StoryTimeline plan={plan} library={library} spans={spans} total={total} clock={clock} selectedId={selectedId} selectedMemeId={tool === "memes" ? memeId : null} onPlan={onPlan} onSelectPart={selectPart} onSelectOverlay={selectOverlay} />
                <Tabs value={tool} onValueChange={(v) => setTool(v as Tool)}>
                  <TabsList className="grid w-full grid-cols-2 group-data-horizontal/tabs:h-auto sm:flex sm:w-fit sm:flex-wrap sm:justify-start">
                    <TabsTrigger value="part" className="gap-1.5 px-3">
                      <Rows3 className="size-3.5" /> {t("editor.edit.part", { n: Math.max(1, plan.segments.findIndex((s) => s.id === selectedId) + 1) })}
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
                  <TabsContent value="part" className="pt-3">
                    {selectedId && <PartPanel plan={plan} library={library} segmentId={selectedId} busy={busy} onPlan={onPlan} onTrim={() => trim(selectedId)} />}
                  </TabsContent>
                  <TabsContent value="light" className="pt-3">
                    <LightPanel plan={plan} disabled={busy} onPlan={onPlan} />
                  </TabsContent>
                  <TabsContent value="cards" className="pt-3">
                    <CardsPanel plan={plan} disabled={busy} onPlan={onPlan} onShow={showCard} />
                  </TabsContent>
                  <TabsContent value="memes" className="pt-3">
                    <MemesPanel plan={plan} library={library} locked={disabled} clock={clock} selectedId={memeId} onSelect={setMemeId} onPlan={onPlan} onShow={show} />
                  </TabsContent>
                </Tabs>
              </div>
            </div>
          </>
        )}
      </div>
    </SectionCard>
  );
}
