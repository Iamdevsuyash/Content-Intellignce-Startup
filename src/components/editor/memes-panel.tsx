"use client";

import { useRef, useState } from "react";
import { Download, ImagePlus, Loader2, RotateCcw, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { AssetThumb, assetFileUrl } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/assets/upload";
import { requestMemePost, type MemeInput } from "@/lib/editor/meme-client";
import { DEFAULT_MEME_SIZE, MEME_SIZES, matchMemes, memeById, missingMemeFields, type MemeSize, type SavedMemePost } from "@/lib/editor/meme-templates";
import { FIELD_MAX_CHARS, type EditPlan } from "@/lib/editor/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useMemePreview } from "./use-meme-preview";

interface MemesPanelProps {
  plan: EditPlan;
  /** The workspace's pictures and videos; only pictures are offered. */
  library: Asset[];
  /** Demo mode or a viewer: the preview works, uploading and saving do not. */
  locked: boolean;
}

const SIZE_LABEL: Record<MemeSize, MessageKey> = { portrait: "editor.memes.sizePortrait", square: "editor.memes.sizeSquare", story: "editor.memes.sizeStory" };
const BACKGROUND_LABEL = { gradient: "editor.memes.bgGradient", solid: "editor.memes.bgSolid" } as const;

/** Meme cards as image posts: pick a card, type the blanks, optionally add a picture, see it, make the post. */
export function MemesPanel({ plan, library, locked }: MemesPanelProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const cards = matchMemes(plan.context);
  const [templateId, setTemplateId] = useState(cards[0].id);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [images, setImages] = useState<string[]>([]);
  const [uploaded, setUploaded] = useState<Asset[]>([]);
  const [size, setSize] = useState<MemeSize>(DEFAULT_MEME_SIZE);
  const [background, setBackground] = useState<"gradient" | "solid">("gradient");
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SavedMemePost | null>(null);

  const tpl = memeById(templateId)!;
  const room = Math.max(1, tpl.images);
  const pictures = [...uploaded, ...library.filter((a) => a.mimeType.startsWith("image/") && !uploaded.some((u) => u.id === a.id))];
  const input: MemeInput = { templateId, fields, images: images.slice(0, room), size, background };
  const preview = useMemePreview(input);
  const missing = missingMemeFields(templateId, fields);

  const toggle = (id: string) => setImages((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-room)));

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
      toggle(json.data.id);
    } catch (err) {
      toast.error(`${file.name}: ${err instanceof Error ? err.message : t("editor.memes.uploadFailed")}`);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const make = async () => {
    setBusy(true);
    try {
      setResult(await requestMemePost(input));
    } catch (err) {
      toast.error(`${t("editor.memes.failed")}: ${err instanceof Error ? err.message : ""}`);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="flex flex-col items-center gap-4" role="status" aria-label={t("editor.memes.done")}>
        <p className="text-sm font-medium">{t("editor.memes.done")}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated file route */}
        <img src={assetFileUrl(result.asset.id)} alt={t("editor.memes.done")} className="max-h-[60vh] rounded-xl border" />
        <div className="flex flex-wrap justify-center gap-2">
          <Button asChild>
            <a href={assetFileUrl(result.asset.id)} download>
              <Download className="size-4" /> {t("editor.memes.download")}
            </a>
          </Button>
          <Button type="button" variant="outline" onClick={() => setResult(null)}>
            <RotateCcw className="size-4" /> {t("editor.memes.another")}
          </Button>
        </div>
      </div>
    );
  }

  const { width, height } = MEME_SIZES[size];
  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold">{t("editor.memes.title")}</h3>
        <p className="text-sm text-muted-foreground">{t("editor.memes.help")}</p>
      </div>

      <div className="grid gap-6 md:grid-cols-[minmax(0,240px)_1fr]">
        <div className="mx-auto w-48 md:w-full">
          <div className="relative w-full overflow-hidden rounded-xl bg-muted" style={{ aspectRatio: `${width} / ${height}` }}>
            {preview.url && (
              // eslint-disable-next-line @next/next/no-img-element -- a blob made in the browser
              <img src={preview.url} alt={t("editor.memes.preview")} className="size-full object-cover" />
            )}
          </div>
          <p className="mt-1.5 text-center text-xs text-muted-foreground" role="status">
            {preview.state === "loading" ? t("editor.memes.previewLoading") : preview.state === "error" ? t("editor.memes.previewFailed") : missing.length ? t("editor.memes.fillIn") : ""}
          </p>
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <div className="text-sm font-medium">{t("editor.memes.suggested")}</div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t("editor.memes.suggested")}>
              {cards.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={c.id === templateId}
                  onClick={() => c.id !== templateId && (setTemplateId(c.id), setFields({}), setImages((list) => list.slice(0, Math.max(1, c.images))))}
                  className={cn(
                    "inline-flex items-center rounded-full border px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    c.id === templateId ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:border-primary/50",
                  )}
                >
                  {t(c.label)}
                </button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{t(tpl.hint)}</p>
          </div>

          <div className="grid gap-3 md:max-w-md">
            {tpl.fields.map((field) => {
              const id = `meme-${field.key}`;
              return (
                <div key={field.key} className="grid gap-1.5">
                  <Label htmlFor={id}>
                    {t(field.label)}
                    {field.required && <span className="ms-1 text-xs text-muted-foreground">({t("editor.memes.required")})</span>}
                  </Label>
                  <Input id={id} value={fields[field.key] ?? ""} maxLength={FIELD_MAX_CHARS} placeholder={t(field.placeholder)} onChange={(e) => setFields({ ...fields, [field.key]: e.target.value })} />
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            <div className="text-sm font-medium">{t("editor.memes.pictures")}</div>
            <p className="text-sm text-muted-foreground">{t("editor.memes.picturesHelp", { n: room })}</p>
            {pictures.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("editor.memes.noPictures")}</p>
            ) : (
              <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto p-0.5">
                {pictures.map((a) => (
                  <button key={a.id} type="button" aria-pressed={images.includes(a.id)} aria-label={a.description || a.type} onClick={() => toggle(a.id)} className={cn("overflow-hidden rounded-lg ring-offset-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", images.includes(a.id) ? "ring-2 ring-primary" : "opacity-80 hover:opacity-100")}>
                    <AssetThumb asset={a} className="size-16" />
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <input ref={inputRef} type="file" hidden accept={ACCEPTED_IMAGE_TYPES.join(",")} onChange={(e) => void upload(e.target.files?.[0])} />
              <Button type="button" size="sm" variant="outline" disabled={locked || uploading} onClick={() => inputRef.current?.click()}>
                {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} {uploading ? t("editor.memes.uploading") : t("editor.memes.upload")}
              </Button>
              <span className="text-xs text-muted-foreground">{t("editor.memes.rights")}</span>
            </div>
          </div>

          <details className="group rounded-lg border px-3 py-2 text-sm">
            <summary className="cursor-pointer select-none font-medium">{t("editor.memes.more")}</summary>
            <div className="mt-3 space-y-3">
              <fieldset className="space-y-1.5">
                <legend className="text-sm">{t("editor.memes.size")}</legend>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(MEME_SIZES) as MemeSize[]).map((s) => (
                    <Chip key={s} active={size === s} onClick={() => setSize(s)}>
                      {t(SIZE_LABEL[s])}
                    </Chip>
                  ))}
                </div>
              </fieldset>
              <fieldset className="space-y-1.5">
                <legend className="text-sm">{t("editor.memes.background")}</legend>
                <div className="flex flex-wrap gap-2">
                  {(["gradient", "solid"] as const).map((b) => (
                    <Chip key={b} active={background === b} onClick={() => setBackground(b)}>
                      {t(BACKGROUND_LABEL[b])}
                    </Chip>
                  ))}
                </div>
              </fieldset>
            </div>
          </details>

          <div className="space-y-2">
            <Button type="button" disabled={locked || busy || missing.length > 0} onClick={() => void make()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} {t("editor.memes.make")}
            </Button>
            {busy && <p className="text-sm text-muted-foreground" role="status">{t("editor.memes.making")}</p>}
            <p className="text-xs text-muted-foreground">{t("editor.memes.note")}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={cn("inline-flex items-center rounded-full border px-3 py-1 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:border-primary/50")}>
      {children}
    </button>
  );
}
