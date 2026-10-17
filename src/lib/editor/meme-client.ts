/** Browser side of the meme cards: the server draws both the preview and the post, the browser never does. */
import type { MemeRequest, SavedMemePost } from "./meme-templates";

/** What the panel sends; the server fills in the rest. */
export type MemeInput = Partial<Pick<MemeRequest, "fields" | "images" | "background" | "size">> & Pick<MemeRequest, "templateId">;

const post = (action: "preview" | "post", input: MemeInput, signal?: AbortSignal) =>
  fetch("/api/editor/meme", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...input }), signal });

/** The card as the export will draw it, as an image blob. */
export async function requestMemePreview(input: MemeInput, signal?: AbortSignal): Promise<Blob> {
  const res = await post("preview", input, signal);
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}

export async function requestMemePost(input: MemeInput): Promise<SavedMemePost> {
  const res = await post("post", input);
  const json = (await res.json().catch(() => ({}))) as { data?: SavedMemePost; error?: string };
  if (!res.ok || !json.data) throw new Error(json.error ?? "Could not make the image post");
  return json.data;
}
