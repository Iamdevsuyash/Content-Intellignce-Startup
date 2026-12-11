"use client";

import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ImageIcon,
  LayoutTemplate,
  Loader2,
  Pencil,
  PenLine,
  Plus,
  RefreshCw,
  Share2,
  ShieldCheck,
  Subtitles,
  Type,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n/client";
import type { MessageKey, TFunction } from "@/lib/i18n";
import { COPY_TARGETS, type PostScript, type VideoScript } from "@/lib/pipeline/schemas";
import { GENERATION_STAGES, type ContentGeneration, type GenerationStage, type Platform } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isActive, type RegenerateBody } from "./api";
import { compositionOf, isVideo, placeholderNote, postFileName, reportOf, scriptOf, selectionOf, stageLabels } from "./model";
import { FEATURES } from "@/lib/features";
import { GooglePostPanel, type GooglePostSettings } from "./google-post-panel";
import { PostPreview, type PreviewBusiness } from "./post-preview";
import { PostProgress } from "./post-progress";
import { PublishPanel } from "./publish-panel";
import { WaLinkPanel } from "./wa-link-panel";

interface Props {
  generation: ContentGeneration;
  /** All versions of this post, oldest first. */
  versions: ContentGeneration[];
  business: PreviewBusiness;
  readOnly: boolean;
  /** The business's platforms; publishing offers the ones it can post to. */
  platforms?: Platform[];
  onRegenerate: (source: ContentGeneration, body: RegenerateBody) => Promise<void>;
  onSelectVersion: (id: string) => void;
  /** Back to the empty form to make another post. */
  onNew: () => void;
  /** Offered on finished image posts: the post as a Google Business Profile update. */
  google?: GooglePostSettings;
}

/**
 * One post at a time: the post as it will look in the feed beside what to do with it. While it is
 * being made that is one progress bar; once ready it is Download/Share first, and everything else
 * (changes, details) one quiet tap away.
 */
