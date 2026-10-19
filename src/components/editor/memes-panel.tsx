"use client";

import { useRef, useState } from "react";
import { ImagePlus, Laugh, Loader2, Minus, Plus, Timer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/assets/upload";
import { formatTime } from "@/lib/editor/cut";
import { matchMemes, memeById, missingMemeFields, starterFields, type MemeTemplate } from "@/lib/editor/meme-templates";
import { MIN_OVERLAY_SEC, addMeme, memesOf, moveMeme, removeMeme, resizeMeme, updateMeme, type MemeEdit } from "@/lib/editor/overlays";
import { showTimeOf } from "@/lib/editor/preview";
import { FIELD_MAX_CHARS, MAX_MEMES, type EditPlan, type Overlay } from "@/lib/editor/types";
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
  /** The meme being edited (picked here or on the timeline). */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onPlan: (plan: EditPlan) => void;
  /** Shows this moment in the player. */
  onShow: (sec: number) => void;
}

const ADD_ERROR = { unknown: "editor.memes.noRoom", blanks: "editor.memes.noRoom", full: "editor.memes.videoFull", "no-room": "editor.memes.noRoom" } as const;
/** How much Shorter and Longer change a meme. */
const STEP_SEC = 0.5;
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Memes in the video, made for owners who do not edit video: one tap puts a ready meme (a suggested card with
 * ready-made words) where the player is, and from then on every change (words, card, photo, time) shows in the
 * player at once. The same meme can also be saved as an image post.
 */
export function MemesPanel({ plan, library, locked, clock, selectedId, onSelect, onPlan, onShow }: MemesPanelProps) {
  const t = useT();
  const memes = memesOf(plan);
  const meme = memes.find((m) => m.id === selectedId) ?? memes.at(-1) ?? null;
  const cards = matchMemes(plan.context);
  const words = (key: MessageKey) => t(key);

  const add = () => {
    // The best-matching card not used yet, with its ready words, where the owner is in the video.
    const used = new Set(memes.map((m) => m.templateId));
    const tpl = cards.find((c) => !used.has(c.id)) ?? cards[0];
    const added = addMeme(plan, { templateId: tpl.id, fields: starterFields(tpl.id, words), startSec: clock.getState().time });
    if (!added.ok) return void toast.error(t(ADD_ERROR[added.reason], { max: MAX_MEMES }));
    onPlan(added.plan);
    onSelect(added.overlay.id);
    onShow(showTimeOf(added.overlay));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {memes.map((m, i) => (
          <Chip key={m.id} active={m.id === meme?.id} onClick={() => (onSelect(m.id), onShow(showTimeOf(m)))}>
            <Laugh className="size-3.5" /> {t("editor.memes.chip", { n: i + 1, from: formatTime(m.startSec) })}
          </Chip>
        ))}
        {memes.length < MAX_MEMES && (
          <Button type="button" size="sm" variant={memes.length ? "outline" : "default"} onClick={add}>
            <Plus className="size-4" /> <AtNow clock={clock} message={memes.length ? "editor.memes.addAnother" : "editor.memes.addHere"} />
          </Button>
        )}
      </div>
      {!meme && <p className="text-sm text-muted-foreground">{t("editor.memes.addHelp")}</p>}
      <TrendingMemes plan={plan} clock={clock} onPlan={onPlan} onSelect={onSelect} onShow={onShow} />
      {meme && (
        <MemeEditor
          key={meme.id}
          plan={plan}
          meme={meme}
          cards={cards}
          library={library}
          locked={locked}
          clock={clock}
          words={words}
          onPlan={onPlan}
          onShow={onShow}
          onRemoved={() => onSelect(null)}
        />
      )}
    </div>
  );
}

/** A label with the player's current time in it ("Add a meme at 0:04.5"); only this redraws while the video plays. */
function AtNow({ clock, message }: { clock: PlaybackClock; message: MessageKey }) {
  const t = useT();
  const { time } = usePlayback(clock);
  return <>{t(message, { time: formatTime(time) })}</>;
}

