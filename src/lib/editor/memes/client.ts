/** Browser side of the famous-meme suggestions: the server holds the scraped signal and does the ranking. */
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
