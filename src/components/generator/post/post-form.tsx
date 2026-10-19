"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, Clapperboard, ImageIcon, ImagePlus, Loader2, Lock, Plus, Sparkles, TrendingUp, X } from "lucide-react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";
import type { ProfileGap } from "@/lib/theme/identity";
import { CONTENT_LANGUAGES, PLATFORM_META, TONES, type Asset, type ContentLanguage, type GenerationFormat, type Platform, type Tone } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { CreatePostBody } from "./api";
import { ideaChips, type IdeaChip } from "./model";

interface Props {
  photos: Pick<Asset, "id" | "type" | "description" | "mimeType" | "posterPath" | "durationSec">[];
  platforms: Platform[];
  defaultTopic: string;
  /** One-tap topics built from the business profile and past posts. */
  suggestions: string[];
  /** The one thing most worth adding to the business profile next, shown as a single quiet line. */
  profileGap?: ProfileGap | null;
  /** Whether this server can render videos; when it can't, the choice isn't offered at all. */
  video: { available: boolean };
  defaultFormat?: GenerationFormat;
  /** One-tap kinds of post for this business (already in the interface language). */
  postTypes?: { id: string; label: string; starter: string; hint: string }[];
  /** Topics in season right now, in the interface language. */
  seasonal?: string[];
  /** The business's usual content language; chips offer the other one for a single post. */
  contentLanguage?: ContentLanguage | null;
  /** The business is under advertising rules (clinics): no "offer or price" prompts. */
  regulated?: boolean;
  /** The Content Ideas trend the topic came from; sent with the post unless the owner removes it. */
  trend?: { id: string; name: string } | null;
  submitting: boolean;
  lockedReason?: string;
  onSubmit: (body: CreatePostBody) => void;
}

const MAX_PHOTOS = 11;

const GAP_MESSAGE: Record<ProfileGap, MessageKey> = {
  logo: "workspace.gapLogo",
  colors: "workspace.gapColors",
  contact: "workspace.gapContact",
  hours: "workspace.gapHours",
  doctors: "workspace.gapDoctors",
};

/**
 * One question ("what do you want to post about?"), a box and one button. What an owner might want
 * to change but rarely does (language, tone, an offer to mention, the platform) is folded under
 * "More options" with sensible defaults (brand tone, usual language, first platform).
 */