export function PostResult({ generation: g, versions, business, readOnly, platforms = [], onRegenerate, onSelectVersion, onNew, google }: Props) {
  const t = useT();
  const script = scriptOf(g);
  const running = isActive(g);
  const failed = g.status === "failed";

  return (
    <div className={cn("mx-auto w-full space-y-6", failed ? "max-w-md" : "max-w-4xl")}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Button variant="ghost" size="sm" className="-ml-2 h-8 gap-1.5 px-2 text-sm text-muted-foreground" onClick={onNew}>
          <Plus className="size-4" /> {t("post.result.newPost")}
        </Button>
        {versions.length > 1 && <VersionPills versions={versions} activeId={g.id} onSelect={onSelectVersion} />}
      </div>

      {failed ? (
        <FailedPanel generation={g} readOnly={readOnly} onRegenerate={onRegenerate} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:gap-10">
          {/* On a phone the progress card is what matters while it is being made, so the empty frame steps aside. */}
          <PostPreview business={business} caption={script?.caption} hashtags={script?.hashtags} aspect={isVideo(g) ? "9/16" : "4/5"} className={cn(running && "hidden lg:block")}>
            <Media generation={g} />
          </PostPreview>

          <div className="space-y-4">
            {running ? (
              <Card className="p-5">
                <PostProgress generation={g} />
              </Card>
            ) : (
              <>
                <ReadyPanel
                  generation={g}
                  script={script}
                  readOnly={readOnly}
                  onRegenerate={onRegenerate}
                  publish={FEATURES.publishing && !readOnly ? <PublishPanel key={`publish-${g.id}`} generationId={g.id} platforms={platforms} /> : null}
                />
                {FEATURES.googlePost && google && script && g.outputAssetId && !isVideo(g) && <GooglePostPanel key={`google-${g.id}`} generation={g} script={script} settings={google} />}
                {FEATURES.waLinks && g.outputAssetId && <WaLinkPanel key={`walink-${g.id}`} generationId={g.id} readOnly={readOnly} />}
                {!readOnly && <ChangePanel key={`change-${g.id}`} generation={g} script={script} onRegenerate={onRegenerate} />}
                <DetailsPanel generation={g} />
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- preview media ---------------------------------- */

/** The finished picture or video, or a calm placeholder while it is being made (a failed post shows no preview at all). */
function Media({ generation: g }: { generation: ContentGeneration }) {
  const [loaded, setLoaded] = useState(false);
  if (g.status === "completed" && g.outputAssetId && isVideo(g)) {
    return (
      <video
        src={assetFileUrl(g.outputAssetId)}
        aria-label={scriptOf(g)?.altText ?? g.input.topic}
        autoPlay
        muted
        loop
        playsInline
        controls
        preload="metadata"
        className="size-full bg-black object-cover"
      />
    );
  }
  if (g.status === "completed" && g.outputAssetId) {
    return (
      <>
        {!loaded && <div className="absolute inset-0 animate-pulse bg-muted" />}
        {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated file route */}
        <img
          src={assetFileUrl(g.outputAssetId)}
          alt={scriptOf(g)?.altText ?? g.input.topic}
          onLoad={() => setLoaded(true)}
          className={cn("size-full object-cover text-transparent transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
        />
      </>
    );
  }
  return (
    <div className="flex size-full items-center justify-center bg-gradient-to-br from-primary/10 via-muted to-muted" aria-hidden>
      <div className="absolute inset-0 animate-pulse bg-gradient-to-t from-primary/5 to-transparent" />
      <Wand2 className="relative size-9 animate-pulse text-primary/70" />
    </div>
  );
}

/* ---------------------------------- versions ---------------------------------- */

function VersionPills({ versions, activeId, onSelect }: { versions: ContentGeneration[]; activeId: string; onSelect: (id: string) => void }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm text-muted-foreground">{t("post.result.versions")}</span>
      {versions.map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => onSelect(v.id)}
          aria-pressed={v.id === activeId}
          className={cn(
            "inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors",
            v.id === activeId ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          {isActive(v) && <Loader2 className="size-3 animate-spin" />}
          {v.status === "failed" && <AlertTriangle className="size-3" />}
          {v.version}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------- ready ---------------------------------- */

const captionText = (s: PostScript | null) => (s ? `${s.caption}\n\n${s.hashtags.map((h) => `#${h}`).join(" ")}` : "");

const noSubscribe = () => () => {};
const shareSupport = new Map<string, boolean>();
/** Phones can hand the file straight to WhatsApp/Instagram; desktop browsers mostly can't. */
function canShareFiles(name: string, type: string) {
  if (!shareSupport.has(type)) {
    try {
      const probe = new File([new Uint8Array(1)], name, { type });
      shareSupport.set(type, typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] }));
    } catch {
      shareSupport.set(type, false);
    }
  }
  return shareSupport.get(type)!;
}
const canShareImages = () => canShareFiles("x.jpg", "image/jpeg");
const canShareVideos = () => canShareFiles("x.mp4", "video/mp4");

/** The voiceover's WebVTT subtitles, from the composition output (no extra request). */
function downloadCaptions(g: ContentGeneration) {
  const vtt = compositionOf(g)?.video?.captions;
  if (!vtt) return;
  const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: postFileName(g).replace(/\.mp4$/, ".vtt") });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function fetchPost(g: ContentGeneration, t: TFunction): Promise<File> {
  const res = await fetch(assetFileUrl(g.outputAssetId!));
  if (!res.ok) throw new Error(t(isVideo(g) ? "post.result.couldNotLoadVideo" : "post.result.couldNotLoadPost"));
  const blob = await res.blob();
  return new File([blob], postFileName(g), { type: blob.type || (isVideo(g) ? "video/mp4" : "image/jpeg") });
}

function ReadyPanel({
  generation: g,
  script,
  readOnly,
  onRegenerate,
  publish,
}: {
  generation: ContentGeneration;
  script: Script | null;
  readOnly: boolean;
  onRegenerate: Props["onRegenerate"];
  /** The publish section when publishing is switched on; it sits under the main buttons. */
  publish: ReactNode;
}) {
  const t = useT();
  const report = reportOf(g);
  const issues = report?.checks.filter((c) => c.status === "fail") ?? [];
  const note = placeholderNote(g, t);
  const [busy, setBusy] = useState<"download" | "share" | "fix" | null>(null);
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(noSubscribe, isVideo(g) ? canShareVideos : canShareImages, () => false);

  const copyCaption = async (silent = false) => {
    try {
      await navigator.clipboard.writeText(captionText(script));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      if (!silent) toast.success(t("post.result.captionCopied"));
    } catch {
      if (!silent) toast.error(t("post.result.copyFailed"));
    }
  };

  const download = async () => {
    setBusy("download");
    try {
      const file = await fetchPost(g, t);
      const url = URL.createObjectURL(file);
      const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("post.result.downloadFailed"));
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    setBusy("share");
    try {
      // Instagram drops shared text, so the caption goes to the clipboard to paste.
      await copyCaption(true);
      const file = await fetchPost(g, t);
      await navigator.share({ files: [file], text: captionText(script) });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") toast.error(t("post.result.shareFailed"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="gap-5 p-5">
      {report?.passed ? (
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
          <div>
            <h3 className="text-lg font-semibold leading-tight">{t("post.result.readyTitle")}</h3>
            <p className="mt-0.5 text-sm text-muted-foreground">{t(isVideo(g) ? "post.result.readyBodyVideo" : "post.result.readyBodyPost")}</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 size-6 shrink-0 text-warning" aria-hidden />
            <div>
              <h3 className="text-lg font-semibold leading-tight">{t("post.result.lookTitle")}</h3>
              <p className="mt-0.5 text-sm text-muted-foreground">{t(issues.length === 1 ? "post.result.lookOne" : "post.result.lookMany")}</p>
            </div>
          </div>
          {issues.length > 0 && (
            <ul className="space-y-1.5 rounded-2xl bg-warning/10 px-3 py-2.5 text-sm">
              {issues.map((c) => (
                <li key={c.id} className="flex gap-2">
                  <span className="mt-2 size-1.5 shrink-0 rounded-full bg-warning" />
                  <span>{c.detail}</span>
                </li>
              ))}
            </ul>
          )}
          {!readOnly && report?.retryStage && (
            <Button
              variant="outline"
              className="h-10 gap-2"
              disabled={busy !== null}
              onClick={async () => {
                setBusy("fix");
                await onRegenerate(g, { fromStage: report.retryStage!, feedback: report.feedback.slice(0, 500) || undefined });
                setBusy(null);
              }}
            >
              {busy === "fix" ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} {t("post.result.tryFix")}
            </Button>
          )}
        </div>
      )}

      {note && (
        <p className="rounded-2xl bg-muted px-3 py-2.5 text-sm leading-relaxed text-muted-foreground">
          {note.text}{" "}
          {note.suggestPhotos && (
            <Link href="/assets" className="font-medium text-primary hover:underline">
              {t("generator.form.addPhotos")}
            </Link>
          )}
        </p>
      )}

      <div className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-2">
          {canShare && (
            <Button className="h-12 gap-2 text-base sm:col-span-2" onClick={share} disabled={busy !== null}>
              {busy === "share" ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />} {t("post.result.share")}
            </Button>
          )}
          <Button variant={canShare ? "outline" : "default"} className="h-12 gap-2 text-base" onClick={download} disabled={busy !== null}>
            {busy === "download" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} {t(isVideo(g) ? "post.result.downloadVideo" : "post.result.downloadImage")}
          </Button>
          <Button variant="outline" className="h-12 gap-2 text-base" onClick={() => copyCaption()} disabled={!script}>
            {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />} {copied ? t("post.result.captionCopied") : t("post.result.copyCaption")}
          </Button>
        </div>
        {canShare && <p className="text-[13px] text-muted-foreground">{t("post.result.shareHint")}</p>}
        {compositionOf(g)?.video?.captions && (
          <button type="button" onClick={() => downloadCaptions(g)} className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
            <Subtitles className="size-3.5" /> {t("post.result.subtitles")}
          </button>
        )}
      </div>

      {publish}
    </Card>
  );
}

/* ---------------------------------- changes ---------------------------------- */

type ChangeKind = "words" | "photo" | "design" | "rewrite";

type Change = { kind: ChangeKind; icon: typeof Type; title: string; hint: string; stage: GenerationStage; placeholder?: string };

/** The four ways to change a post or video, worded for what it is. */
function buildChanges(video: boolean, t: TFunction): Change[] {
  const v = video ? "Video" : "Post";
  const k = (key: string) => t(`post.change.${key}` as MessageKey);
  return [
    { kind: "words", icon: Type, title: k("wordsTitle"), hint: k(`wordsHint${v}`), stage: "composition" },
    { kind: "photo", icon: ImageIcon, title: k(`photoTitle${v}`), hint: k(`photoHint${v}`), stage: "asset_selection", placeholder: k("photoPlaceholder") },
    { kind: "design", icon: LayoutTemplate, title: k(`designTitle${v}`), hint: k(`designHint${v}`), stage: "storyboard", placeholder: k(`designPlaceholder${v}`) },
    { kind: "rewrite", icon: PenLine, title: k("rewriteTitle"), hint: k(`rewriteHint${v}`), stage: "script", placeholder: k("rewritePlaceholder") },
  ];
}

/**
 * "Want to change something?" is one button; the four ways to change a post appear only when it is
 * pressed, and each one's explanation only once it is chosen.
 */
function ChangePanel({ generation: g, script, onRegenerate }: { generation: ContentGeneration; script: Script | null; onRegenerate: Props["onRegenerate"] }) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const [open, setOpen] = useState<ChangeKind | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const changes = buildChanges(isVideo(g), t);
  const change = changes.find((c) => c.kind === open);

  const run = async (body: RegenerateBody) => {
    setBusy(true);
    await onRegenerate(g, body);
    setBusy(false);
  };

  return (
    <div>
      <Button variant="outline" className="h-11 w-full justify-between gap-2 text-[15px]" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} aria-controls="post-change-options">
        <span className="flex items-center gap-2">
          <Pencil className="size-4 text-muted-foreground" /> {t("post.change.title")}
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
      </Button>

      {expanded && (
        <Card id="post-change-options" className="mt-3 gap-4 p-4">
          <div className="grid grid-cols-2 gap-2">
            {changes.filter((c) => c.kind !== "words" || script).map((c) => (
              <button
                key={c.kind}
                type="button"
                onClick={() => {
                  setOpen((k) => (k === c.kind ? null : c.kind));
                  setFeedback("");
                }}
                aria-pressed={open === c.kind}
                className={cn(
                  "flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm font-medium transition-colors",
                  open === c.kind ? "border-primary/50 bg-primary/5 text-primary" : "border-border hover:border-foreground/20 hover:bg-muted/40",
                )}
              >
                <c.icon className={cn("size-4 shrink-0", open === c.kind ? "text-primary" : "text-muted-foreground")} />
                {c.title}
              </button>
            ))}
          </div>

          {open === "words" && script && <EditWords script={script} busy={busy} onSave={(edits) => run({ fromStage: "composition", edits })} />}

          {change && change.kind !== "words" && (
            <form
              className="space-y-2.5"
              onSubmit={(e) => {
                e.preventDefault();
                run({ fromStage: change.stage, ...(feedback.trim() ? { feedback: feedback.trim() } : {}), ...(change.kind === "photo" ? { differentPhoto: true } : {}) });
              }}
            >
              <p className="text-sm text-muted-foreground">{change.hint}</p>
              <Label htmlFor="change-feedback" className="text-xs font-normal text-muted-foreground">
                {t("post.change.specific")}
              </Label>
              <Input id="change-feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder={change.placeholder} maxLength={500} />
              <Button type="submit" className="h-11 w-full gap-2 text-[15px]" disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} {t("post.change.makeVersion", { n: g.version + 1 })}
              </Button>
              <p className="text-center text-xs text-muted-foreground">{t("post.change.staysSaved")}</p>
            </form>
          )}
        </Card>
      )}
    </div>
  );
}

type Script = PostScript & Partial<Pick<VideoScript, "beats">>;

/** Edit the copy. A video shows its opening line, one line per scene and the closing card's line. */
function EditWords({ script, busy, onSave }: { script: Script; busy: boolean; onSave: (edits: NonNullable<RegenerateBody["edits"]>) => void }) {
  const t = useT();
  const video = Boolean(script.beats);
  const [headline, setHeadline] = useState(script.headline);
  const [beats, setBeats] = useState(script.beats ?? []);
  const [supportingLine, setSupportingLine] = useState(script.supportingLine);
  const [cta, setCta] = useState(script.cta);
  const [caption, setCaption] = useState(script.caption);
  const [hashtags, setHashtags] = useState(script.hashtags.map((h) => `#${h}`).join(" "));

  const tags = hashtags.split(/[\s,]+/).map((t) => t.replace(/^#+/, "")).filter(Boolean);
  const cleanBeats = beats.map((b) => b.trim());
  const edits: NonNullable<RegenerateBody["edits"]> = {
    ...(headline.trim() !== script.headline ? { headline: headline.trim() } : {}),
    ...(video && cleanBeats.join("\n") !== (script.beats ?? []).join("\n") ? { beats: cleanBeats } : {}),
    ...(supportingLine.trim() !== script.supportingLine ? { supportingLine: supportingLine.trim() } : {}),
    ...(cta.trim() !== script.cta ? { cta: cta.trim() } : {}),
    ...(caption.trim() !== script.caption ? { caption: caption.trim() } : {}),
    ...(tags.join(" ") !== script.hashtags.join(" ") ? { hashtags: tags } : {}),
  };
  const changed = Object.keys(edits).length > 0;
  const valid = headline.trim().length >= 3 && cleanBeats.every((b) => b.length >= 3) && cta.trim().length >= 2 && caption.trim().length >= 20 && tags.length >= 3;

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed && valid) onSave(edits);
      }}
    >
      <Field id="edit-headline" label={t(video ? "post.edit.openingLine" : "post.edit.bigText")} value={headline} onChange={setHeadline} target={COPY_TARGETS.headline} max={80} />
      {beats.map((b, i) => (
        <Field
          key={i}
          id={`edit-beat-${i}`}
          label={t("post.edit.sceneLine", { n: i + 2 })}
          value={b}
          onChange={(v) => setBeats((list) => list.map((x, j) => (j === i ? v : x)))}
          target={COPY_TARGETS.beat}
          max={100}
        />
      ))}
      <Field id="edit-supporting" label={t(video ? "post.edit.closingLine" : "post.edit.smallText")} value={supportingLine} onChange={setSupportingLine} target={COPY_TARGETS.supportingLine} max={160} />
      <Field id="edit-cta" label={t("post.edit.buttonText")} value={cta} onChange={setCta} target={COPY_TARGETS.cta} max={40} />
      <div className="space-y-1.5">
        <Label htmlFor="edit-caption" className="text-xs">
          {t("post.edit.caption")}
        </Label>
        <Textarea id="edit-caption" value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} maxLength={2200} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="edit-tags" className="text-xs">
          {t("post.edit.hashtags")}
        </Label>
        <Input id="edit-tags" value={hashtags} onChange={(e) => setHashtags(e.target.value)} />
      </div>
      <Button type="submit" className="w-full gap-2" disabled={!changed || !valid || busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} {t(video ? "post.edit.updateVideo" : "post.edit.updatePost")}
      </Button>
      {!valid && (
        <p className="text-xs text-destructive">{t(video ? "post.edit.invalidVideo" : "post.edit.invalidPost")}</p>
      )}
    </form>
  );
}

function Field({ id, label, value, onChange, target, max }: { id: string; label: string; value: string; onChange: (v: string) => void; target: number; max: number }) {
  const t = useT();
  const n = [...value].length;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id} className="text-xs">
          {label}
        </Label>
        <span className={cn("tabular text-xs", n > target ? "text-warning" : "text-muted-foreground")}>{n > target ? t("post.edit.shorter", { n, target }) : `${n}/${target}`}</span>
      </div>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} />
    </div>
  );
}

