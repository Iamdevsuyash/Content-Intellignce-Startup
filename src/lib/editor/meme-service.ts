/**
 * Draws and saves the editor's meme cards for a workspace: words from the template and the owner's blanks, the
 * business name from the Business Profile, colours and fonts from the brand, pictures from the owner's own
 * files (checked to belong to the workspace and to be images). Server-only. No AI and no API key.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { readAssetBytes, saveGeneratedAsset } from "@/lib/assets/service";
import { getRepository } from "@/lib/data";
import type { Asset, Workspace } from "@/lib/types";
import type { TimelineImage } from "@/lib/video";
import { drawMeme, drawMemeOverlay } from "./meme-draw";
import { composeMeme, memeById, type MemeRequest, type SavedMemePost } from "./meme-templates";
import { businessOf } from "./overlay-service";
import type { Overlay } from "./types";

/** An error with a message safe to show the user and the HTTP status it deserves. */
export class MemeError extends Error {
  constructor(
    message: string,
    readonly status = 422,
  ) {
    super(message);
    this.name = "MemeError";
  }
}

type WorkspaceLike = Pick<Workspace, "id" | "name" | "handle" | "brand" | "details">;

export interface DrawnMeme {
  image: TimelineImage;
  /** The pictures that went into the card, in order. */
  sources: Asset[];
}

/** The owner's pictures, read server-side: each must be in this workspace and an image. */
async function readImages(workspaceId: string, ids: string[]): Promise<{ assets: Asset[]; bytes: Uint8Array[] }> {
  const repo = await getRepository();
  const assets: Asset[] = [];
  const bytes: Uint8Array[] = [];
  for (const id of ids) {
    const asset = await repo.getAsset(workspaceId, id);
    if (!asset) throw new MemeError("One of the pictures could not be found.", 404);
    if (!asset.mimeType.startsWith("image/")) throw new MemeError("Only pictures can be used in a meme.");
    const data = await readAssetBytes(workspaceId, id);
    if (!data) throw new MemeError("One of the pictures could not be read.");
    try {
      await sharp(data).metadata();
    } catch {
      throw new MemeError("One of the pictures could not be read.");
    }
    assets.push(asset);
    bytes.push(data);
  }
  return { assets, bytes };
}

/** The meme as an image, or null when a required blank is empty. Unknown templates are refused. */
export async function drawMemePost(workspace: WorkspaceLike, input: MemeRequest): Promise<DrawnMeme | null> {
  const template = memeById(input.templateId);
  if (!template) throw new MemeError("Unknown meme card.", 400);
  const card = composeMeme(template.id, input.fields, businessOf(workspace));
  if (!card) return null;
  const { assets, bytes } = await readImages(workspace.id, input.images.slice(0, Math.max(1, template.images)));
  return { image: await drawMeme(card, workspace.brand, { size: input.size, images: bytes, background: input.background }), sources: assets };
}

/** The meme as a frame-sized transparent PNG for the video, or null when it is unknown or a blank is empty. A picture that is gone or not an image stops the render with a message. */
export async function drawMemeFrame(workspace: WorkspaceLike, overlay: Pick<Overlay, "templateId" | "fields" | "images">): Promise<TimelineImage | null> {
  const template = memeById(overlay.templateId);
  if (!template) return null;
  const card = composeMeme(template.id, overlay.fields, businessOf(workspace));
  if (!card) return null;
  const { bytes } = await readImages(workspace.id, (overlay.images ?? []).slice(0, Math.max(1, template.images)));
  return drawMemeOverlay(card, workspace.brand, bytes);
}

/** Draws the meme and saves it as a `generated` image asset. */
export async function saveMemePost(workspace: WorkspaceLike, input: MemeRequest & { caption?: string }): Promise<SavedMemePost | null> {
  const drawn = await drawMemePost(workspace, input);
  if (!drawn) return null;
  const { image, sources } = drawn;
  const sourceOf = (a: Asset) => (a.source === "upload" ? ("uploaded" as const) : ("library" as const));
  const stamp = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  const ext = image.mimeType === "image/png" ? "png" : "jpg";
  const typed = Object.values(input.fields).filter(Boolean).join(" / ");
  const asset = await saveGeneratedAsset(
    workspace.id,
    `${workspace.id}/editor/meme-${stamp}.${ext}`,
    image,
    { description: [`Meme image post: ${typed.slice(0, 120)}`, input.caption].filter(Boolean).join("\n\n"), tags: ["meme", "image-post", input.templateId, input.size, ...(sources.some((a) => sourceOf(a) === "uploaded") ? ["source:uploaded"] : [])] },
  );
  return { asset, caption: input.caption || null, sources: sources.map((a) => ({ assetId: a.id, source: sourceOf(a) })) };
}
