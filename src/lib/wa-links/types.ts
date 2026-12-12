/** A short link on a post that opens a WhatsApp chat with the business and counts the taps. */
export interface WaLink {
  id: string;
  workspaceId: string;
  /** Public code: the link is `/w/<code>`, and the chat message carries it as the reference. */
  code: string;
  /** The post (generation) it was made for. */
  generationId: string | null;
  /** What the post is about, as the owner sees it. */
  label: string;
  /** The message WhatsApp opens with. */
  message: string;
  clicks: number;
  lastClickAt: string | null;
  createdAt: string;
}

export type WaLinkCreate = Pick<WaLink, "workspaceId" | "code" | "generationId" | "label" | "message">;

export type WaLinkLanguage = "en" | "hi";