interface MemeEditorProps {
  plan: EditPlan;
  meme: Overlay;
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
  const tpl = memeById(meme.templateId) ?? cards[0];
  const fields = meme.fields ?? {};
  const images = meme.images ?? [];
  const room = Math.max(1, tpl.images);
  const missing = missingMemeFields(tpl.id, fields);
  const thumbs = useMemeThumbs(cards.map((c) => ({ templateId: c.id, fields: starterFields(c.id, words) })));
  const pictures = [...uploaded, ...library.filter((a) => a.mimeType.startsWith("image/") && !uploaded.some((u) => u.id === a.id))];
  const end = meme.startSec + meme.durationSec;

  const edit = (change: MemeEdit) => onPlan(updateMeme(plan, meme.id, change));
  // Keep the player on this meme while its look changes, so every change is seen at once. (Not on focus of the
  // time buttons: "Start at" reads where the player is.)
  const show = (m: Pick<Overlay, "startSec" | "durationSec"> = meme) => onShow(showTimeOf(m));
  const retime = (next: EditPlan) => {
    if (next === plan) return;
    onPlan(next);
    const moved = next.overlays.find((o) => o.id === meme.id);
    if (moved) show(moved);
  };

  const pickCard = (id: string) => {
    if (id === tpl.id) return;
    const next = memeById(id)!;
    // The owner's own first line comes along to the new card; the rest starts with ready-made words.
    const first = fields[tpl.fields[0].key];
    const typed = first && first !== words(tpl.fields[0].starter) ? { [next.fields[0].key]: first } : {};
    edit({ templateId: id, fields: starterFields(id, words, typed) });
    show();
  };

  const setPictures = (next: string[]) => {
    edit({ images: next });
    show();
  };
  const togglePicture = (id: string) => setPictures(images.includes(id) ? images.filter((x) => x !== id) : [...images, id].slice(-room));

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

  const shorter = resizeMeme(plan, meme.id, "end", end - STEP_SEC);
  const longer = resizeMeme(plan, meme.id, "end", end + STEP_SEC);

  return (
    <div className="space-y-5 rounded-xl border p-3 sm:p-4">
      <Part title={t("editor.memes.words")}>
        <div className="grid gap-3 md:max-w-md">
          {tpl.fields.map((field) => {
            const id = `meme-${meme.id}-${field.key}`;
            return (
              <div key={field.key} className="grid gap-1.5">
                <Label htmlFor={id} className="text-[13px] font-normal text-muted-foreground">
                  {t(field.label)}
                </Label>
                <Input id={id} value={fields[field.key] ?? ""} maxLength={FIELD_MAX_CHARS} placeholder={t(field.placeholder)} onFocus={() => show()} onChange={(e) => edit({ fields: { ...fields, [field.key]: e.target.value } })} />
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

      <Part title={t("editor.memes.when")}>
        <p className="text-sm">{t("editor.memes.shows", { from: formatTime(meme.startSec), to: formatTime(end), sec: round1(meme.durationSec) })}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => retime(moveMeme(plan, meme.id, clock.getState().time))}>
            <Timer className="size-4" /> <AtNow clock={clock} message="editor.memes.moveHere" />
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={shorter === plan || meme.durationSec <= MIN_OVERLAY_SEC} onClick={() => retime(shorter)}>
            <Minus className="size-4" /> {t("editor.memes.shorter")}
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={longer === plan} onClick={() => retime(longer)}>
            <Plus className="size-4" /> {t("editor.memes.longer")}
          </Button>
        </div>
        <p className="text-[13px] text-muted-foreground">{t("editor.memes.dragHint")}</p>
      </Part>

      <div className="border-t pt-3">
        <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => (onPlan(removeMeme(plan, meme.id)), onRemoved())}>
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
