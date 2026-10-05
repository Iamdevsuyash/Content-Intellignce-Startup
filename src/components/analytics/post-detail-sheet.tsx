"use client";

import { useState } from "react";
import Link from "next/link";
import { Bookmark, Eye, Heart, MessageCircle, Share2, Sparkles, Wand2 } from "lucide-react";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { CategoryBadge, FormatBadge, PlatformBadge } from "@/components/shared/badges";
import { PostThumb } from "@/components/shared/post-thumb";
import { ScoreRing, scoreLabel } from "@/components/shared/score-ring";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { PostAnalysis } from "@/lib/ai/schemas";
import { fmtNum, fmtShort } from "@/lib/analytics/aggregate";
import { FEATURES } from "@/lib/features";
import type { Post } from "@/lib/types";

interface Props {
  post: Post | null;
  onOpenChange: (open: boolean) => void;
}

export function PostDetailSheet({ post, onOpenChange }: Props) {
  return (
    <Sheet open={Boolean(post)} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg scrollbar-thin">
        {post && <PostDetailBody key={post.id} post={post} />}
      </SheetContent>
    </Sheet>
  );
}

/** Keyed by post id so AI state resets naturally when a different post is opened. */
function PostDetailBody({ post }: { post: Post }) {
  const [analysis, setAnalysis] = useState<PostAnalysis | null>(null);
  const [meta, setMeta] = useState<AIMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analyze = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await callAI<PostAnalysis>("/api/ai/analyze-post", { postId: post.id });
      setAnalysis(res.data);
      setMeta(res.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
            <SheetHeader className="pb-0">
              <div className="flex items-start gap-3">
                <PostThumb post={post} size="md" />
                <div className="min-w-0 flex-1">
                  <SheetTitle className="text-base leading-snug">{post.title}</SheetTitle>
                  <SheetDescription className="mt-1 text-xs">
                    Published {fmtShort(post.publishedAt.slice(0, 10))} at {String(post.hour).padStart(2, "0")}:00
                  </SheetDescription>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <PlatformBadge platform={post.platform} />
                <FormatBadge format={post.format} />
                <CategoryBadge category={post.category} />
              </div>
            </SheetHeader>

            <div className="space-y-5 px-4 pb-6">
              <div className="flex items-center gap-4 rounded-lg border border-border bg-surface p-4">
                <ScoreRing score={post.performanceScore} size={80} stroke={7} label={scoreLabel(post.performanceScore)} />
                <div className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <Metric icon={Eye} label="Reach" value={fmtNum(post.reach)} />
                  <Metric icon={Heart} label="Likes" value={fmtNum(post.likes)} />
                  <Metric icon={MessageCircle} label="Comments" value={fmtNum(post.comments)} />
                  <Metric icon={Share2} label="Shares" value={fmtNum(post.shares)} />
                  <Metric icon={Bookmark} label="Saves" value={fmtNum(post.saves)} />
                  <Metric label="Engagement" value={`${post.engagementRate}%`} />
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Caption</div>
                <p className="whitespace-pre-wrap rounded-md bg-surface p-3 text-xs leading-relaxed text-foreground/85">{post.caption}</p>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <Stat label="Hook strength" value={`${post.hookStrength}`} />
                <Stat label="Save rate" value={`${((post.saves / Math.max(post.reach, 1)) * 100).toFixed(1)}%`} />
                <Stat label="Impressions" value={fmtNum(post.impressions)} />
              </div>

              <div className="rounded-lg border border-primary/25 bg-primary/5 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Sparkles className="size-4 text-primary" /> AI analysis
                  </div>
                  <AIMetaBadge meta={meta} />
                </div>
                {!analysis && !loading && (
                  <div className="mt-3">
                    <p className="text-xs text-muted-foreground">Ask Sitare why this post performed the way it did, what to improve, and how to repurpose it.</p>
                    <Button size="sm" className="mt-3" onClick={analyze}>
                      <Wand2 className="size-3.5" /> Analyze with AI
                    </Button>
                    {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
                  </div>
                )}
                {loading && (
                  <div className="mt-3 space-y-2">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-5/6" />
                    <Skeleton className="h-3 w-2/3" />
                    <Skeleton className="mt-3 h-3 w-1/3" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                )}
                {analysis && (
                  <div className="mt-3 space-y-4 text-xs">
                    <p className="leading-relaxed text-foreground/90">{analysis.verdict}</p>
                    <List title="Why it worked" items={analysis.whyItWorked} tone="success" />
                    <List title="What to improve" items={analysis.whatToImprove} tone="warning" />
                    <List title="Repurpose ideas" items={analysis.repurposeIdeas} tone="primary" />
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/generator?topic=${encodeURIComponent(post.title)}`}>Script a follow-up</Link>
                      </Button>
                      {FEATURES.predict && (
                        <Button asChild size="sm" variant="ghost">
                          <Link href={`/predict?idea=${encodeURIComponent(post.title)}`}>Predict a remake</Link>
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
    </>
  );
}

function Metric({ icon: Icon, label, value }: { icon?: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        {Icon && <Icon className="size-3.5" />}
        {label}
      </span>
      <span className="font-semibold tabular">{value}</span>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-surface px-2 py-2">
      <div className="text-[10.5px] text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-semibold tabular">{value}</div>
    </div>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone: "success" | "warning" | "primary" }) {
  const dot = tone === "success" ? "bg-success" : tone === "warning" ? "bg-warning" : "bg-primary";
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <ul className="space-y-1">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2 leading-relaxed text-foreground/85">
            <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${dot}`} />
            <span>{s}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
