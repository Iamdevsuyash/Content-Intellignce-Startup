"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

interface BusinessMarkProps {
  name: string;
  initials: string;
  logoAssetId: string | null;
  /** Width and height in pixels. */
  size?: number;
  className?: string;
}

/**
 * The business's own mark: its uploaded logo on a clean tile, or its initials in the brand colour
 * when there is no logo (or the image fails to load). Sitare's own star only appears as "powered by".
 */
export function BusinessMark({ name, initials, logoAssetId, size = 36, className }: BusinessMarkProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const showLogo = Boolean(logoAssetId) && failed !== logoAssetId;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] font-semibold leading-none",
        showLogo ? "bg-white ring-1 ring-black/10" : "bg-primary text-primary-foreground",
        className,
      )}
      style={{ width: size, height: size, fontSize: size * (initials.length > 1 ? 0.38 : 0.46) }}
      role="img"
      aria-label={name}
    >
      {showLogo ? (
        // eslint-disable-next-line @next/next/no-img-element -- a private asset served by our own access-checked API
        <img src={`/api/assets/${logoAssetId}/file`} alt="" className="size-full object-contain p-[12%]" onError={() => setFailed(logoAssetId)} />
      ) : (
        <span aria-hidden>{initials}</span>
      )}
    </span>
  );
}
