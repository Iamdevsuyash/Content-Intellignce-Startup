/**
 * Draws the editor's hook and follow-up cards for a workspace: the words come from the template and the
 * owner's blanks, the business name, handle and place from the Business Profile, the colours and fonts
 * from the brand. Server-only.
 */
import "server-only";
import type { TimelineImage } from "@/lib/video";
import type { Workspace } from "@/lib/types";
import { contentLanguageOf } from "@/lib/workspace/language";
import { drawMemeCard, drawOverlayCard } from "./overlay-draw";
import { composeCard, type CardBusiness } from "./templates";
import type { Overlay } from "./types";

export function businessOf(workspace: Pick<Workspace, "name" | "handle" | "brand" | "details">): CardBusiness {
  const { address } = workspace.details;
  return {
    name: workspace.name,
    handle: workspace.handle,
    place: [address.locality, address.city].map((s) => s.trim()).filter(Boolean).join(", "),
    language: contentLanguageOf(workspace.brand.language) === "hi" ? "hi" : "en",
  };
}

/** The card as a frame-sized transparent PNG, or null when the template is unknown, a blank is empty or a meme has no caption. */
export async function drawOverlay(workspace: Pick<Workspace, "name" | "handle" | "brand" | "details">, overlay: Pick<Overlay, "kind" | "templateId" | "fields" | "text">): Promise<TimelineImage | null> {
  // A meme is its caption: the format id only says where the idea came from.
  if (overlay.kind === "meme") return overlay.text?.trim() ? drawMemeCard(overlay.text.trim(), workspace.brand) : null;
  const card = composeCard(overlay.templateId, overlay.fields, businessOf(workspace));
  return card ? drawOverlayCard(card, overlay.kind, workspace.brand) : null;
}
