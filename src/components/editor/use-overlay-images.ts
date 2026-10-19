"use client";

import { useEffect, useRef, useState } from "react";
import { overlayLookKey, requestOverlayFrame } from "@/lib/editor/client";
import type { Overlay } from "@/lib/editor/types";

const WAIT_MS = 350;

/**
 * Every card and meme in the plan as the export lays it over the video (frame-sized, transparent), drawn by the
 * server with the render's own code. Keyed by what the card looks like, so moving or lengthening it draws nothing
 * new. Waits for the owner to stop typing; a card that cannot be drawn is simply left out of the preview.
 */
export function useOverlayImages(overlays: Overlay[]): Map<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const cache = useRef(new Map<string, string>());
  const wanted = [...new Set(overlays.map(overlayLookKey))];
  const key = JSON.stringify(wanted);

  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      const keep = new Set(wanted);
      for (const [k, url] of cache.current) {
        if (!keep.has(k)) {
          URL.revokeObjectURL(url);
          cache.current.delete(k);
        }
      }
      await Promise.all(
        wanted
          .filter((k) => !cache.current.has(k))
          .map(async (k) => {
            const [kind, templateId, fields, images] = JSON.parse(k) as [Overlay["kind"], string, Record<string, string>, string[]];
            try {
              const blob = await requestOverlayFrame({ kind, templateId, fields, images }, ctrl.signal);
              if (!ctrl.signal.aborted) cache.current.set(k, URL.createObjectURL(blob));
            } catch {
              /* not drawable yet (an empty blank) or offline: the preview just shows the footage */
            }
          }),
      );
      if (!ctrl.signal.aborted) setUrls(new Map(cache.current));
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
    // `key` stands for the overlays' looks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const made = cache.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  return urls;
}
