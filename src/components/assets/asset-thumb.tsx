import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";

export const assetFileUrl = (assetId: string) => `/api/assets/${assetId}/file`;

/** Asset preview on a checkerboard so transparent logos stay visible. Served via the access-checked file route. */
export function AssetThumb({ asset, className }: { asset: Pick<Asset, "id" | "description" | "type">; className?: string }) {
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
