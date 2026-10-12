import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";

export const assetFileUrl = (assetId: string) => `/api/assets/${assetId}/file`;

/** Asset preview on a checkerboard so transparent logos stay visible. Served via the access-checked file route. */
export function AssetThumb({ asset, className }: { asset: Pick<Asset, "id" | "description" | "type"> & Partial<Pick<Asset, "mimeType" | "posterPath" | "durationSec">>; className?: string }) {
  if (asset.mimeType?.startsWith("video/")) {
    // A stored poster loads instantly and costs no video download; otherwise the browser seeks to 1 s.
    if (asset.posterPath) {
      return (
        <div className={cn("relative flex items-center justify-center overflow-hidden bg-black", className)}>
          {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated route */}
          <img src={`${assetFileUrl(asset.id)}?poster=1`} alt={asset.description || "Video"} loading="lazy" className="size-full object-cover" />
          {asset.durationSec ? <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">{Math.round(asset.durationSec)} s</span> : null}
        </div>
      );
    }
    return (
      <div className={cn("flex items-center justify-center overflow-hidden bg-black", className)}>
        <video src={`${assetFileUrl(asset.id)}#t=1`} muted playsInline preload="metadata" aria-label={asset.description || "Video"} className="size-full object-cover" />
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex items-center justify-center overflow-hidden bg-[length:16px_16px] bg-[conic-gradient(var(--color-muted)_25%,transparent_0_50%,var(--color-muted)_0_75%,transparent_0)]",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated route; next/image would fetch it without the user's cookies */}
      <img
        src={assetFileUrl(asset.id)}
        alt={asset.description || `${asset.type} asset`}
        loading="lazy"
        className={cn("size-full", asset.type === "logo" ? "object-contain p-2" : "object-cover")}
      />
    </div>
  );
}
