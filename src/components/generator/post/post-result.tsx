"use client";

import { useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  ImageIcon,
  LayoutTemplate,
  Loader2,
  PenLine,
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
import { COPY_TARGETS, type PostScript, type VideoScript } from "@/lib/pipeline/schemas";
import { GENERATION_STAGES, type ContentGeneration, type GenerationStage, type Platform } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isActive, type RegenerateBody } from "./api";
import { compositionOf, isVideo, outputNoun, placeholderNote, postFileName, reportOf, scriptOf, selectionOf, stageLabels } from "./model";
import { FEATURES } from "@/lib/features";
import { PostPreview, type PreviewBusiness } from "./post-preview";
import { PostProgress } from "./post-progress";
import { PublishPanel } from "./publish-panel";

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
}

export function PostResult({ generation: g, versions, business, readOnly, platforms = [], onRegenerate, onSelectVersion }: Props) {
  const script = scriptOf(g);

  return (
    <div className="space-y-4">
      {versions.length > 1 && <VersionPills versions={versions} activeId={g.id} onSelect={onSelectVersion} />}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <PostPreview business={business} caption={script?.caption} hashtags={script?.hashtags} aspect={isVideo(g) ? "9/16" : "4/5"}>
          <Media generation={g} />
        </PostPreview>

        <div className="space-y-4">
          {isActive(g) ? (
            <Card className="p-5">
              <PostProgress generation={g} />
            </Card>
          ) : g.status === "failed" ? (
            <FailedPanel generation={g} readOnly={readOnly} onRegenerate={onRegenerate} />
          ) : (
            <>
              <ReadyPanel generation={g} script={script} readOnly={readOnly} onRegenerate={onRegenerate} />
              {FEATURES.publishing && !readOnly && <PublishPanel key={`publish-${g.id}`} generationId={g.id} platforms={platforms} />}
              {!readOnly && <ChangePanel key={`change-${g.id}`} generation={g} script={script} onRegenerate={onRegenerate} />}
              <DetailsPanel generation={g} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------- preview media ---------------------------------- */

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
  if (g.status === "failed") {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
        <ImageIcon className="size-8" />
        <span className="text-xs">No {isVideo(g) ? "video" : "image"} this time</span>
      </div>
    );
  }
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-primary/10 via-muted to-muted">
      <div className="absolute inset-0 animate-pulse bg-gradient-to-t from-primary/5 to-transparent" />
      <Wand2 className="relative size-8 animate-pulse text-primary/70" />
      <span className="relative text-xs font-medium text-muted-foreground">{g.currentStage ? stageLabels(g.format)[g.currentStage].doing : "Getting started"}…</span>
    </div>
  );
}

/* ---------------------------------- versions ---------------------------------- */

function VersionPills({ versions, activeId, onSelect }: { versions: ContentGeneration[]; activeId: string; onSelect: (id: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs text-muted-foreground">Versions</span>
      {versions.map((v) => (
        <button
          key={v.id}
          type="button"
          onClick={() => onSelect(v.id)}
          aria-pressed={v.id === activeId}
          className={cn(
            "inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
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

async function fetchPost(g: ContentGeneration): Promise<File> {
  const res = await fetch(assetFileUrl(g.outputAssetId!));
  if (!res.ok) throw new Error(`Could not load the ${outputNoun(g)}`);
  const blob = await res.blob();
  return new File([blob], postFileName(g), { type: blob.type || (isVideo(g) ? "video/mp4" : "image/jpeg") });
}

function ReadyPanel({
  generation: g,
  script,
  readOnly,
  onRegenerate,
}: {
  generation: ContentGeneration;
  script: Script | null;
  readOnly: boolean;
  onRegenerate: Props["onRegenerate"];
}) {
  const report = reportOf(g);
  const issues = report?.checks.filter((c) => c.status === "fail") ?? [];
  const [busy, setBusy] = useState<"download" | "share" | "fix" | null>(null);
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(noSubscribe, isVideo(g) ? canShareVideos : canShareImages, () => false);

  const copyCaption = async (silent = false) => {
    try {
      await navigator.clipboard.writeText(captionText(script));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      if (!silent) toast.success("Caption copied");
    } catch {
      if (!silent) toast.error("Could not copy — select the caption and copy it manually");
    }
  };

  const download = async () => {
    setBusy("download");
    try {
      const file = await fetchPost(g);
      const url = URL.createObjectURL(file);
      const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed");
    } finally {
      setBusy(null);
    }
  };

  const share = async () => {
    setBusy("share");
    try {
      // Instagram drops shared text, so the caption goes to the clipboard to paste.
      await copyCaption(true);
      const file = await fetchPost(g);
      await navigator.share({ files: [file], text: captionText(script) });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") toast.error("Sharing failed — try Download instead");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="gap-4 p-5">
      {report?.passed ? (
        <div className="flex items-start gap-3">
          <span className="rounded-full bg-success/15 p-2 text-success">
            <ShieldCheck className="size-5" />
          </span>
          <div>
            <h3 className="text-base font-semibold">Ready to post</h3>
            <p className="text-sm text-muted-foreground">Spelling, {isVideo(g) ? "timing, " : ""}text fit, colours and your branding were checked.</p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="rounded-full bg-warning/15 p-2 text-warning">
              <AlertTriangle className="size-5" />
            </span>
            <div>
              <h3 className="text-base font-semibold">Ready — please have a quick look</h3>
              <p className="text-sm text-muted-foreground">Our check spotted {issues.length === 1 ? "one thing" : "a few things"} we couldn&apos;t fix on our own.</p>
            </div>
          </div>
          {issues.length > 0 && (
            <ul className="space-y-1.5 rounded-lg bg-warning/10 px-3 py-2.5 text-sm">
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
              size="sm"
              className="gap-1.5"
              disabled={busy !== null}
              onClick={async () => {
                setBusy("fix");
                await onRegenerate(g, { fromStage: report.retryStage!, feedback: report.feedback.slice(0, 500) || undefined });
                setBusy(null);
              }}
            >
              {busy === "fix" ? <Loader2 className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />} Let Sitare try to fix it
            </Button>
          )}
        </div>
      )}

      {placeholderNote(g) && <p className="rounded-lg bg-muted px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">{placeholderNote(g)}</p>}

      <div className="grid gap-2 sm:grid-cols-2">
        {canShare && (
          <Button className="h-11 gap-2 text-[15px] sm:col-span-2" onClick={share} disabled={busy !== null}>
            {busy === "share" ? <Loader2 className="size-4 animate-spin" /> : <Share2 className="size-4" />} Share to WhatsApp / Instagram
          </Button>
        )}
        <Button variant={canShare ? "outline" : "default"} className="h-11 gap-2 text-[15px]" onClick={download} disabled={busy !== null}>
          {busy === "download" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Download {isVideo(g) ? "video" : "image"}
        </Button>
        <Button variant="outline" className="h-11 gap-2 text-[15px]" onClick={() => copyCaption()} disabled={!script}>
          {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />} {copied ? "Caption copied" : "Copy caption"}
        </Button>
      </div>
      {canShare && <p className="-mt-1 text-xs text-muted-foreground">When you share, the caption is copied too — just paste it.</p>}
      {compositionOf(g)?.video?.captions && (
        <button type="button" onClick={() => downloadCaptions(g)} className="-mt-1 inline-flex items-center gap-1.5 self-start text-xs font-medium text-primary hover:underline">
          <Subtitles className="size-3.5" /> Download subtitles (.vtt) for YouTube, Facebook or LinkedIn
        </button>
      )}
    </Card>
  );
}

/* ---------------------------------- changes ---------------------------------- */

type ChangeKind = "words" | "photo" | "design" | "rewrite";

type Change = { kind: ChangeKind; icon: typeof Type; title: string; hint: string; stage: GenerationStage; placeholder?: string };

const CHANGES: Change[] = [
  { kind: "words", icon: Type, title: "Change the words", hint: "Edit the text yourself — same picture", stage: "composition" },
  { kind: "photo", icon: ImageIcon, title: "Try a different picture", hint: "Keep the words, swap the photo", stage: "asset_selection", placeholder: "e.g. Show the clinic reception" },
  { kind: "design", icon: LayoutTemplate, title: "Try a new design", hint: "New layout and picture, same words", stage: "storyboard", placeholder: "e.g. Make the text bigger, use a plain background" },
  { kind: "rewrite", icon: PenLine, title: "Write it again", hint: "Fresh words and design", stage: "script", placeholder: "e.g. Mention the Sunday timings, sound warmer" },
];

const VIDEO_CHANGES: Change[] = [
  { kind: "words", icon: Type, title: "Change the words", hint: "Edit the lines yourself — same pictures", stage: "composition" },
  { kind: "photo", icon: ImageIcon, title: "Try different pictures", hint: "Keep the words, swap the photos", stage: "asset_selection", placeholder: "e.g. Show the clinic reception" },
  { kind: "design", icon: LayoutTemplate, title: "Plan new scenes", hint: "New pictures and motion, same words", stage: "storyboard", placeholder: "e.g. Show more of the team, slower moves" },
  { kind: "rewrite", icon: PenLine, title: "Write it again", hint: "Fresh lines and scenes", stage: "script", placeholder: "e.g. Mention the Sunday timings, sound warmer" },
];

function ChangePanel({ generation: g, script, onRegenerate }: { generation: ContentGeneration; script: Script | null; onRegenerate: Props["onRegenerate"] }) {
  const [open, setOpen] = useState<ChangeKind | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const changes = isVideo(g) ? VIDEO_CHANGES : CHANGES;
  const change = changes.find((c) => c.kind === open);

  const run = async (body: RegenerateBody) => {
    setBusy(true);
    await onRegenerate(g, body);
    setBusy(false);
  };

  return (
    <Card className="gap-3 p-5">
      <h3 className="text-sm font-semibold">Want to change something?</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {changes.filter((c) => c.kind !== "words" || script).map((c) => (
          <button
            key={c.kind}
            type="button"
            onClick={() => {
              setOpen((k) => (k === c.kind ? null : c.kind));
              setFeedback("");
            }}
            aria-expanded={open === c.kind}
            className={cn(
              "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors",
              open === c.kind ? "border-primary/50 bg-primary/5" : "border-border hover:border-foreground/20 hover:bg-muted/40",
            )}
          >
            <c.icon className={cn("mt-0.5 size-4 shrink-0", open === c.kind ? "text-primary" : "text-muted-foreground")} />
            <span>
              <span className="block text-sm font-medium">{c.title}</span>
              <span className="block text-xs text-muted-foreground">{c.hint}</span>
            </span>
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
          <Label htmlFor="change-feedback" className="text-xs font-normal text-muted-foreground">
            Anything specific? (optional)
          </Label>
          <Input id="change-feedback" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder={change.placeholder} maxLength={500} />
          <Button type="submit" className="w-full gap-2" disabled={busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Make version {g.version + 1}
          </Button>
          <p className="text-center text-xs text-muted-foreground">This version stays saved — you can switch back any time.</p>
        </form>
      )}
    </Card>
  );
}

type Script = PostScript & Partial<Pick<VideoScript, "beats">>;

/** Edit the copy. A video shows its opening line, one line per scene and the closing card's line. */
function EditWords({ script, busy, onSave }: { script: Script; busy: boolean; onSave: (edits: NonNullable<RegenerateBody["edits"]>) => void }) {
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
      <Field id="edit-headline" label={video ? "Opening line" : "Big text"} value={headline} onChange={setHeadline} target={COPY_TARGETS.headline} max={80} />
      {beats.map((b, i) => (
        <Field
          key={i}
          id={`edit-beat-${i}`}
          label={`Scene ${i + 2} line`}
          value={b}
          onChange={(v) => setBeats((list) => list.map((x, j) => (j === i ? v : x)))}
          target={COPY_TARGETS.beat}
          max={100}
        />
      ))}
      <Field id="edit-supporting" label={video ? "Closing line" : "Small text"} value={supportingLine} onChange={setSupportingLine} target={COPY_TARGETS.supportingLine} max={160} />
      <Field id="edit-cta" label="Button text" value={cta} onChange={setCta} target={COPY_TARGETS.cta} max={40} />
      <div className="space-y-1.5">
        <Label htmlFor="edit-caption" className="text-xs">
          Caption
        </Label>
        <Textarea id="edit-caption" value={caption} onChange={(e) => setCaption(e.target.value)} rows={4} maxLength={2200} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="edit-tags" className="text-xs">
          Hashtags
        </Label>
        <Input id="edit-tags" value={hashtags} onChange={(e) => setHashtags(e.target.value)} />
      </div>
      <Button type="submit" className="w-full gap-2" disabled={!changed || !valid || busy}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Update {video ? "video" : "post"}
      </Button>
      {!valid && (
        <p className="text-xs text-destructive">
          {video ? "Every line" : "Big text"}, button text, a caption of 20+ characters and 3+ hashtags are needed.
        </p>
      )}
    </form>
  );
}

function Field({ id, label, value, onChange, target, max }: { id: string; label: string; value: string; onChange: (v: string) => void; target: number; max: number }) {
  const n = [...value].length;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id} className="text-xs">
          {label}
        </Label>
        <span className={cn("tabular text-[11px]", n > target ? "text-warning" : "text-muted-foreground")}>{n > target ? `${n}/${target} — shorter reads better` : `${n}/${target}`}</span>
      </div>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} maxLength={max} />
    </div>
  );
}

/* ---------------------------------- failed ---------------------------------- */

function FailedPanel({ generation: g, readOnly, onRegenerate }: { generation: ContentGeneration; readOnly: boolean; onRegenerate: Props["onRegenerate"] }) {
  const [busy, setBusy] = useState(false);
  const stage = g.currentStage ?? "script";
  return (
    <Card className="gap-4 p-5">
      <div className="flex items-start gap-3">
        <span className="rounded-full bg-destructive/15 p-2 text-destructive">
          <AlertTriangle className="size-5" />
        </span>
        <div>
          <h3 className="text-base font-semibold">This {outputNoun(g)} didn&apos;t finish</h3>
          <p className="text-sm text-muted-foreground">
            Something went wrong while {stageLabels(g.format)[stage].doing.toLowerCase()}. Trying again usually works — finished steps are kept.
          </p>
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
          {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Try again
        </Button>
      )}
      {g.error && <p className="break-words text-xs text-muted-foreground">Details: {g.error}</p>}
    </Card>
  );
}

/* ---------------------------------- details ---------------------------------- */

function DetailsPanel({ generation: g }: { generation: ContentGeneration }) {
  const [open, setOpen] = useState(false);
  const report = reportOf(g);
  const choices = selectionOf(g)?.scenes ?? [];
  const labels = stageLabels(g.format);
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

  return (
    <div className="rounded-xl border border-border">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-3 text-sm font-medium">
        How this {outputNoun(g)} was made
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-4 border-t border-border px-4 py-4 text-sm">
          {choices.length > 0 && (
            <section className="space-y-1">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{choices.length > 1 ? "Pictures" : "Picture"}</h4>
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
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Quality checks</h4>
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
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Steps</h4>
            <table className="w-full text-xs">
              <tbody>
                {GENERATION_STAGES.map((s) => {
                  const r = g.stages[s];
                  if (!r) return null;
                  return (
                    <tr key={s} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-2">{labels[s].done}</td>
                      <td className="py-1.5 pr-2 text-muted-foreground">{r.status === "skipped" ? "skipped" : [r.provider, r.model].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="tabular py-1.5 pr-2 text-right text-muted-foreground">{r.attempts > 1 ? `${r.attempts}×` : ""}</td>
                      <td className="tabular py-1.5 text-right text-muted-foreground">{seconds(r.latencyMs)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {isVideo(g) && <VoiceoverNote generation={g} />}
            <p className="text-xs text-muted-foreground">
              AI cost for this version: <span className="tabular">${g.costUsd.toFixed(4)}</span>
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

function VoiceoverNote({ generation: g }: { generation: ContentGeneration }) {
  const video = compositionOf(g)?.video;
  if (!video) return null;
  return (
    <p className="text-xs text-muted-foreground">
      {video.voiceover
        ? `Voiceover: voice ${video.voiceover.voice} (${video.voiceover.model}), ${video.durationSec.toFixed(1)} s video, rendered with ${video.renderer}.`
        : video.voiceoverError
          ? `No voiceover this time: ${video.voiceoverError}`
          : `Silent video (no voice set up), ${video.durationSec.toFixed(1)} s, rendered with ${video.renderer}.`}
    </p>
  );
}
