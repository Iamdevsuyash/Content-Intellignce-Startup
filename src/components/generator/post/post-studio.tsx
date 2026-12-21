"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/client";
import type { ProfileGap } from "@/lib/theme/identity";
import type { Asset, ContentGeneration, ContentLanguage, GenerationFormat, Platform } from "@/lib/types";
import { createPost, getGeneration, isActive, regeneratePost, type CreatePostBody, type RegenerateBody } from "./api";
import { groupVersions, isVideo } from "./model";
import { PostForm } from "./post-form";
import { PostHistory } from "./post-history";
import type { PreviewBusiness } from "./post-preview";
import type { GooglePostSettings } from "./google-post-panel";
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
  /** The post to open straight away (the page's `?post=`), when it is one of `initialGenerations`. */
  initialPostId?: string;
  /** A line above the form that greets the owner. */
  greeting?: string;
  /** The one thing most worth adding to the business profile next, if anything. */
  profileGap?: ProfileGap | null;
  /** Whether this server can render short videos; when it can't, only image posts are offered. */
  video: { available: boolean };
  defaultFormat?: GenerationFormat;
  /** One-tap kinds of post, topics in season, the usual content language, and whether advertising rules apply. */
  postTypes?: { id: string; label: string; starter: string; hint: string }[];
  seasonal?: string[];
  contentLanguage?: ContentLanguage | null;
  regulated?: boolean;
  /** The Content Ideas trend the topic came from, shown as a chip the owner can remove. */
  trend?: { id: string; name: string } | null;
  /** When set, generating is disabled and this explains why (demo, viewer). */
  lockedReason?: string;
  /** What a finished image post needs to become a Google Business Profile update. */
  google?: GooglePostSettings;
}

/**
 * Branded post and short-video generator, one screen at a time: the form (a topic and one button),
 * then that post — a progress bar while it is made, Download/Share when it is ready. "New post" goes
 * back to the form, "Your posts" opens an earlier one. Every change is a new version; nothing is lost.
 * Each screen change is a browser history entry (`?post=<id>`), so Back and a phone's back gesture
 * return to the form instead of leaving the page, and a refresh stays on the same post.
 */
export function PostStudio({ initialGenerations, business, photos, platforms, defaultTopic, suggestions, initialPostId, greeting, profileGap, video, defaultFormat, postTypes, seasonal, contentLanguage, regulated, trend, lockedReason, google }: PostStudioProps) {
  const t = useT();
  const [generations, setGenerations] = useState(initialGenerations);
  // The post asked for in the link; else a job still running (what the owner came back for); else the form.
  const [activeId, setActiveId] = useState<string | null>(() => (initialPostId && initialGenerations.some((g) => g.id === initialPostId) ? initialPostId : initialGenerations.find(isActive)?.id) ?? null);
  const [submitting, setSubmitting] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);

  const posts = useMemo(() => groupVersions(generations), [generations]);
  const versions = posts.find((chain) => chain.some((g) => g.id === activeId)) ?? [];
  const active = versions.find((g) => g.id === activeId) ?? null;

  const upsert = useCallback((g: ContentGeneration) => {
    setGenerations((list) => (list.some((x) => x.id === g.id) ? list.map((x) => (x.id === g.id ? g : x)) : [g, ...list]));
  }, []);

  /**
   * Show a post (or the form, for null). Opening another screen is a history entry, so Back returns;
   * switching versions of the same post only replaces the entry, so Back doesn't step through them.
   */
  const open = useCallback((id: string | null, how: "push" | "replace" = "push") => {
    setActiveId(id);
    const { pathname } = window.location;
    window.history[how === "push" ? "pushState" : "replaceState"](null, "", id ? `${pathname}?post=${encodeURIComponent(id)}` : pathname);
    if (how === "push") top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // Back and Forward: follow the address. A post that isn't in the list simply shows the form.
  useEffect(() => {
    const follow = () => setActiveId(new URLSearchParams(window.location.search).get("post"));
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);

  // The button that was pressed leaves the page when the screen changes; keep keyboard and screen-reader users in the new one.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (activeId) view.current?.focus({ preventScroll: true });
  }, [activeId]);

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
      open(g.id);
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
      open(g.id, "replace");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("post.toast.couldNotVersion"));
    }
  };

  return (
    <div ref={top} className="mx-auto w-full max-w-5xl scroll-mt-6 space-y-12">
      <div ref={view} tabIndex={-1} className="outline-none">
        {active ? (
          <PostResult
            key={active.id}
            platforms={platforms}
            google={google}
            generation={active}
            versions={versions}
            business={business}
            readOnly={Boolean(lockedReason)}
            onRegenerate={onRegenerate}
            onSelectVersion={(id) => open(id, "replace")}
            onNew={() => open(null)}
          />
        ) : (
          <div className="mx-auto w-full max-w-xl space-y-3">
            {greeting && <p className="px-1 text-sm text-muted-foreground">{greeting}</p>}
            <PostForm
              photos={photos}
              platforms={platforms}
              defaultTopic={defaultTopic}
              suggestions={suggestions}
              profileGap={profileGap}
              video={video}
              defaultFormat={defaultFormat}
              postTypes={postTypes}
              seasonal={seasonal}
              contentLanguage={contentLanguage}
              regulated={regulated}
              trend={trend}
              submitting={submitting}
              lockedReason={lockedReason}
              onSubmit={onCreate}
            />
          </div>
        )}
      </div>
      <PostHistory posts={posts} activeId={activeId} onSelect={(id) => open(id)} />
    </div>
  );
}
