"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Laugh, Loader2, Minus, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/assets/upload";
import { formatTime } from "@/lib/editor/cut";
import { insertMeme, memeGaps, memePartsOf, moveMemePart, removeMemePart, setMemeLength, spotAt, updateMemePart, type MemePart, type MemeSpec, type MemeSpot } from "@/lib/editor/meme-parts";
import { matchMemes, memeById, missingMemeFields, starterFields, type MemeTemplate } from "@/lib/editor/meme-templates";
import { partSpans } from "@/lib/editor/preview";
import { FIELD_MAX_CHARS, MAX_MEMES, MEME_PART_SEC, type EditPlan } from "@/lib/editor/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Chip, MemePost } from "./meme-post";
import { TrendingMemes } from "./trending-memes";
import { useMemeThumbs } from "./use-meme-thumbs";
import { usePlayback, type PlaybackClock } from "./use-playback";

interface MemesPanelProps {
  plan: EditPlan;
  /** The workspace's pictures and videos; only pictures are offered. */
  library: Asset[];
  /** Demo mode or a viewer: memes in the video work, uploading, captions and saving a post do not. */
  locked: boolean;
  clock: PlaybackClock;
  /** The meme being edited: its part's id (picked here or on the timeline). */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onPlan: (plan: EditPlan) => void;
  /** Shows this moment in the player. */
  onShow: (sec: number) => void;
}

const ADD_ERROR = { unknown: "editor.memes.cannotAdd", blanks: "editor.memes.cannotAdd", full: "editor.memes.videoFull", "too-long": "editor.memes.tooLong" } as const;
/** How much Shorter and Longer change a meme. */
const STEP_SEC = 0.5;
/** "now" = where the player is; otherwise the gap with this many parts before it. */
type Where = "now" | number;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Memes in the video, made for owners who do not edit video. A meme is a part of its own: the owner picks where it
 * goes (between two parts, or where the player is, which cuts that clip in two) and one tap puts a ready meme there
 * (a suggested card with ready-made words). Nothing they filmed is covered; the parts after it just move later. Every
 * change (words, card, photo, length, place) shows in the player at once. The same meme can also be saved as an image post.
 */
