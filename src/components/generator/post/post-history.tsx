"use client";

import { formatDistanceToNowStrict } from "date-fns";
import { enUS, hi } from "date-fns/locale";
import { AlertTriangle, Loader2, Play } from "lucide-react";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { useLocale, useT } from "@/lib/i18n/client";
import type { ContentGeneration } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isActive } from "./api";
import { isVideo } from "./model";

/** "Your posts" gallery: one tile per post (its newest version), like a recent-designs grid. */
export function PostHistory({ posts, activeId, onSelect }: { posts: ContentGeneration[][]; activeId: string | null; onSelect: (id: string) => void }) {
  const t = useT();
  const locale = useLocale();
  if (!posts.length) return null;
  return (
    <section className="space-y-4">
      <h3 className="text-xl font-semibold tracking-tight">{t("post.history.title")}</h3>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
        {posts.map((versions) => {
          const latest = versions.at(-1)!;
          const shown = isActive(latest) || latest.status === "failed" ? (versions.findLast((v) => v.status === "completed") ?? latest) : latest;
          const selected = versions.some((v) => v.id === activeId);
          return (
            <button
              key={versions[0].id}
              type="button"
              onClick={() => onSelect(latest.id)}
              className={cn(
                "group overflow-hidden rounded-3xl border bg-card text-left shadow-sm transition-all",
                selected ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-foreground/20 hover:shadow-sm",
              )}
            >
              <div className="relative aspect-[4/5] bg-muted">
                {shown.status === "completed" && shown.outputAssetId ? (
                  isVideo(shown) ? (
                    // A frame a second in, where the opening line and picture have settled.
                    <video src={`${assetFileUrl(shown.outputAssetId)}#t=1`} muted playsInline preload="metadata" aria-label={shown.input.topic} className="size-full object-cover" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- auth-gated file route
                    <img src={assetFileUrl(shown.outputAssetId)} alt={shown.input.topic} loading="lazy" className="size-full object-cover text-transparent" />
                  )
                ) : null}
                {isVideo(latest) && (
                  <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded-full bg-background/90 px-1.5 py-0.5 text-xs font-semibold shadow-sm">
                    <Play className="size-2.5 fill-current" /> {t("post.history.video")}
                  </span>
                )}
                {isActive(latest) && (
                  <span className="absolute inset-x-2 bottom-2 flex items-center justify-center gap-1.5 rounded-full bg-background/90 px-2 py-1 text-xs font-medium shadow-sm">
                    <Loader2 className="size-3 animate-spin text-primary" /> {t("post.history.making")}
                  </span>
                )}
                {latest.status === "failed" && (
                  <span className="absolute inset-x-2 bottom-2 flex items-center justify-center gap-1.5 rounded-full bg-background/90 px-2 py-1 text-xs font-medium text-destructive shadow-sm">
                    <AlertTriangle className="size-3" /> {t("post.history.didNotFinish")}
                  </span>
                )}
                {versions.length > 1 && (
                  <span className="absolute right-1.5 top-1.5 rounded-full bg-background/90 px-1.5 py-0.5 text-xs font-semibold shadow-sm">{t("post.history.versions", { n: versions.length })}</span>
                )}
              </div>
              <div className="space-y-0.5 px-3.5 py-3">
                <div className="line-clamp-1 text-sm font-medium">{latest.input.topic}</div>
                <div className="text-xs text-muted-foreground" suppressHydrationWarning>
                  {formatDistanceToNowStrict(new Date(latest.createdAt), { addSuffix: true, locale: locale === "hi" ? hi : enUS })}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