export function PostForm({ photos, platforms, defaultTopic, suggestions, profileGap = null, video, defaultFormat = "image_post", postTypes = [], seasonal = [], contentLanguage = null, regulated = false, trend = null, submitting, lockedReason, onSubmit }: Props) {
  const t = useT();
  const topicBox = useRef<HTMLTextAreaElement>(null);
  const choices = platforms.length ? platforms : (["instagram"] as Platform[]);
  const [format, setFormat] = useState<GenerationFormat>(video.available ? defaultFormat : "image_post");
  const isVideo = format === "video";
  // Video clips can only be scenes of a video.
  const shownPhotos = photos.filter((p) => isVideo || p.type !== "video").slice(0, MAX_PHOTOS);
  const [topic, setTopic] = useState(defaultTopic);
  const [platform, setPlatform] = useState<Platform>(choices[0]);
  const [tone, setTone] = useState<Tone | null>(null);
  const [language, setLanguage] = useState<ContentLanguage | null>(null);
  const [notes, setNotes] = useState("");
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [triedEmpty, setTriedEmpty] = useState(false);
  const [useTrend, setUseTrend] = useState(Boolean(trend));

  const chips = ideaChips({ seasonal, suggestions, postTypes });
  const text = topic.trim();
  // A bare "Offer:" from a starter chip is not yet a topic.
  const valid = text.length >= 3 && !postTypes.some((p) => p.starter.trim() === text);
  const showHint = triedEmpty && !valid;
  // A clip chosen for a video is dropped if the owner switches to an image post.
  const chosenPhoto = shownPhotos.some((p) => p.id === photoId) ? photoId : null;

  useEffect(() => {
    // A cursor in the box says "type here" on a computer; on a phone it would only throw the keyboard up.
    if (!defaultTopic && window.matchMedia("(hover: hover) and (pointer: fine)").matches) topicBox.current?.focus({ preventScroll: true });
  }, [defaultTopic]);

  const submit = () => {
    if (submitting || lockedReason) return;
    if (!valid) {
      setTriedEmpty(true);
      topicBox.current?.focus();
      return;
    }
    onSubmit({
      format,
      topic: text,
      platform,
      ...(tone ? { tone } : {}),
      ...(language && language !== contentLanguage ? { language } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(chosenPhoto ? { assetIds: [chosenPhoto] } : {}),
      ...(trend && useTrend ? { trendId: trend.id } : {}),
    });
  };

  const pick = (chip: IdeaChip) => {
    setTopic(chip.fill);
    // A different idea is a different post; the trend belonged to the one the owner came with.
    setUseTrend(false);
    if (chip.kind !== "starter") return;
    // Leave the cursor after the starter so the owner just keeps typing.
    const box = topicBox.current;
    box?.focus();
    requestAnimationFrame(() => box?.setSelectionRange(chip.fill.length, chip.fill.length));
  };

  return (
    <Card className="gap-0 p-0">
      <form
        className="space-y-6 p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {video.available && (
          <div role="radiogroup" aria-label={t("generator.form.whatToMake")} className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            <FormatOption checked={!isVideo} icon={ImageIcon} label={t("generator.form.imagePost")} onSelect={() => setFormat("image_post")} />
            <FormatOption checked={isVideo} icon={Clapperboard} label={t("generator.form.video")} onSelect={() => setFormat("video")} />
          </div>
        )}

        <div className="space-y-3">
          <Label htmlFor="post-topic" className="text-lg font-semibold leading-snug">
            {t("generator.topicLabel")}
          </Label>
          <Textarea
            ref={topicBox}
            id="post-topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
            }}
            placeholder={regulated ? t("generator.form.topicPlaceholderClinic") : t("generator.form.topicPlaceholder")}
            rows={3}
            maxLength={300}
            aria-invalid={showHint}
            aria-describedby={showHint ? "post-topic-hint" : undefined}
            className="min-h-24 text-base md:text-base"
          />
          {showHint && (
            <p id="post-topic-hint" role="alert" className="text-sm text-destructive">
              {t("generator.form.needTopic")}
            </p>
          )}
          {trend && useTrend && (
            <div className="flex w-fit max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 py-1 pl-3 pr-1 text-[13px] text-primary">
              <TrendingUp className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{t("generator.form.basedOn", { name: trend.name })}</span>
              <button type="button" onClick={() => setUseTrend(false)} aria-label={t("generator.form.removeTrend")} title={t("generator.form.removeTrend")} className="rounded-full p-1 hover:bg-primary/10">
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {chips.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[13px] font-medium text-muted-foreground">{t("generator.form.ideas")}</p>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.hint ?? c.label}
                    aria-pressed={topic === c.fill}
                    onClick={() => pick(c)}
                    className={cn(
                      "max-w-full truncate rounded-full border px-3 py-1.5 text-[13px] transition-colors",
                      topic === c.fill ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-foreground/25 hover:text-foreground",
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {shownPhotos.length > 0 ? (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label className="text-sm font-medium">{isVideo ? t("generator.form.photosVideo") : t("generator.form.photos")}</Label>
              <span className="text-[13px] text-muted-foreground">{t("common.optional")}</span>
            </div>
            <div className="-mx-1.5 flex gap-2 overflow-x-auto px-1.5 py-1.5 scrollbar-thin">
              {shownPhotos.map((p) => (
                <PhotoTile key={p.id} selected={chosenPhoto === p.id} onClick={() => setPhotoId((id) => (id === p.id ? null : p.id))} label={p.description || p.type}>
                  <AssetThumb asset={p} className="size-full" />
                </PhotoTile>
              ))}
              <Link
                href="/assets"
                className="flex size-16 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                <Plus className="size-4" />
                <span className="text-[10px] font-medium leading-none">{t("generator.form.addPhotos")}</span>
              </Link>
            </div>
          </div>
        ) : (
          <Link
            href="/assets"
            className="flex w-fit items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ImagePlus className="size-4" />
            <span>
              {t("generator.form.addPhotos")} <span className="font-normal opacity-75">· {t("common.optional")}</span>
            </span>
          </Link>
        )}

        <div>
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            aria-controls="post-more-options"
            className="flex items-center gap-1.5 rounded-md text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <ChevronDown className={cn("size-4 transition-transform", moreOpen && "rotate-180")} />
            <span>
              {t("generator.form.moreOptions")} <span className="font-normal opacity-75">· {t("generator.form.moreOptionsDetail")}</span>
            </span>
          </button>
          {moreOpen && (
            <div id="post-more-options" className="mt-3 space-y-4 rounded-xl bg-muted/50 p-4">
              <div className="space-y-1.5">
                <Label htmlFor="post-notes">{regulated ? t("generator.notesLabel") : t("generator.notesLabelOffer")}</Label>
                <Input id="post-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={regulated ? t("generator.form.notesPlaceholderClinic") : t("generator.form.notesPlaceholder")} maxLength={500} />
              </div>

              <div className="space-y-1.5">
                <Label>{t("generator.languageLabel")}</Label>
                <div className="flex flex-wrap gap-1.5">
                  <Chip active={language === null} onClick={() => setLanguage(null)}>
                    {t("generator.form.usualLanguage")}
                  </Chip>
                  {CONTENT_LANGUAGES.map((l) => (
                    <Chip key={l.code} active={language === l.code} onClick={() => setLanguage(l.code)}>
                      {l.nativeLabel}
                    </Chip>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>{t("tones.title")}</Label>
                <div className="flex flex-wrap gap-1.5">
                  {[null, ...TONES].map((tn) => (
                    <Chip key={tn ?? "brand"} active={tone === tn} onClick={() => setTone(tn)}>
                      {tn ? t(`tones.${tn}`) : t("generator.form.usualTone")}
                    </Chip>
                  ))}
                </div>
              </div>

              {choices.length > 1 && (
                <div className="space-y-1.5">
                  <Label>{t("generator.form.postFor")}</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {choices.map((p) => (
                      <Chip key={p} active={platform === p} onClick={() => setPlatform(p)}>
                        {PLATFORM_META[p].label}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {lockedReason ? (
          <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-3 text-sm text-muted-foreground">
            <Lock className="size-4 shrink-0" /> {lockedReason}
          </div>
        ) : (
          <Button type="submit" className="h-12 w-full gap-2 text-base" disabled={submitting}>
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {submitting ? t("generator.starting") : isVideo ? t("generator.createVideo") : t("generator.createPost")}
          </Button>
        )}

        {profileGap && !lockedReason && (
          <Link
            href="/settings"
            className="flex items-center justify-between gap-3 rounded-lg bg-primary/5 px-3 py-2.5 text-sm transition-colors hover:bg-primary/10"
          >
            <span className="min-w-0 text-muted-foreground">{t(GAP_MESSAGE[profileGap])}</span>
            <span className="flex shrink-0 items-center gap-1 font-medium text-primary">
              {t("workspace.gapAction")} <ArrowRight className="size-4" />
            </span>
          </Link>
        )}
      </form>
    </Card>
  );
}

/** One half of the post/video switch. A real radio under the label, so arrow keys and screen readers work. */
function FormatOption({ checked, icon: Icon, label, onSelect }: { checked: boolean; icon: typeof ImageIcon; label: string; onSelect: () => void }) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
        checked ? "bg-card text-foreground shadow-sm ring-1 ring-foreground/10" : "text-muted-foreground hover:text-foreground",
      )}
    >
      <input type="radio" name="post-format" checked={checked} onChange={onSelect} className="sr-only" />
      <Icon className={cn("size-4 shrink-0", checked && "text-primary")} />
      {label}
    </label>
  );
}

function PhotoTile({ selected, onClick, label, children }: { selected: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "relative size-16 shrink-0 overflow-hidden rounded-lg ring-2 ring-offset-2 ring-offset-card transition-shadow",
        selected ? "ring-primary" : "ring-transparent hover:ring-border",
      )}
    >
      {children}
      {selected && (
        <span className="absolute right-1 top-1 rounded-full bg-primary p-0.5 text-primary-foreground">
          <Check className="size-2.5" />
        </span>
      )}
    </button>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        active ? "border-primary/50 bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
