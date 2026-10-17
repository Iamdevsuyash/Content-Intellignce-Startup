"use client";

import { useEffect, useState } from "react";
import { requestMemePreview, type MemeInput } from "@/lib/editor/meme-client";
import { missingMemeFields } from "@/lib/editor/meme-templates";

export type MemePreview = { state: "idle" | "loading" | "error"; url: null } | { state: "ready"; url: string };

const WAIT_MS = 400;

/**
 * The meme as the export will draw it: the server draws it (same code as the post), so the preview and the
 * image cannot drift apart. Waits for the owner to stop typing and does nothing until the required blanks
 * are filled.
 */
export function useMemePreview(input: MemeInput | null): MemePreview {
  const [result, setResult] = useState<MemePreview>({ state: "idle", url: null });
  const key = JSON.stringify(input);
  const ready = input !== null && missingMemeFields(input.templateId, input.fields).length === 0;

  useEffect(() => {
    if (!ready || !input) return;
    const ctrl = new AbortController();
    let made: string | null = null;
    const timer = setTimeout(async () => {
      setResult({ state: "loading", url: null });
      try {
        made = URL.createObjectURL(await requestMemePreview(input, ctrl.signal));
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
    // `key` stands for the whole input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  return ready ? result : { state: "idle", url: null };
}