export function MemesPanel({ plan, library, locked, clock, selectedId, onSelect, onPlan, onShow }: MemesPanelProps) {
  const t = useT();
  const memes = memePartsOf(plan);
  const meme = memes.find((m) => m.segment.id === selectedId) ?? memes.at(-1) ?? null;
  const cards = matchMemes(plan.context);
  const words = (key: MessageKey) => t(key);
  const gaps = memeGaps(plan);
  /** Famous pictures saved from the suggestions, offered in the meme editor like the owner's own. */
  const [found, setFound] = useState<Asset[]>([]);
  const [picked, setPicked] = useState<Where>(() => (gaps.length ? gaps[0].index : "now"));
  // A gap that went away (a part was removed) falls back to the player's spot.
  const where: Where = picked !== "now" && !gaps.some((g) => g.index === picked) ? "now" : picked;

  const insert = (spec: MemeSpec) => {
    const spot: MemeSpot | null = where === "now" ? spotAt(plan, clock.getState().time) : { kind: "gap", index: where };
    if (!spot) return;
    const added = insertMeme(plan, spec, spot);
    if (!added.ok) return void toast.error(t(ADD_ERROR[added.reason], { max: MAX_MEMES }));
    onPlan(added.plan);
    onSelect(added.segmentId);
    showMeme(added.plan, added.segmentId, onShow);
  };
  const add = () => {
    // The best-matching card not used yet, with its ready words.
    const used = new Set(memes.map((m) => m.source.templateId));
    const tpl = cards.find((c) => !used.has(c.id)) ?? cards[0];
    insert({ templateId: tpl.id, fields: starterFields(tpl.id, words) });
  };

  return (
    <div className="space-y-4">
      {memes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {memes.map((m, i) => (
            <Chip key={m.segment.id} active={m.segment.id === meme?.segment.id} onClick={() => (onSelect(m.segment.id), showMeme(plan, m.segment.id, onShow))}>
              <Laugh className="size-3.5" /> {t("editor.memes.chip", { n: i + 1, part: m.index + 1 })}
            </Chip>
          ))}
        </div>
      )}

      {memes.length < MAX_MEMES ? (
        <section className="space-y-2 rounded-xl border border-dashed p-3" aria-label={t("editor.memes.where")}>
          <div>
            <h3 className="text-sm font-semibold">{t("editor.memes.where")}</h3>
            <p className="text-[13px] text-muted-foreground">{t("editor.memes.whereHelp")}</p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("editor.memes.where")}>
            {gaps.map((g) => (
              <Chip key={g.index} active={where === g.index} onClick={() => (setPicked(g.index), onShow(g.sec))}>
                {t("editor.memes.between", { a: g.index, b: g.index + 1 })}
              </Chip>
            ))}
            <Chip active={where === "now"} onClick={() => setPicked("now")}>
              <SpotNow plan={plan} clock={clock} />
            </Chip>
          </div>
          <Button type="button" size="sm" onClick={add}>
            <Plus className="size-4" /> {t(memes.length ? "editor.memes.addAnother" : "editor.memes.add")}
          </Button>
        </section>
      ) : (
        <p className="text-[13px] text-muted-foreground">{t("editor.memes.videoFull", { max: MAX_MEMES })}</p>
      )}

      {memes.length < MAX_MEMES && <TrendingMemes plan={plan} locked={locked} onAdd={insert} onPicture={(asset) => setFound((list) => [asset, ...list.filter((a) => a.id !== asset.id)])} />}
      {meme && <MemeEditor key={meme.segment.id} plan={plan} meme={meme} cards={cards} library={[...found, ...library.filter((a) => !found.some((f) => f.id === a.id))]} locked={locked} clock={clock} words={words} onPlan={onPlan} onShow={onShow} onRemoved={() => onSelect(null)} />}
    </div>
  );
}

/** Shows a meme in the player, just inside it so the card is on screen. */
function showMeme(plan: EditPlan, segmentId: string, onShow: (sec: number) => void) {
  const span = partSpans(plan).find((s) => s.id === segmentId);
  if (span) onShow(span.startSec + span.inSec + Math.min(0.5, (span.endSec - span.startSec - span.inSec) / 2));
}

/** What adding at the player's spot does ("At 0:04.5: cuts part 2 in two"); only this redraws while the video plays. */
function SpotNow({ plan, clock }: { plan: EditPlan; clock: PlaybackClock }) {
  const t = useT();
  const { time } = usePlayback(clock);
  const spot = spotAt(plan, time);
  const at = formatTime(time);
  if (!spot) return <>{t("editor.memes.atNow", { time: at })}</>;
  if (spot.kind === "split") return <>{t("editor.memes.atSplit", { time: at, n: plan.segments.findIndex((s) => s.id === spot.segmentId) + 1 })}</>;
  if (spot.index === 0) return <>{t("editor.memes.atStart", { time: at })}</>;
  if (spot.index === plan.segments.length) return <>{t("editor.memes.atEnd", { time: at })}</>;
  return <>{t("editor.memes.atGap", { time: at, a: spot.index, b: spot.index + 1 })}</>;
}

interface MemeEditorProps {
  plan: EditPlan;
  meme: MemePart;
  cards: MemeTemplate[];
  library: Asset[];
  locked: boolean;
  clock: PlaybackClock;
  words: (key: MessageKey) => string;
  onPlan: (plan: EditPlan) => void;
  onShow: (sec: number) => void;
  onRemoved: () => void;
}

