/** Browser side of the famous-meme suggestions: the server holds the scraped signal and pictures and does the ranking. */
import type { PublicMemeFace, SavedMemeFace } from "./face-route";
import type { MemeSuggestions } from "./service";

export interface MemeSuggestionQuery {
  description: string;
  tags: string[];
  /** What the caption is about (a product or service); empty = the business name. */
  item: string;
}

export async function fetchMemeSuggestions(query: MemeSuggestionQuery, signal?: AbortSignal): Promise<MemeSuggestions> {
  const params = new URLSearchParams({ description: query.description, tags: query.tags.join(","), item: query.item });
  const res = await fetch(`/api/editor/memes?${params}`, { signal });
  const json = (await res.json().catch(() => ({}))) as { data?: MemeSuggestions; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Could not load meme ideas");
  return json.data;
}

/** A format's famous pictures; empty when it has none or the search is unavailable. */
export async function fetchMemeFaces(formatId: string, signal?: AbortSignal): Promise<PublicMemeFace[]> {
  const res = await fetch(`/api/editor/memes/faces?${new URLSearchParams({ format: formatId })}`, { signal });
  const json = (await res.json().catch(() => ({}))) as { data?: { faces: PublicMemeFace[] }; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Could not load the pictures");
  return json.data.faces;
}

/** Saves a famous picture to the workspace's Brand Assets, so a meme can use it. Needs write access. */
export async function saveMemeFace(formatId: string, faceId: string): Promise<SavedMemeFace> {
  const res = await fetch("/api/editor/memes/faces", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ format: formatId, face: faceId }) });
  const json = (await res.json().catch(() => ({}))) as { data?: SavedMemeFace; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Could not save the picture");
  return json.data;
}
