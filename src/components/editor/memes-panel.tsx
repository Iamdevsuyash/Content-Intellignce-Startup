"use client";

import { useEffect, useState } from "react";
import { ExternalLink, Flame, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { fetchMemeSuggestions } from "@/lib/editor/client";
import type { MemeSuggestions } from "@/lib/editor/memes/service";
import type { MemeReason, MemeRecommendation } from "@/lib/editor/memes/recommend";
import { latestMemeStart, maxCardSec, MEME_DEFAULT_SEC, overlayOf, setMeme } from "@/lib/editor/overlays";
import { FIELD_MAX_CHARS, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { useLookFilter } from "./look-filter";
import type { LightPreview } from "./light-panel";
import { useCardPreview } from "./use-card-preview";

interface MemesPanelProps {
  plan: EditPlan;
  /** A frame to show the caption on (the first part). */
  preview: LightPreview | null;
  disabled?: boolean;
  onPlan: (plan: EditPlan) => void;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const CAPTION_MAX = 120;

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: MemeSuggestions };

/**
 * Meme ideas for this business: formats that suit its industry and are hot on Indian meme pages this
 * week, each with captions ready to use. The owner picks one, edits the words, sees exactly how the
 * strip will look, and places it on the video. The caption is drawn by us; nothing is copied from a post.
 */
export function MemesPanel({ plan, preview, disabled, onPlan }: MemesPanelProps) {
  const t = useT();
  const saved = overlayOf(plan, "meme");
  const [item, setItem] = useState("");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [formatId, setFormatId] = useState<string | null>(saved?.templateId ?? null);
  const [caption, setCaption] = useState(saved?.text ?? "");
  const [seconds, setSeconds] = useState<number | undefined>(saved?.durationSec);
  const [startSec, setStartSec] = useState<number | undefined>(saved?.startSec);
  const fx = useLookFilter(plan.look);
  const card = useCardPreview("meme", formatId, {}, caption);

  // Ask again (the server answers from its cache) when the owner types what the caption is about.
  const { description, tags } = plan.context;
  const tagKey = tags.join(",");
  useEffect(() => {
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
  }, [description, tagKey, item]);

  const longest = maxCardSec(plan);
  const shown = Math.min(seconds ?? MEME_DEFAULT_SEC, longest);
  const latest = latestMemeStart(plan, shown);
  const at = Math.min(startSec ?? saved?.startSec ?? 0, latest);

  const commit = (next: { formatId: string | null; caption: string; seconds?: number; startSec?: number }) => {
    setFormatId(next.formatId);
    setCaption(next.caption);
    setSeconds(next.seconds);
    setStartSec(next.startSec);
    onPlan(setMeme(plan, next.formatId ? { formatId: next.formatId, caption: next.caption, durationSec: next.seconds, startSec: next.startSec } : null));
  };

  const choose = (rec: MemeRecommendation, text: string) => commit({ formatId: rec.formatId, caption: text, seconds, startSec });
  const title = t("editor.memes.title");

  return (
    <section className="grid gap-5 md:grid-cols-[minmax(0,200px)_1fr]" aria-label={title}>
      {fx.defs}
      <div className="mx-auto w-40 md:w-full">
        <div className="relative aspect-[9/16] w-full overflow-hidden rounded-xl bg-muted">
          {preview &&
            (preview.kind === "video" ? (
              <video key={preview.src} src={preview.src} muted playsInline preload="metadata" aria-label={t("editor.cards.preview")} onLoadedMetadata={(e) => (e.currentTarget.currentTime = preview.atSec)} className="size-full object-cover" style={fx.style} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- auth-gated file route
              <img src={preview.src} alt={t("editor.cards.preview")} className="size-full object-cover" style={fx.style} />
            ))}
          {card.url && (
            // eslint-disable-next-line @next/next/no-img-element -- a blob made in the browser
            <img src={card.url} alt="" className="pointer-events-none absolute inset-0 size-full" />
          )}
        </div>
        <p className="mt-1.5 text-center text-xs text-muted-foreground" role="status">
          {card.state === "loading" ? t("editor.cards.previewLoading") : card.state === "error" ? t("editor.cards.previewFailed") : !formatId ? t("editor.memes.pickOne") : ""}
        </p>
      </div>

      <div className="space-y-4">
        <div>
          <h3 className="text-sm font-semibold">{title}</h3>
          <p className="text-sm text-muted-foreground">{t("editor.memes.help")}</p>
        </div>

        <div className="grid gap-1.5 md:max-w-md">
          <Label htmlFor="meme-item">{t("editor.memes.item")}</Label>
          <Input id="meme-item" value={item} maxLength={FIELD_MAX_CHARS} disabled={disabled} placeholder={t("editor.memes.itemPlaceholder")} onChange={(e) => setItem(e.target.value)} />
        </div>

        {formatId && (
          <div className="space-y-4 md:max-w-md">
            <div className="grid gap-1.5">
              <Label htmlFor="meme-caption">{t("editor.memes.caption")}</Label>
              <Input id="meme-caption" value={caption} maxLength={CAPTION_MAX} disabled={disabled} onChange={(e) => commit({ formatId, caption: e.target.value, seconds, startSec })} />
              <p className="text-xs text-muted-foreground">{t("editor.memes.captionHelp")}</p>
            </div>
            <div className="space-y-2">
              <div className="text-sm">{t("editor.memes.start", { sec: round1(at) })}</div>
              <Slider min={0} max={Math.max(0.5, latest)} step={0.5} value={[at]} disabled={disabled || latest <= 0} aria-label={t("editor.memes.start", { sec: round1(at) })} onValueChange={([v]) => commit({ formatId, caption, seconds, startSec: v })} />
            </div>
            <div className="space-y-2">
              <div className="text-sm">{t("editor.cards.length", { sec: round1(shown) })}</div>
              <Slider min={1} max={Math.max(1, longest)} step={0.5} value={[shown]} disabled={disabled} aria-label={t("editor.cards.length", { sec: round1(shown) })} onValueChange={([v]) => commit({ formatId, caption, seconds: v, startSec })} />
            </div>
            <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => commit({ formatId: null, caption: "" })}>
              <X className="size-4" /> {t("editor.cards.remove")}
            </Button>
          </div>
        )}

        {load.state === "loading" && (
          <p className="text-sm text-muted-foreground" role="status">
            {t("editor.memes.loading")}
          </p>
        )}
        {load.state === "error" && (
          <p className="text-sm text-destructive" role="alert">
            {t("editor.memes.failed")}
          </p>
        )}
        {load.state === "ready" && (
          <>
            {!load.data.live && <p className="text-xs text-muted-foreground">{t("editor.memes.offline")}</p>}
            <ul className="grid gap-3" aria-label={title}>
              {load.data.recommendations.map((rec) => {
                const active = formatId === rec.formatId;
                return (
                  <li key={rec.formatId} className={cn("rounded-xl border p-3", active ? "border-primary bg-primary/5" : "border-border")}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{rec.name}</span>
                      <span className="text-xs text-muted-foreground">{rec.origin}</span>
                      {rec.reasons.map((reason, i) => (
                        <Reason key={i} reason={reason} t={t} />
                      ))}
                    </div>
                    <div className="mt-2 flex flex-col gap-1.5" role="group" aria-label={rec.name}>
                      {rec.captions.map((text) => (
                        <button
                          key={text}
                          type="button"
                          disabled={disabled}
                          aria-pressed={active && caption === text}
                          onClick={() => choose(rec, text)}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-start text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                            active && caption === text ? "border-primary bg-primary/10" : "border-border hover:border-primary/50",
                          )}
                        >
                          {text}
                        </button>
                      ))}
                    </div>
                    {rec.sightings.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {rec.sightings.map((s) => (
                          <li key={s.url} className="text-xs text-muted-foreground">
                            <Flame className="me-1 inline size-3 text-orange-500" aria-hidden />
                            {t("editor.memes.seen", { source: s.source })}:{" "}
                            <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                              {s.title} <ExternalLink className="inline size-3" aria-hidden />
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {load.state === "ready" && load.data.trending.length > 0 && (
          <div className="space-y-1.5 border-t pt-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("editor.memes.trendingTitle")}</h4>
            <ul className="space-y-1">
              {load.data.trending.map((s) => (
                <li key={s.url} className="text-xs text-muted-foreground">
                  <span className="me-1">{s.source}</span>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">{t("editor.memes.trendingNote")}</p>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("editor.memes.note")}</p>
      </div>
    </section>
  );
}

function Reason({ reason, t }: { reason: MemeReason; t: ReturnType<typeof useT> }) {
  const label =
    reason.kind === "industry"
      ? t("editor.memes.whyIndustry")
      : reason.kind === "general"
        ? t("editor.memes.whyGeneral")
        : reason.kind === "words"
          ? t("editor.memes.whyWords", { words: reason.words.join(", ") })
          : t("editor.memes.whyTrending");
  return <span className={cn("rounded-full px-2 py-0.5 text-xs", reason.kind === "trending" ? "bg-orange-500/10 text-orange-600 dark:text-orange-400" : "bg-muted text-muted-foreground")}>{label}</span>;
}
