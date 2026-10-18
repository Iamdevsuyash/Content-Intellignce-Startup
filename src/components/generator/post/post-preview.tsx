"use client";

import { useState, type ReactNode } from "react";
import { Bookmark, Heart, MessageCircle, MoreHorizontal, Send } from "lucide-react";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export interface PreviewBusiness {
  name: string;
  location: string;
  logoAssetId: string | null;
}

/**
 * The post as it will look in the feed (profile row, image, caption). Owners judge a post faster
 * in a familiar frame than on a bare image.
 */
export function PostPreview({
  business,
  caption,
  hashtags,
  aspect = "4/5",
  children,
  className,
}: {
  business: PreviewBusiness;
  caption?: string;
  hashtags?: string[];
  /** Media shape: 4:5 feed post or 9:16 short video. */
  aspect?: "4/5" | "9/16";
  /** The media area. */
  children: ReactNode;
  className?: string;
}) {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const tags = hashtags?.length ? hashtags.map((h) => `#${h}`).join(" ") : "";

  return (
    <div className={cn("mx-auto w-full overflow-hidden rounded-2xl border border-border bg-card shadow-sm", aspect === "9/16" ? "max-w-[340px]" : "max-w-[420px]", className)}>
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        {business.logoAssetId ? (
          <AssetThumb asset={{ id: business.logoAssetId, type: "logo", description: business.name }} className="size-8 rounded-full bg-white ring-1 ring-border [&_img]:p-1" />
        ) : (
          <span className="flex size-8 items-center justify-center rounded-full bg-primary/15 text-sm font-semibold text-primary">{business.name.charAt(0).toUpperCase()}</span>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-semibold">{business.name}</div>
          {business.location && <div className="truncate text-[11px] text-muted-foreground">{business.location}</div>}
        </div>
        <MoreHorizontal className="size-4 text-muted-foreground" aria-hidden />
      </div>

      <div className={cn("relative w-full overflow-hidden bg-muted", aspect === "9/16" ? "aspect-[9/16]" : "aspect-[4/5]")}>{children}</div>

      <div className="flex items-center gap-3.5 px-3 pt-2.5 text-foreground/80" aria-hidden>
        <Heart className="size-5" />
        <MessageCircle className="size-5" />
        <Send className="size-5" />
        <Bookmark className="ml-auto size-5" />
      </div>

      <div className="px-3 pb-3 pt-2 text-[13px] leading-relaxed">
        {caption ? (
          <p className={cn("whitespace-pre-line break-words", !expanded && "line-clamp-3")}>
            <span className="mr-1.5 font-semibold">{business.name}</span>
            {caption}
            {tags && <span className="text-info"> {tags}</span>}
          </p>
        ) : (
          <div className="space-y-1.5 py-0.5">
            <div className="h-2.5 w-4/5 rounded bg-muted" />
            <div className="h-2.5 w-3/5 rounded bg-muted" />
          </div>
        )}
        {caption && !expanded && caption.length + tags.length > 140 && (
          <button type="button" onClick={() => setExpanded(true)} className="mt-0.5 text-muted-foreground hover:text-foreground">
            {t("post.result.more")}
          </button>
        )}
      </div>
    </div>
  );
}
