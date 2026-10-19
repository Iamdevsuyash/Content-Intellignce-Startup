/**
 * Browser side of the editor: sends the finished plan to the server to render. The browser never
 * renders or calls a provider itself.
 */
import type { Asset } from "@/lib/types";
import { pruneUnusedSources } from "./default-plan";
import type { MemeSuggestions } from "./memes/service";
import type { EditPlan } from "./types";

export interface RenderedEdit {
  asset: Asset;
  durationSec: number;
  skippedOverlays: number;
}

export async function requestRender(plan: EditPlan): Promise<RenderedEdit> {
  const res = await fetch("/api/editor/render", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(pruneUnusedSources(plan)) });
  const json = (await res.json().catch(() => ({}))) as { data?: RenderedEdit; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Could not make the video");
  return json.data;
}

/** Meme formats that suit this business with ready captions, from the server (which holds the scraped signal). */
export async function fetchMemeSuggestions(context: { description: string; tags: string[]; item: string }, signal?: AbortSignal): Promise<MemeSuggestions> {
  const query = new URLSearchParams({ description: context.description, tags: context.tags.join(","), item: context.item });
  const res = await fetch(`/api/editor/memes?${query}`, { signal });
  const json = (await res.json().catch(() => ({}))) as { data?: MemeSuggestions; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Could not load meme ideas");
  return json.data;
}
