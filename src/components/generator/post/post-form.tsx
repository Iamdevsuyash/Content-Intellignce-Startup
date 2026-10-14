"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Check, ChevronDown, Clapperboard, ImageIcon, Loader2, Lock, Plus, Sparkles, Wand2 } from "lucide-react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n/client";
import { CONTENT_LANGUAGES, PLATFORM_META, TONES, type Asset, type ContentLanguage, type GenerationFormat, type Platform, type Tone } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { CreatePostBody } from "./api";

interface Props {
  photos: Pick<Asset, "id" | "type" | "description" | "mimeType" | "posterPath" | "durationSec">[];
  platforms: Platform[];
  defaultTopic: string;
  /** One-tap topics built from the business profile and past posts. */
  suggestions: string[];
  hasLogo: boolean;
  /** Whether this server can render videos, and why not. */
  video: { available: boolean; reason?: string; voiceover?: boolean };
  defaultFormat?: GenerationFormat;
  /** One-tap kinds of post for this business (already in the interface language). */
  postTypes?: { id: string; label: string; starter: string; hint: string }[];
  /** Topics in season right now, in the interface language. */
  seasonal?: string[];
  /** The business's usual content language; chips offer the other one for a single post. */
  contentLanguage?: ContentLanguage | null;
  /** The business is under advertising rules (clinics): no "offer or price" prompts. */
  regulated?: boolean;
  submitting: boolean;
  lockedReason?: string;
  onSubmit: (body: CreatePostBody) => void;
}

const MAX_PHOTOS = 11;

/**
 * Post or video, then one question ("what do you want to post about?"), an optional photo, and
 * everything else folded under "More options" with sensible defaults (brand tone, first platform).
 */
