/**
 * Browser side of the editor: sends the finished plan to the server to render, and asks it to draw each
 * card for the live preview. The browser never renders, draws a card or calls a provider itself.
 */
import type { Asset } from "@/lib/types";
import { pruneUnusedSources } from "./default-plan";
import type { EditPlan, Overlay } from "./types";

/** The overlay as the export lays it over the video: a frame-sized transparent picture, drawn by the server's own code. */
export async function requestOverlayFrame(overlay: Pick<Overlay, "kind" | "templateId" | "fields" | "images">, signal?: AbortSignal): Promise<Blob> {
  const { kind, templateId, fields = {}, images = [] } = overlay;
  const [url, body] = kind === "meme" ? ["/api/editor/meme", { action: "frame", templateId, fields, images }] : ["/api/editor/overlay", { kind, templateId, fields }];
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(String(res.status));
  return res.blob();
}

/** What makes two overlays look the same (where they sit on the video does not change the picture). */
export const overlayLookKey = (o: Pick<Overlay, "kind" | "templateId" | "fields" | "images">) => JSON.stringify([o.kind, o.templateId, o.fields ?? {}, o.images ?? []]);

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
