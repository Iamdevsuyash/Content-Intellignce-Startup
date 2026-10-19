"use client";

import { useState } from "react";
import { Copy, Download, Loader2, PenLine, RotateCcw, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requestMemeCaption, requestMemePost, type MemeInput } from "@/lib/editor/meme-client";
import { DEFAULT_MEME_SIZE, MEME_CAPTION_MAX, MEME_SIZES, missingMemeFields, type MemeSize, type SavedMemePost } from "@/lib/editor/meme-templates";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { useMemePreview } from "./use-meme-preview";

interface MemePostProps {
  /** The meme being edited: its card, words and pictures. */
  meme: Pick<MemeInput, "templateId" | "fields" | "images">;
  /** Demo mode or a viewer: the preview works, captions and saving do not. */
  locked: boolean;
}

const SIZE_LABEL: Record<MemeSize, MessageKey> = { portrait: "editor.memes.sizePortrait", square: "editor.memes.sizeSquare", story: "editor.memes.sizeStory" };
const BACKGROUND_LABEL = { gradient: "editor.memes.bgGradient", solid: "editor.memes.bgSolid" } as const;

/** The same meme as an image post for Instagram or Facebook: its size, a caption (written for the owner if they want) and the saved picture. */
export function MemePost({ meme, locked }: MemePostProps) {
  const t = useT();
  const [size, setSize] = useState<MemeSize>(DEFAULT_MEME_SIZE);
  const [background, setBackground] = useState<"gradient" | "solid">("gradient");
  const [caption, setCaption] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SavedMemePost | null>(null);
  const input: MemeInput = { ...meme, size, background };
  const preview = useMemePreview(input);
  const missing = missingMemeFields(meme.templateId, meme.fields);
  const { width, height } = MEME_SIZES[size];

  const write = async () => {
    setWriting(true);
    try {
      const written = await requestMemeCaption(input);
      setCaption(written.caption);
      setWarnings(written.warnings);
    } catch (err) {
      toast.error(`${t("editor.memes.captionFailed")}: ${err instanceof Error ? err.message : ""}`);
    } finally {
      setWriting(false);
    }
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("editor.memes.copied"));
    } catch {
      toast.error(t("editor.memes.copyFailed"));
    }
  };

  const make = async () => {
    setBusy(true);
    try {
      setResult(await requestMemePost(input, caption));
    } catch (err) {
      toast.error(`${t("editor.memes.failed")}: ${err instanceof Error ? err.message : ""}`);
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="flex flex-col items-center gap-3" role="status" aria-label={t("editor.memes.done")}>
        <p className="text-sm font-medium">{t("editor.memes.done")}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated file route */}
        <img src={assetFileUrl(result.asset.id)} alt={t("editor.memes.done")} className="max-h-[50vh] rounded-xl border" />
        {result.caption && (
          <div className="w-full max-w-md space-y-2">
            <p className="whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm">{result.caption}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => void copy(result.caption!)}>
              <Copy className="size-4" /> {t("editor.memes.copyCaption")}
            </Button>
          </div>
        )}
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

  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,160px)_1fr]">
      <div className="mx-auto w-36 sm:w-full">
        <div className="relative w-full overflow-hidden rounded-xl bg-muted" style={{ aspectRatio: `${width} / ${height}` }}>
          {preview.url && (
            // eslint-disable-next-line @next/next/no-img-element -- a blob made in the browser
            <img src={preview.url} alt={t("editor.memes.preview")} className="size-full object-cover" />
          )}
        </div>
        {preview.state === "loading" && <p className="mt-1 text-center text-[13px] text-muted-foreground">{t("editor.memes.previewLoading")}</p>}
      </div>
      <div className="space-y-3">
        <Row label={t("editor.memes.size")}>
          {(Object.keys(MEME_SIZES) as MemeSize[]).map((s) => (
            <Chip key={s} active={size === s} onClick={() => setSize(s)}>
              {t(SIZE_LABEL[s])}
            </Chip>
          ))}
        </Row>
        {(meme.images ?? []).length === 0 && (
          <Row label={t("editor.memes.background")}>
            {(["gradient", "solid"] as const).map((b) => (
              <Chip key={b} active={background === b} onClick={() => setBackground(b)}>
                {t(BACKGROUND_LABEL[b])}
              </Chip>
            ))}
          </Row>
        )}
        <div className="space-y-2">
          <Label htmlFor="meme-caption">{t("editor.memes.caption")}</Label>
          <Textarea id="meme-caption" value={caption} rows={4} maxLength={MEME_CAPTION_MAX} placeholder={t("editor.memes.captionPlaceholder")} onChange={(e) => setCaption(e.target.value)} />
          <Button type="button" size="sm" variant="outline" disabled={locked || writing || missing.length > 0} onClick={() => void write()}>
            {writing ? <Loader2 className="size-4 animate-spin" /> : <PenLine className="size-4" />} {writing ? t("editor.memes.writing") : t("editor.memes.writeCaption")}
          </Button>
          {warnings.length > 0 && (
            <div className="rounded-lg bg-muted px-3 py-2 text-sm" role="status">
              <p className="font-medium">{t("editor.memes.captionWarnings")}</p>
              <ul className="mt-1 list-disc ps-5 text-muted-foreground">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <Button type="button" disabled={locked || busy || missing.length > 0} onClick={() => void make()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} {busy ? t("editor.memes.making") : t("editor.memes.make")}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

export function Chip({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", active ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:border-primary/50", className)}
    >
      {children}
    </button>
  );
}
