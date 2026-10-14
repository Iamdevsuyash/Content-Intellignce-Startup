"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, ImagePlus, PenLine, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";
import type { Asset, ContentGeneration, ContentLanguage, GenerationFormat, Platform } from "@/lib/types";
import { createPost, getGeneration, isActive, regeneratePost, type CreatePostBody, type RegenerateBody } from "./api";
import { groupVersions, isVideo } from "./model";
import { PostForm } from "./post-form";
import { PostHistory } from "./post-history";
import { PostPreview, type PreviewBusiness } from "./post-preview";
import { PostResult } from "./post-result";

const POLL_MS = 1500;

export interface PostStudioProps {
  initialGenerations: ContentGeneration[];
  business: PreviewBusiness;
  /** Uploaded photos the business can pick for the post. */
  photos: Pick<Asset, "id" | "type" | "description" | "mimeType" | "posterPath" | "durationSec">[];
  platforms: Platform[];
  defaultTopic: string;
  suggestions: string[];
  /** Whether this server can render short videos (and why not). */
  video: { available: boolean; reason?: string; voiceover?: boolean };
  defaultFormat?: GenerationFormat;
  /** One-tap kinds of post, topics in season, the usual content language, and whether advertising rules apply. */
  postTypes?: { id: string; label: string; starter: string; hint: string }[];
  seasonal?: string[];
  contentLanguage?: ContentLanguage | null;
  regulated?: boolean;
  /** When set, generating is disabled and this explains why (demo, viewer). */
  lockedReason?: string;
}

/**
 * Branded post and short-video generator: topic in → staged progress (polling the job) → feed
 * preview, quality verdict, download/share → change words, picture or design. Every change is a
 * new version; "Your posts" keeps them all.
 */
export function PostStudio({ initialGenerations, business, photos, platforms, defaultTopic, suggestions, video, defaultFormat, postTypes, seasonal, contentLanguage, regulated, lockedReason }: PostStudioProps) {
  const t = useT();
  const [generations, setGenerations] = useState(initialGenerations);
  const [activeId, setActiveId] = useState<string | null>(initialGenerations[0]?.id ?? null);
  const [submitting, setSubmitting] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);

  const posts = useMemo(() => groupVersions(generations), [generations]);
  const versions = posts.find((chain) => chain.some((g) => g.id === activeId)) ?? [];
  const active = versions.find((g) => g.id === activeId) ?? null;

  const upsert = useCallback((g: ContentGeneration) => {
    setGenerations((list) => (list.some((x) => x.id === g.id) ? list.map((x) => (x.id === g.id ? g : x)) : [g, ...list]));
  }, []);

  const show = useCallback((id: string) => {
    setActiveId(id);
    // On phones the preview sits below the form; bring it into view.
    if (window.matchMedia("(max-width: 1023px)").matches) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // Poll every job that is still running (usually just the newest one).
  const activeIds = generations.filter(isActive).map((g) => g.id).join(",");
  const failures = useRef(0);
  useEffect(() => {
    if (!activeIds) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      for (const id of activeIds.split(",")) {
        try {
          const g = await getGeneration(id);
          failures.current = 0;
          if (cancelled) return;
          upsert(g);
          if (g.status === "completed") toast.success(g.version > 1 ? t("post.toast.versionReady", { n: g.version }) : t(isVideo(g) ? "post.toast.videoReady" : "post.toast.postReady"));
          if (g.status === "failed") toast.error(t(isVideo(g) ? "post.toast.videoFailed" : "post.toast.postFailed"));
        } catch {
          if (++failures.current === 6) toast.error(t("post.toast.lostContact"));
        }
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeIds, upsert, t]);

  const onCreate = async (body: CreatePostBody) => {
    setSubmitting(true);
    try {
      const g = await createPost(body);
      upsert(g);
      show(g.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("post.toast.couldNotStart"));
    } finally {
      setSubmitting(false);
    }
  };

  const onRegenerate = async (source: ContentGeneration, body: RegenerateBody) => {
    try {
      const g = await regeneratePost(source.id, body);
      upsert(g);
      setActiveId(g.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("post.toast.couldNotVersion"));
    }
  };

  return (
    <div className="space-y-10">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-20">
          <PostForm
            photos={photos}
            platforms={platforms}
            defaultTopic={defaultTopic}
            suggestions={suggestions}
            hasLogo={Boolean(business.logoAssetId)}
            video={video}
            defaultFormat={defaultFormat}
            postTypes={postTypes}
            seasonal={seasonal}
            contentLanguage={contentLanguage}
            regulated={regulated}
            submitting={submitting}
            lockedReason={lockedReason}
            onSubmit={onCreate}
          />
        </div>
        <div ref={resultRef} className="scroll-mt-20">
          {active ? (
            <PostResult
              platforms={platforms}
              key={active.id}
              generation={active}
              versions={versions}
              business={business}
              readOnly={Boolean(lockedReason)}
              onRegenerate={onRegenerate}
              onSelectVersion={setActiveId}
            />
          ) : (
            <Welcome business={business} />
          )}
        </div>
      </div>
      <PostHistory posts={posts} activeId={activeId} onSelect={show} />
    </div>
  );
}

const STEPS: { icon: typeof PenLine; title: MessageKey; body: MessageKey }[] = [
  { icon: PenLine, title: "post.welcome.step1Title", body: "post.welcome.step1Body" },
  { icon: Sparkles, title: "post.welcome.step2Title", body: "post.welcome.step2Body" },
  { icon: Download, title: "post.welcome.step3Title", body: "post.welcome.step3Body" },
];

function Welcome({ business }: { business: PreviewBusiness }) {
  const t = useT();
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <PostPreview business={business} className="hidden sm:block">
        <div className="flex size-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary/10 via-muted to-muted text-muted-foreground">
          <ImagePlus className="size-8" />
          <span className="text-sm">{t("post.welcome.placeholder")}</span>
        </div>
      </PostPreview>
      <Card className="gap-4 p-5">
        <h3 className="text-base font-semibold">{t("post.welcome.howTitle")}</h3>
        <ol className="space-y-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <s.icon className="size-4" />
              </span>
              <div>
                <div className="text-sm font-medium">
                  {i + 1}. {t(s.title)}
                </div>
                <p className="text-sm text-muted-foreground">{t(s.body)}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
