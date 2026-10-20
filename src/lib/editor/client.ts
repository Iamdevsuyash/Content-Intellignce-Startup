/**
 * Browser side of the editor: sends the finished plan to the server to render, and asks it to draw each
 * card and meme for the live preview. The browser never renders, draws a card or calls a provider itself.
 */
import type { Asset } from "@/lib/types";
import { pruneUnusedSources } from "./default-plan";
import type { EditPlan, MemeSource, OverlayKind } from "./types";

/** What a card or a meme looks like, wherever it sits: all the server needs to draw it. */
export interface CardLook {
  kind: OverlayKind | "meme";
  templateId: string;
  fields?: Record<string, string>;
  images?: string[];
}

/** A meme part's look. */
export const memeLook = (m: Pick<MemeSource, "templateId" | "fields" | "images">): CardLook => ({ kind: "meme", templateId: m.templateId, fields: m.fields ?? {}, images: m.images ?? [] });

/**
 * The card or meme as the export draws it: a card is a frame-sized transparent picture laid over the footage, a
 * meme a full frame of its own. Drawn by the server's own code.
 */
export async function requestOverlayFrame(look: CardLook, signal?: AbortSignal): Promise<Blob> {
  const { kind, templateId, fields = {}, images = [] } = look;
  const [url, body] = kind === "meme" ? ["/api/editor/meme", { action: "frame", templateId, fields, images }] : ["/api/editor/overlay", { kind, templateId, fields }];
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}

/** What makes two cards look the same (where they sit on the video does not change the picture). */
export const overlayLookKey = (o: CardLook) => JSON.stringify([o.kind, o.templateId, o.fields ?? {}, o.images ?? []]);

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