function MemeEditor({ plan, meme, cards, library, locked, clock, words, onPlan, onShow, onRemoved }: MemeEditorProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploaded, setUploaded] = useState<Asset[]>([]);
  const [uploading, setUploading] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const id = meme.segment.id;
  const tpl = memeById(meme.source.templateId) ?? cards[0];
  const fields = meme.source.fields ?? {};
  const images = meme.source.images ?? [];
  const room = Math.max(1, tpl.images);
  const missing = missingMemeFields(tpl.id, fields);
  const thumbs = useMemeThumbs(cards.map((c) => ({ templateId: c.id, fields: starterFields(c.id, words) })));
  const pictures = [...uploaded, ...library.filter((a) => a.mimeType.startsWith("image/") && !uploaded.some((u) => u.id === a.id))];
  const length = meme.segment.endSec - meme.segment.startSec;

  const edit = (change: Partial<MemeSpec>) => onPlan(updateMemePart(plan, id, change));
  // Keep the player on this meme while its look changes, so every change is seen at once.
  const show = (next: EditPlan = plan) => showMeme(next, id, onShow);
  const change = (next: EditPlan) => {
    if (next === plan) return;
    onPlan(next);
    show(next);
  };

  const pickCard = (cardId: string) => {
    if (cardId === tpl.id) return;
    const next = memeById(cardId)!;
    // The owner's own first line comes along to the new card; the rest starts with ready-made words.
    const first = fields[tpl.fields[0].key];
    const typed = first && first !== words(tpl.fields[0].starter) ? { [next.fields[0].key]: first } : {};
    edit({ templateId: cardId, fields: starterFields(cardId, words, typed) });
    show();
  };

  const setPictures = (next: string[]) => {
    edit({ images: next });
    show();
  };
  const togglePicture = (assetId: string) => setPictures(images.includes(assetId) ? images.filter((x) => x !== assetId) : [...images, assetId].slice(-room));

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("type", "photo");
      const res = await fetch("/api/assets", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { data?: Asset; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? t("editor.memes.uploadFailed"));
      setUploaded((list) => [json.data!, ...list]);
      setPictures([...images, json.data.id].slice(-room));
    } catch (err) {
      toast.error(`${file.name}: ${err instanceof Error ? err.message : t("editor.memes.uploadFailed")}`);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const shorter = setMemeLength(plan, id, length - STEP_SEC);
  const longer = setMemeLength(plan, id, length + STEP_SEC);
  const earlier = moveMemePart(plan, id, -1);
  const later = moveMemePart(plan, id, 1);
  const play = () => {
    const span = partSpans(plan).find((s) => s.id === id);
    if (span) clock.playRange(span.startSec, span.endSec);
  };

  return (
    <div className="space-y-5 rounded-xl border p-3 sm:p-4">
      <Part title={t("editor.memes.words")}>
        <div className="grid gap-3 md:max-w-md">
          {tpl.fields.map((field) => {
            const inputId = `meme-${id}-${field.key}`;
            return (
              <div key={field.key} className="grid gap-1.5">
                <Label htmlFor={inputId} className="text-[13px] font-normal text-muted-foreground">
                  {t(field.label)}
                </Label>
                <Input id={inputId} value={fields[field.key] ?? ""} maxLength={FIELD_MAX_CHARS} placeholder={t(field.placeholder)} onFocus={() => show()} onChange={(e) => edit({ fields: { ...fields, [field.key]: e.target.value } })} />
              </div>
            );
          })}
        </div>
        {missing.length > 0 && (
          <p className="text-[13px] text-destructive" role="status">
            {t("editor.memes.typeWords")}
          </p>
        )}
      </Part>

      <Part title={t("editor.memes.look")}>
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2 sm:flex-wrap sm:overflow-visible" role="group" aria-label={t("editor.memes.look")}>
          {cards.map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === tpl.id} onClick={() => pickCard(c.id)} className="w-20 shrink-0 snap-start space-y-1 text-start focus-visible:outline-none">
              <span className={cn("block aspect-[4/5] overflow-hidden rounded-lg bg-muted ring-offset-2 ring-offset-background transition", c.id === tpl.id ? "ring-2 ring-primary" : "opacity-85 hover:opacity-100")}>
                {thumbs[c.id] && (
                  // eslint-disable-next-line @next/next/no-img-element -- a blob drawn by the server
                  <img src={thumbs[c.id]} alt="" className="size-full object-cover" />
                )}
              </span>
              <span className={cn("block text-[13px] leading-tight", c.id === tpl.id ? "font-medium text-primary" : "text-muted-foreground")}>{t(c.label)}</span>
            </button>
          ))}
        </div>
      </Part>

      <Part title={t("editor.memes.photo")} hint={t(tpl.images === 2 ? "editor.memes.photoHelp2" : "editor.memes.photoHelp1")}>
        <div className="flex max-h-40 flex-wrap items-center gap-2 overflow-y-auto p-0.5">
          <Chip active={images.length === 0} onClick={() => setPictures([])}>
            {t("editor.memes.noPhoto")}
          </Chip>
          {pictures.map((a) => (
            <button key={a.id} type="button" aria-pressed={images.includes(a.id)} aria-label={a.description || a.type} onClick={() => togglePicture(a.id)} className={cn("overflow-hidden rounded-lg ring-offset-2 ring-offset-background transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", images.includes(a.id) ? "ring-2 ring-primary" : "opacity-80 hover:opacity-100")}>
              <AssetThumb asset={a} className="size-12" />
            </button>
          ))}
          <input ref={inputRef} type="file" hidden accept={ACCEPTED_IMAGE_TYPES.join(",")} onChange={(e) => void upload(e.target.files?.[0])} />
          <Button type="button" size="sm" variant="ghost" disabled={locked || uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} {uploading ? t("editor.memes.uploading") : t("editor.memes.upload")}
          </Button>
        </div>
        <p className="text-[13px] text-muted-foreground">{t("editor.memes.rights")}</p>
      </Part>

      <Part title={t("editor.memes.placeTitle")}>
        <p className="text-sm">{t("editor.memes.placed", { n: meme.index + 1, total: plan.segments.length, sec: round1(length) })}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={play}>
            <Play className="size-4" /> {t("editor.memes.play")}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={shorter === plan || length <= MEME_PART_SEC.min} onClick={() => change(shorter)}>
            <Minus className="size-4" /> {t("editor.memes.shorter")}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={longer === plan} onClick={() => change(longer)}>
            <Plus className="size-4" /> {t("editor.memes.longer")}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={earlier === plan} onClick={() => change(earlier)}>
            <ArrowLeft className="size-4 rtl:rotate-180" /> {t("editor.edit.moveUp")}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={later === plan} onClick={() => change(later)}>
            <ArrowRight className="size-4 rtl:rotate-180" /> {t("editor.edit.moveDown")}
          </Button>
        </div>
        <p className="text-[13px] text-muted-foreground">{t("editor.memes.placeHint")}</p>
      </Part>

      <div className="border-t pt-3">
        <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => (onPlan(removeMemePart(plan, id)), onRemoved())}>
          <Trash2 className="size-4" /> {t("editor.memes.removeFromVideo")}
        </Button>
      </div>

      <details className="rounded-lg border px-3 py-2 text-sm" open={postOpen} onToggle={(e) => setPostOpen(e.currentTarget.open)}>
        <summary className="cursor-pointer select-none font-medium">{t("editor.memes.alsoPost")}</summary>
        {/* Drawn only when opened: the post preview is a drawing on the server. */}
        {postOpen && (
          <div className="mt-3">
            <MemePost meme={{ templateId: tpl.id, fields, images }} locked={locked} />
          </div>
        )}
      </details>
    </div>
  );
}

function Part({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2" aria-label={title}>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
