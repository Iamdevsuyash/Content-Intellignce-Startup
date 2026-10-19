"use client";

import { useId, type CSSProperties, type ReactNode } from "react";
import { lookMatrix } from "@/lib/editor/looks";
import type { Look } from "@/lib/editor/types";

/**
 * The lighting look as a live preview: an SVG colour-matrix filter (the renderer's change, see
 * src/lib/editor/looks.ts) and the style that applies it. Nothing at all for the neutral look.
 * Render `defs` once anywhere in the component and put `style` on the picture or video.
 */
export function useLookFilter(look: Look): { style: CSSProperties | undefined; defs: ReactNode } {
  const id = `look-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const matrix = lookMatrix(look);
  if (!matrix) return { style: undefined, defs: null };
  return {
    style: { filter: `url(#${id})` },
    defs: (
      <svg aria-hidden focusable="false" width="0" height="0" className="pointer-events-none absolute">
        <filter id={id} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values={matrix.map((v) => Number(v.toFixed(5))).join(" ")} />
        </filter>
      </svg>
    ),
  };
}
