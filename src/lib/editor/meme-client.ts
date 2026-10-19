/** Browser side of the meme cards: the server draws both the preview and the post, the browser never does. */
import type { MemeCaption, MemeRequest, SavedMemePost } from "./meme-templates";

/** What the panel sends; the server fills in the rest. */
export type MemeInput = Partial<Pick<MemeRequest, "fields" | "images" | "background" | "size">> & Pick<MemeRequest, "templateId">;

const post = (action: "preview" | "caption" | "post", input: MemeInput & { caption?: string; thumb?: boolean }, signal?: AbortSignal) =>
  fetch("/api/editor/meme", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...input }), signal });

/** The card as the export will draw it, as an image blob; `thumb` asks for a small copy. */
export async function requestMemePreview(input: MemeInput, signal?: AbortSignal, thumb = false): Promise<Blob> {
  const res = await post("preview", thumb ? { ...input, thumb } : input, signal);
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}

async function dataOf<T>(res: Response, fallback: string): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? fallback);
  return json.data;
}

/** The caption and hashtags the generator's script stage writes for the card (the owner can edit them before the post is saved). */
export async function requestMemeCaption(input: MemeInput): Promise<MemeCaption> {
  return dataOf(await post("caption", input), "Could not write the caption");
}

/** Saves the card as an image asset, with the caption the owner kept (if any). */
export async function requestMemePost(input: MemeInput, caption?: string): Promise<SavedMemePost> {
  return dataOf(await post("post", { ...input, caption: caption?.trim() || undefined }), "Could not make the image post");
}
