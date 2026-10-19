"use client";

import { useEffect, useState } from "react";
import { requestMemePreview } from "@/lib/editor/meme-client";

/** Small drawn copies of each card, kept for the page's life: they only depend on the card, its words and the brand. */
const cache = new Map<string, Promise<string | null>>();
/** At most this many drawn at once, so opening the picker does not queue a dozen drawings on the server. */
const AT_ONCE = 4;
let running = 0;
const waiting: (() => void)[] = [];

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

function thumbOf(templateId: string, fields: Record<string, string>): Promise<string | null> {
  const key = JSON.stringify([templateId, fields]);
  let made = cache.get(key);
  if (!made) {
    made = slot(() => requestMemePreview({ templateId, fields }, undefined, true))
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => {
        cache.delete(key);
        return null;
      });
    cache.set(key, made);
  }
  return made;
}

/** Each card drawn small with the given words, as the server draws it (the brand's colours and fonts), by card id. */
export function useMemeThumbs(cards: { templateId: string; fields: Record<string, string> }[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = JSON.stringify(cards);

  useEffect(() => {
    let live = true;
    for (const card of cards) {
      void thumbOf(card.templateId, card.fields).then((url) => {
        if (live && url) setUrls((now) => (now[card.templateId] === url ? now : { ...now, [card.templateId]: url }));
      });
    }
    return () => {
      live = false;
    };
    // `key` stands for the cards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return urls;
}
