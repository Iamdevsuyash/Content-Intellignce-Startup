"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Copy, Download, ExternalLink, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { containRect, GOOGLE_POST_IMAGE, GOOGLE_POST_MAX_CHARS, googlePostText, type GoogleButton } from "@/lib/google-post";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import type { PostScript } from "@/lib/pipeline/schemas";
import type { ContentGeneration } from "@/lib/types";
import { cn } from "@/lib/utils";
import { postFileName } from "./model";

/** What the page knows about the business for its Google update. */
export interface GooglePostSettings {
  button: GoogleButton;
  /** Fills the sides of the landscape frame (the brand colour). */
  background: string;
  /** "Learn more" links to the website, so say so when there is none. */
  hasWebsite: boolean;
  /** Clinics: explain why the button is "Learn more". */
  regulated: boolean;
}

/** The finished post placed whole on Google's 1200×900 frame, drawn in the browser. */
async function googleImage(g: ContentGeneration, background: string): Promise<File> {
  const res = await fetch(assetFileUrl(g.outputAssetId!));
  if (!res.ok) throw new Error("load");
  const bitmap = await createImageBitmap(await res.blob());
  const canvas = Object.assign(document.createElement("canvas"), GOOGLE_POST_IMAGE);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const r = containRect(bitmap, GOOGLE_POST_IMAGE);
  ctx.drawImage(bitmap, r.x, r.y, r.width, r.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("encode");
  return new File([blob], postFileName(g).replace(/\.jpg$/, "-google.jpg"), { type: "image/jpeg" });
}

/**
 * The same post for the business's Google Business Profile, posted by hand: a landscape picture,
 * text Google accepts, and which button to pick. Image posts only (see `@/lib/google-post`).
 */
export function GooglePostPanel({ generation: g, script, settings }: { generation: ContentGeneration; script: PostScript; settings: GooglePostSettings }) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const { text, removed } = useMemo(() => googlePostText({ caption: script.caption, headline: script.headline }), [script.caption, script.headline]);

  const download = async () => {
    setBusy(true);
    try {
      const file = await googleImage(g, settings.background);
      const url = URL.createObjectURL(file);
      Object.assign(document.createElement("a"), { href: url, download: file.name }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      toast.error(t("post.google.imageFailed"));
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success(t("post.google.textCopied"));
    } catch {
      toast.error(t("post.result.copyFailed"));
    }
  };

  const notes: MessageKey[] = [
    ...(removed.hashtags ? (["post.google.removedHashtags"] as const) : []),
    ...(removed.phones ? (["post.google.removedPhones"] as const) : []),
    ...(removed.trimmed ? (["post.google.trimmed"] as const) : []),
  ];

  return (
    <div>
      <Button variant="outline" className="h-11 w-full justify-between gap-2 text-[15px]" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} aria-controls="post-google">
        <span className="flex items-center gap-2">
          <MapPin className="size-4 text-muted-foreground" /> {t("post.google.title")}
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
      </Button>

      {expanded && (
        <Card id="post-google" className="mt-3 gap-4 p-4">
          <p className="text-sm text-muted-foreground">{t("post.google.subtitle")}</p>

          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" className="h-11 gap-2" onClick={download} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} {t("post.google.downloadImage")}
            </Button>
            <Button variant="outline" className="h-11 gap-2" onClick={copy}>
              {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />} {copied ? t("post.google.textCopied") : t("post.google.copyText")}
            </Button>
          </div>

          <div className="space-y-1.5">
            <p className="max-h-40 overflow-y-auto whitespace-pre-line rounded-2xl bg-muted px-3 py-2.5 text-sm leading-relaxed">{text}</p>
            <p className="text-xs text-muted-foreground">{t("post.google.chars", { n: [...text].length, max: GOOGLE_POST_MAX_CHARS })}</p>
            {notes.map((key) => (
              <p key={key} className="text-xs text-muted-foreground">
                {t(key)}
              </p>
            ))}
          </div>

          <div className="space-y-1 text-sm">
            <p>
              <span className="font-medium">{t("post.google.buttonLabel")}</span> {t(`post.google.button_${settings.button}` as MessageKey)}
            </p>
            {settings.regulated && <p className="text-xs text-muted-foreground">{t("post.google.buttonClinic")}</p>}
            {settings.button === "learn_more" && !settings.hasWebsite && <p className="text-xs text-muted-foreground">{t("post.google.needsWebsite")}</p>}
          </div>

          <div className="space-y-1.5 text-sm">
            <p className="font-medium">{t("post.google.steps")}</p>
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>{t("post.google.step1")}</li>
              <li>{t("post.google.step2")}</li>
              <li>{t("post.google.step3")}</li>
            </ol>
            <a href="https://business.google.com/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
              <ExternalLink className="size-3.5" /> {t("post.google.open")}
            </a>
          </div>
        </Card>
      )}
    </div>
  );
}
