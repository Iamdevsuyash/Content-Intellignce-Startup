"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Flame, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatTime } from "@/lib/editor/cut";
import { fetchMemeSuggestions } from "@/lib/editor/memes/client";
import type { MemeReason } from "@/lib/editor/memes/recommend";
import type { MemeSuggestions } from "@/lib/editor/memes/service";
import { addMeme } from "@/lib/editor/overlays";
import { showTimeOf } from "@/lib/editor/preview";
import { MEME_ITEM_MAX } from "@/lib/editor/memes/recommend";
import { MAX_MEMES, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { usePlayback, type PlaybackClock } from "./use-playback";

/** The card that carries a famous-format caption: a caption bar on the brand's gradient, no photo (`meme-templates.ts`). The owner can switch card style afterwards. */
const CAPTION_CARD = "caption-bar";
const ADD_ERROR = { unknown: "editor.memes.noRoom", blanks: "editor.memes.noRoom", full: "editor.memes.videoFull", "no-room": "editor.memes.noRoom" } as const;

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: MemeSuggestions };

interface TrendingMemesProps {
  plan: EditPlan;
  clock: PlaybackClock;
  onPlan: (plan: EditPlan) => void;
  onSelect: (id: string | null) => void;
  onShow: (sec: number) => void;
}

/**
 * Famous Indian meme formats that suit this business and are hot on Indian meme pages this week, each with
 * captions ready to use. One tap puts the caption in the video, on the same card the owner can then edit
 * (words, style, photo, time) in the editor below. The caption is ours; nothing is copied from a post.
 */
export function TrendingMemes({ plan, clock, onPlan, onSelect, onShow }: TrendingMemesProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState("");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const { description, tags } = plan.context;
  const tagKey = tags.join(",");

  // Nothing is fetched until the owner opens the list; then again (the server answers from its cache) when they type what it is about.
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetchMemeSuggestions({ description, tags: tagKey ? tagKey.split(",") : [], item }, ctrl.signal)
        .then((data) => setLoad({ state: "ready", data }))
        .catch(() => !ctrl.signal.aborted && setLoad((prev) => (prev.state === "ready" ? prev : { state: "error" })));
    }, 400);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, description, tagKey, item]);

  const add = (caption: string) => {
    const added = addMeme(plan, { templateId: CAPTION_CARD, fields: { caption }, startSec: clock.getState().time });
    if (!added.ok) return void toast.error(t(ADD_ERROR[added.reason], { max: MAX_MEMES }));
    onPlan(added.plan);
    onSelect(added.overlay.id);
    onShow(showTimeOf(added.overlay));
  };

  return (
    <details className="rounded-lg border px-3 py-2 text-sm" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer select-none font-medium">{t("editor.memes.trend.title")}</summary>
      <div className="mt-3 space-y-4">
        <p className="text-[13px] text-muted-foreground">{t("editor.memes.trend.help")}</p>
        <div className="grid gap-1.5 md:max-w-md">
          <Label htmlFor="trend-item" className="text-[13px] font-normal text-muted-foreground">
            {t("editor.memes.trend.item")}
          </Label>
          <Input id="trend-item" value={item} maxLength={MEME_ITEM_MAX} placeholder={t("editor.memes.trend.itemPlaceholder")} onChange={(e) => setItem(e.target.value)} />
        </div>

        {load.state === "loading" && (
          <p className="text-[13px] text-muted-foreground" role="status">
            {t("editor.memes.trend.loading")}
          </p>
        )}
        {load.state === "error" && (
          <p className="text-[13px] text-destructive" role="alert">
            {t("editor.memes.trend.failed")}
          </p>
        )}
        {load.state === "ready" && (
          <>
            {!load.data.live && <p className="text-[13px] text-muted-foreground">{t("editor.memes.trend.offline")}</p>}
            <ul className="grid gap-3" aria-label={t("editor.memes.trend.title")}>
              {load.data.recommendations.map((rec) => (
                <li key={rec.formatId} className="rounded-xl border p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{rec.name}</span>
                    <span className="text-[13px] text-muted-foreground">{rec.origin}</span>
                    {rec.reasons.map((reason, i) => (
                      <Reason key={i} reason={reason} />
                    ))}
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5">
                    {rec.captions.map((text) => (
                      <AddCaption key={text} text={text} clock={clock} onAdd={() => add(text)} />
                    ))}
                  </div>
                  {rec.sightings.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {rec.sightings.map((s) => (
                        <li key={s.url} className="text-[13px] text-muted-foreground">
                          <Flame className="me-1 inline size-3 text-orange-500" aria-hidden />
                          {t("editor.memes.trend.seen", { source: s.source })}:{" "}
                          <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                            {s.title} <ExternalLink className="inline size-3" aria-hidden />
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            {load.data.trending.length > 0 && (
              <div className="space-y-1.5 border-t pt-3">
                <h4 className="text-[13px] font-semibold text-muted-foreground">{t("editor.memes.trend.topTitle")}</h4>
                <ul className="space-y-1">
                  {load.data.trending.map((s) => (
                    <li key={s.url} className="text-[13px] text-muted-foreground">
                      <span className="me-1">{s.source}</span>
                      <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ul>
                <p className="text-[13px] text-muted-foreground">{t("editor.memes.trend.topNote")}</p>
              </div>
            )}
          </>
        )}
        <p className="text-[13px] text-muted-foreground">{t("editor.memes.trend.note")}</p>
      </div>
    </details>
  );
}

/** One caption with a button that adds it at the player's current time; only this redraws while the video plays. */
function AddCaption({ text, clock, onAdd }: { text: string; clock: PlaybackClock; onAdd: () => void }) {
  const t = useT();
  const { time } = usePlayback(clock);
  return (
    <div className="flex items-center gap-2 rounded-lg border px-3 py-2">
      <span className="min-w-0 flex-1 text-sm">{text}</span>
      <Button type="button" size="sm" variant="outline" className="shrink-0" onClick={onAdd}>
        <Plus className="size-4" /> {t("editor.memes.trend.add", { time: formatTime(time) })}
      </Button>
    </div>
  );
}

function Reason({ reason }: { reason: MemeReason }) {
  const t = useT();
  const label =
    reason.kind === "industry"
      ? t("editor.memes.trend.whyIndustry")
      : reason.kind === "general"
        ? t("editor.memes.trend.whyGeneral")
        : reason.kind === "words"
          ? t("editor.memes.trend.whyWords", { words: reason.words.join(", ") })
          : t("editor.memes.trend.whyTrending");
  return <span className={cn("rounded-full px-2 py-0.5 text-[13px]", reason.kind === "trending" ? "bg-orange-500/10 text-orange-600 dark:text-orange-400" : "bg-muted text-muted-foreground")}>{label}</span>;
}
