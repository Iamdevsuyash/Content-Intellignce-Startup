import { cn } from "@/lib/utils";
import type { Post } from "@/lib/types";

/** Demo thumbnails are generated (colour + emoji) since no media is fetched. */
export function PostThumb({ post, className, size = "md" }: { post: Pick<Post, "thumbnailColor" | "thumbnailEmoji" | "format">; className?: string; size?: "sm" | "md" | "lg" }) {
  const dims = size === "sm" ? "size-9 text-base" : size === "lg" ? "aspect-[4/5] w-full text-5xl" : "size-12 text-xl";
  return (
    <div
      className={cn("relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl", dims, className)}
      style={{ background: `linear-gradient(145deg, ${post.thumbnailColor}, color-mix(in oklch, ${post.thumbnailColor} 55%, black))` }}
    >
      <span aria-hidden>{post.thumbnailEmoji}</span>
      {(post.format === "reel" || post.format === "video") && (
        <span className="absolute bottom-1 right-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">{post.format === "reel" ? "Reel" : "Video"}</span>
      )}
    </div>
  );
}
