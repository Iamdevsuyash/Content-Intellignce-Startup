"use client";

import { useEffect, useState } from "react";
import { missingFields } from "@/lib/editor/templates";
import type { OverlayKind } from "@/lib/editor/types";

export type CardPreview = { state: "idle" | "loading" | "error"; url: null } | { state: "ready"; url: string };

const WAIT_MS = 350;

/**
 * The card as the export will draw it: the server draws it (same code as the render), so the preview and
 * the video cannot drift apart. Waits for the owner to stop typing, and does nothing until the required
 * blanks are filled (for a meme, until it has a caption).
 */
export function useCardPreview(kind: OverlayKind, templateId: string | null, fields: Record<string, string>, text?: string): CardPreview {
  const [result, setResult] = useState<CardPreview>({ state: "idle", url: null });
  const key = JSON.stringify([kind, templateId, fields, text]);
  // A meme is just its caption; the other cards need their template's required blanks.
  const ready = templateId !== null && (kind === "meme" ? !!text?.trim() : missingFields(templateId, fields).length === 0);

  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    let made: string | null = null;
    const timer = setTimeout(async () => {
      setResult({ state: "loading", url: null });
      try {
        const res = await fetch("/api/editor/overlay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, templateId, fields, text }), signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        made = URL.createObjectURL(await res.blob());
        setResult({ state: "ready", url: made });
      } catch {
        if (!ctrl.signal.aborted) setResult({ state: "error", url: null });
      }
    }, WAIT_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
      if (made) URL.revokeObjectURL(made);
    };
    // `key` stands for kind, templateId, fields and text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  return ready ? result : { state: "idle", url: null };
}
