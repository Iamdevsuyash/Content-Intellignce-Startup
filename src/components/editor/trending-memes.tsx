"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, Flame, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MemeSpec } from "@/lib/editor/meme-parts";
import { fetchMemeFaces, fetchMemeSuggestions, saveMemeFace } from "@/lib/editor/memes/client";
import type { PublicMemeFace } from "@/lib/editor/memes/face-route";
import type { MemeReason } from "@/lib/editor/memes/recommend";
import type { MemeSuggestions } from "@/lib/editor/memes/service";
import { MEME_ITEM_MAX } from "@/lib/editor/memes/recommend";
import type { EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The card that carries a famous-format caption: a caption bar above a picture (`meme-templates.ts`), the famous
 * picture when the owner picks one, else the brand's gradient. The owner can switch card style afterwards.
 */
const CAPTION_CARD = "caption-bar";

type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: MemeSuggestions };

interface TrendingMemesProps {
  plan: EditPlan;
  /** Demo mode or a viewer: the famous pictures show, but cannot be saved into a video. */
  locked: boolean;
  /** Puts the meme into the video where the owner chose (`MemesPanel`). */
  onAdd: (meme: MemeSpec) => void;
  /** A famous picture was saved to Brand Assets (so the meme editor offers it too). */
  onPicture: (asset: Asset) => void;
}

/**
 * Famous Indian meme formats that suit this business and are hot on Indian meme pages this week, each with
 * captions ready to use and the famous pictures people know each one by (the face and its dialogue). One tap puts
 * the caption in the video, as a meme part where the owner chose, on a card with the picture they picked under it;
 * they can then edit it (words, style, photo, length) in the editor below. The caption is ours; a picture is saved
 * to their Brand Assets with its credit only when they choose it.
 */
export function TrendingMemes({ plan, locked, onAdd, onPicture }: TrendingMemesProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [item, setItem] = useState("");
  const [load, setLoad] = useState<Load>({ state: "loading" });
  /** The picture picked per format, and pictures already saved (so adding again saves nothing new). */
  const [faceFor, setFaceFor] = useState<Record<string, string | null>>({});
  const saved = useRef(new Map<string, string>());
  const [saving, setSaving] = useState<string | null>(null);

  const add = async (formatId: string, caption: string) => {
    const faceId = faceFor[formatId];
    if (!faceId || locked) return onAdd({ templateId: CAPTION_CARD, fields: { caption } });
    setSaving(caption);
    try {
      let assetId = saved.current.get(faceId);
      if (!assetId) {
        const result = await saveMemeFace(formatId, faceId);
        onPicture(result.asset);
        assetId = result.asset.id;
        saved.current.set(faceId, assetId);
      }
      onAdd({ templateId: CAPTION_CARD, fields: { caption }, images: [assetId] });
    } catch (err) {
      toast.error(`${t("editor.memes.faces.failed")}: ${err instanceof Error ? err.message : ""}`);
    } finally {
      setSaving(null);
    }
  };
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
                  <FaceStrip formatId={rec.formatId} selected={faceFor[rec.formatId] ?? null} locked={locked} onSelect={(id) => setFaceFor((m) => ({ ...m, [rec.formatId]: id }))} />
                  <div className="mt-2 flex flex-col gap-1.5">
                    {rec.captions.map((text) => (
                      <AddCaption key={text} text={text} withPicture={Boolean(faceFor[rec.formatId]) && !locked} busy={saving === text} disabled={saving !== null} onAdd={() => void add(rec.formatId, text)} />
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

/** One caption with a button that puts it into the video, where the owner chose above (with the picked picture, if any). */
function AddCaption({ text, withPicture, busy, disabled, onAdd }: { text: string; withPicture: boolean; busy: boolean; disabled: boolean; onAdd: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center gap-2 rounded-lg border px-3 py-2">
      <span className="min-w-0 flex-1 text-sm">{text}</span>
      <Button type="button" size="sm" variant="outline" className="shrink-0" disabled={disabled} onClick={onAdd}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} {t(busy ? "editor.memes.faces.saving" : withPicture ? "editor.memes.faces.addWith" : "editor.memes.trend.add")}
      </Button>
    </div>
  );
}

/**
 * The famous pictures of one format (the face and its dialogue), found by the server when the list opens. Tap one to
 * put it under the caption; tap it again to go back to the brand's colours. Hidden for a format with none.
 */
function FaceStrip({ formatId, selected, locked, onSelect }: { formatId: string; selected: string | null; locked: boolean; onSelect: (id: string | null) => void }) {
  const t = useT();
  const [faces, setFaces] = useState<PublicMemeFace[] | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchMemeFaces(formatId, ctrl.signal)
      .then(setFaces)
      .catch(() => !ctrl.signal.aborted && setFaces([]));
    return () => ctrl.abort();
  }, [formatId]);

  if (faces === null) {
    return (
      <p className="mt-2 text-[13px] text-muted-foreground" role="status">
        {t("editor.memes.faces.loading")}
      </p>
    );
  }
  if (!faces.length) return null;
  const picked = faces.find((f) => f.id === selected);

  return (
    <div className="mt-2 space-y-1.5">
      <div className="text-[13px] font-medium">{t("editor.memes.faces.title")}</div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label={t("editor.memes.faces.title")}>
        {faces.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={f.id === selected}
            aria-label={f.dialogue || f.title}
            title={f.dialogue || f.title}
            disabled={locked}
            onClick={() => onSelect(f.id === selected ? null : f.id)}
            className={cn(
              "shrink-0 overflow-hidden rounded-lg bg-muted ring-offset-2 ring-offset-background transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
              f.id === selected ? "ring-2 ring-primary" : "opacity-85 hover:opacity-100",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a picture our server fetched from the search */}
            <img src={f.image} alt="" loading="lazy" className="h-16 w-28 object-cover" />
          </button>
        ))}
      </div>
      {picked && (
        <p className="text-[13px]">
          “{picked.dialogue || picked.title}” ·{" "}
          <a href={picked.pageUrl} target="_blank" rel="noopener noreferrer" className="text-muted-foreground underline underline-offset-2 hover:text-foreground">
            {picked.host} <ExternalLink className="inline size-3" aria-hidden />
          </a>
        </p>
      )}
      <p className="text-[13px] text-muted-foreground">{t(locked ? "editor.memes.faces.locked" : "editor.memes.faces.help")}</p>
      <p className="text-[13px] text-muted-foreground">{t("editor.memes.faces.rights")}</p>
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