export function PostForm({ photos, platforms, defaultTopic, suggestions, hasLogo, video, defaultFormat = "image_post", postTypes = [], seasonal = [], contentLanguage = null, regulated = false, submitting, lockedReason, onSubmit }: Props) {
  const t = useT();
  const topicBox = useRef<HTMLTextAreaElement>(null);
  const choices = platforms.length ? platforms : (["instagram"] as Platform[]);
  const [format, setFormat] = useState<GenerationFormat>(video.available ? defaultFormat : "image_post");
  const isVideo = format === "video";
  // Video clips can only be scenes of a video.
  const shownPhotos = photos.filter((p) => isVideo || p.type !== "video");
  const [topic, setTopic] = useState(defaultTopic);
  const [platform, setPlatform] = useState<Platform>(choices[0]);
  const [tone, setTone] = useState<Tone | null>(null);
  const [language, setLanguage] = useState<ContentLanguage | null>(null);
  const [notes, setNotes] = useState("");
  const [photoId, setPhotoId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const valid = topic.trim().length >= 3;
  const disabled = !valid || submitting || Boolean(lockedReason);

  const submit = () => {
    if (disabled) return;
    onSubmit({
      format,
      topic: topic.trim(),
      platform,
      ...(tone ? { tone } : {}),
      ...(language && language !== contentLanguage ? { language } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(photoId ? { assetIds: [photoId] } : {}),
    });
  };

  return (
    <Card className="gap-0 p-0">
      <form
        className="space-y-5 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("generator.form.whatToMake")}>
          <FormatOption active={!isVideo} icon={ImageIcon} title={t("generator.form.imagePost")} hint={t("generator.form.imageHint")} onClick={() => setFormat("image_post")} />
          <FormatOption
            active={isVideo}
            icon={Clapperboard}
            title={t("generator.form.video")}
            hint={video.available ? (video.voiceover ? t("generator.form.videoHintVoice") : t("generator.form.videoHint")) : t("generator.form.videoOff")}
            disabled={!video.available}
            tooltip={video.available ? undefined : video.reason}
            onClick={() => setFormat("video")}
          />
        </div>

        {postTypes.length > 0 && (
          <div className="space-y-2">
            <Label className="text-sm font-semibold">{t("generator.typeTitle")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {postTypes.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  title={p.hint}
                  onClick={() => {
                    setTopic(p.starter);
                    topicBox.current?.focus();
                  }}
                  className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="post-topic" className="text-base font-semibold">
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
            className="min-h-20 text-base md:text-[15px]"
          />
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTopic(s)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs transition-colors",
                    topic === s ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          {seasonal.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-xs font-medium text-muted-foreground">{t("generator.seasonTitle")}</div>
              <div className="flex flex-wrap gap-1.5">
                {seasonal.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setTopic(s)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      topic === s ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label className="text-sm font-semibold">{isVideo ? t("generator.form.photosVideo") : t("generator.form.photos")}</Label>
            <span className="text-xs text-muted-foreground">
              {photoId ? (isVideo ? t("generator.form.photoChosenVideo") : t("generator.form.photoChosen")) : isVideo ? t("generator.form.photoAutoVideo") : t("generator.form.photoAuto")}
            </span>
          </div>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 scrollbar-thin">
            <PhotoTile selected={!photoId} onClick={() => setPhotoId(null)} label={t("generator.form.letSitare")}>
              <span className="flex size-full flex-col items-center justify-center gap-1 bg-primary/10 text-primary">
                <Wand2 className="size-5" />
                <span className="text-[10px] font-medium leading-none">{t("generator.form.auto")}</span>
              </span>
            </PhotoTile>
            {shownPhotos.slice(0, MAX_PHOTOS).map((p) => (
              <PhotoTile key={p.id} selected={photoId === p.id} onClick={() => setPhotoId((id) => (id === p.id ? null : p.id))} label={p.description || p.type}>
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
          {shownPhotos.length === 0 && <p className="text-xs text-muted-foreground">{t("generator.form.photoTip")}</p>}
        </div>

        <div className="rounded-lg border border-border">
          <button
            type="button"
            onClick={() => setMoreOpen((o) => !o)}
            aria-expanded={moreOpen}
            className="flex w-full items-center justify-between px-3 py-2.5 text-sm font-medium"
          >
            <span>
              {t("generator.form.moreOptions")} <span className="font-normal text-muted-foreground">— {t("generator.form.moreOptionsDetail")}{choices.length > 1 ? t("generator.form.moreOptionsPlatform") : ""}</span>
            </span>
            <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", moreOpen && "rotate-180")} />
          </button>
          {moreOpen && (
            <div className="space-y-4 border-t border-border px-3 pb-3 pt-3">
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
          <div className="space-y-2">
            <Button type="submit" className="h-11 w-full gap-2 text-[15px]" disabled={disabled}>
              {submitting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {submitting ? t("generator.starting") : isVideo ? t("generator.createVideo") : t("generator.createPost")}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              {isVideo ? `${t("generator.form.readyVideo")}${video.voiceover ? t("generator.form.readyVideoVoice") : ""}` : t("generator.form.readyPost")}
              {!hasLogo && (
                <>
                  {" · "}
                  <Link href="/settings" className="text-primary hover:underline">
                    {t("generator.form.addLogo")}
                  </Link>
                </>
              )}
            </p>
          </div>
        )}
      </form>
    </Card>
  );
}

function FormatOption({
  active,
  icon: Icon,
  title,
  hint,
  disabled,
  tooltip,
  onClick,
}: {
  active: boolean;
  icon: typeof ImageIcon;
  title: string;
  hint: string;
  disabled?: boolean;
  tooltip?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      title={tooltip}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-55",
        active ? "border-primary/60 bg-primary/10" : "border-border hover:border-foreground/20",
      )}
    >
      <Icon className={cn("size-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
      <span className="min-w-0 leading-tight">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block truncate text-[11px] text-muted-foreground">{hint}</span>
      </span>
    </button>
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
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        active ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