/* ---------------------------------- failed ---------------------------------- */

function FailedPanel({ generation: g, readOnly, onRegenerate }: { generation: ContentGeneration; readOnly: boolean; onRegenerate: Props["onRegenerate"] }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const stage = g.currentStage ?? "script";
  return (
    <Card className="gap-4 p-5">
      <div className="flex items-start gap-3">
        <span className="rounded-full bg-destructive/15 p-2 text-destructive">
          <AlertTriangle className="size-5" />
        </span>
        <div>
          <h3 className="text-base font-semibold">{t(isVideo(g) ? "post.failed.titleVideo" : "post.failed.titlePost")}</h3>
          <p className="text-sm text-muted-foreground">{t("post.failed.body", { doing: stageLabels(g.format, t)[stage].doing.toLowerCase() })}</p>
        </div>
      </div>
      {!readOnly && (
        <Button
          className="h-11 w-full gap-2 text-[15px]"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onRegenerate(g, { fromStage: stage });
            setBusy(false);
          }}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} {t("post.failed.tryAgain")}
        </Button>
      )}
      {g.error && <p className="break-words text-xs text-muted-foreground">{t("post.failed.details", { error: g.error })}</p>}
    </Card>
  );
}

/* ---------------------------------- details ---------------------------------- */

function DetailsPanel({ generation: g }: { generation: ContentGeneration }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const report = reportOf(g);
  const choices = selectionOf(g)?.scenes ?? [];
  const labels = stageLabels(g.format, t);
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-1 rounded-xl text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
        {t(isVideo(g) ? "post.details.howVideo" : "post.details.howPost")}
      </button>
      {open && (
        <div className="mt-3 space-y-4 rounded-2xl border border-border px-4 py-4 text-sm">
          {choices.length > 0 && (
            <section className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t(choices.length > 1 ? "post.details.pictures" : "post.details.picture")}</h4>
              {choices.length === 1 ? (
                <p>{choices[0].reason}</p>
              ) : (
                <ol className="list-decimal space-y-0.5 pl-5">
                  {choices.map((c) => (
                    <li key={c.sceneId}>{c.reason}</li>
                  ))}
                </ol>
              )}
            </section>
          )}
          {report && (
            <section className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("post.details.checks")}</h4>
              <ul className="space-y-1">
                {report.checks.map((c) => (
                  <li key={c.id} className="flex gap-2">
                    {c.status === "pass" ? (
                      <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                    ) : (
                      <AlertTriangle className={cn("mt-0.5 size-3.5 shrink-0", c.status === "fail" ? "text-destructive" : "text-warning")} />
                    )}
                    <span>
                      {c.label} <span className="text-muted-foreground">— {c.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className="space-y-1.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t("post.details.steps")}</h4>
            <table className="w-full text-xs">
              <tbody>
                {GENERATION_STAGES.map((s) => {
                  const r = g.stages[s];
                  if (!r) return null;
                  return (
                    <tr key={s} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-2">{labels[s].done}</td>
                      <td className="py-1.5 pr-2 text-muted-foreground">{r.status === "skipped" ? t("post.details.skipped") : [r.provider, r.model].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="tabular py-1.5 pr-2 text-right text-muted-foreground">{r.attempts > 1 ? `${r.attempts}×` : ""}</td>
                      <td className="tabular py-1.5 text-right text-muted-foreground">{seconds(r.latencyMs)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {isVideo(g) && <VoiceoverNote generation={g} />}
            <p className="text-xs text-muted-foreground">
              {t("post.details.cost")} <span className="tabular">${g.costUsd.toFixed(4)}</span>
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

function VoiceoverNote({ generation: g }: { generation: ContentGeneration }) {
  const t = useT();
  const video = compositionOf(g)?.video;
  if (!video) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {video.voiceover
        ? t("post.details.voiceover", { voice: video.voiceover.voice, model: video.voiceover.model, sec: video.durationSec.toFixed(1), renderer: video.renderer })
        : video.voiceoverError
          ? t("post.details.voiceoverError", { error: video.voiceoverError })
          : t("post.details.silent", { sec: video.durationSec.toFixed(1), renderer: video.renderer })}
    </p>
  );
}
