import "server-only";
import { randomUUID } from "node:crypto";
import { getRepository } from "@/lib/data";
import { getStorage, type UploadTarget } from "@/lib/storage";
import type { Asset } from "@/lib/types";
import { extractPoster, hasFfprobe, probeVideo } from "@/lib/video/probe";
import { pruneOldVideos } from "./video-retention";
import { FILE_EXTENSIONS, UploadError, validateImageUpload, type AssetMetadata } from "./upload";
import { MAX_VIDEO_UPLOAD_BYTES, VIDEO_EXTENSIONS, validateVideoMeta, type ClientVideoMeta, type VideoMimeType } from "./video-upload";

/**
 * Stores an uploaded image and creates its Asset row. The file is written first; if the row
 * cannot be created the file is removed again so storage never holds unreferenced uploads.
 */
export async function uploadImageAsset(workspaceId: string, bytes: Uint8Array, metadata: AssetMetadata): Promise<Asset> {
  return storeImageAsset(workspaceId, bytes, metadata, "upload", null);
}

/**
 * Stores a picture the owner took from elsewhere (a famous meme frame the editor found) as a `stock` asset with its
 * credit line, so it is never mistaken for their own upload. Same checks and cleanup as `uploadImageAsset`.
 */
export async function saveCreditedImageAsset(workspaceId: string, bytes: Uint8Array, metadata: AssetMetadata & { attribution: string }): Promise<Asset> {
  return storeImageAsset(workspaceId, bytes, metadata, "stock", metadata.attribution.slice(0, 300));
}

async function storeImageAsset(workspaceId: string, bytes: Uint8Array, metadata: AssetMetadata, source: Asset["source"], attribution: string | null): Promise<Asset> {
  const info = validateImageUpload(bytes);
  const storagePath = `${workspaceId}/${randomUUID()}.${FILE_EXTENSIONS[info.mimeType]}`;
  const storage = await getStorage();
  await storage.put(storagePath, bytes, info.mimeType);

  try {
    const repo = await getRepository();
    return await repo.createAsset(workspaceId, {
      type: metadata.type,
      source,
      storagePath,
      mimeType: info.mimeType,
      width: info.width,
      height: info.height,
      bytes: bytes.length,
      description: metadata.description,
      tags: metadata.tags,
      attribution,
    });
  } catch (err) {
    await storage.delete(storagePath).catch(() => undefined);
    throw err;
  }
}

/** Deletes the Asset row and its file, and clears the workspace logo if it pointed at this asset. */
export async function deleteAssetAndFile(workspaceId: string, assetId: string): Promise<boolean> {
  const repo = await getRepository();
  const asset = await repo.getAsset(workspaceId, assetId);
  if (!asset) return false;

  const workspace = await repo.getWorkspace(workspaceId);
  if (workspace?.brand.logoAssetId === assetId) {
    await repo.updateWorkspace(workspaceId, { brand: { logoAssetId: null } });
  }
  await repo.deleteAsset(workspaceId, assetId);
  // Row first: a leftover file is harmless, a row pointing at a missing file is not.
  const storage = await getStorage();
  for (const file of [asset.storagePath, asset.posterPath]) {
    if (file) await storage.delete(file).catch((err) => console.warn("[sitare/assets] failed to delete file", file, err));
  }
  return true;
}

/**
 * Stores pipeline output and creates its `generated` Asset row, at a caller-chosen path (inside the
 * generation's folder). Same cleanup rule as uploads: no file without a row.
 */
export async function saveGeneratedAsset(
  workspaceId: string,
  storagePath: string,
  file: { bytes: Uint8Array; mimeType: string; width: number; height: number },
  metadata: { description: string; tags: string[] },
): Promise<Asset> {
  const storage = await getStorage();
  await storage.put(storagePath, file.bytes, file.mimeType);
  try {
    const repo = await getRepository();
    const created = await repo.createAsset(workspaceId, {
      type: "generated",
      source: "generated",
      storagePath,
      mimeType: file.mimeType,
      width: file.width,
      height: file.height,
      bytes: file.bytes.length,
      description: metadata.description.slice(0, 500),
      tags: metadata.tags.slice(0, 20),
      attribution: null,
    });
    // Free-storage housekeeping; a failure here must never fail the video that was just made.
    if (file.mimeType.startsWith("video/")) await pruneOldVideos(workspaceId).catch((err) => console.warn("[sitare/assets] video cleanup failed", err));
    return created;
  } catch (err) {
    await storage.delete(storagePath).catch(() => undefined);
    throw err;
  }
}

/** Reads an asset's file from storage; null when the row or the file is missing. */
export async function readAssetBytes(workspaceId: string, assetId: string): Promise<Uint8Array | null> {
  const repo = await getRepository();
  const asset = await repo.getAsset(workspaceId, assetId);
  if (!asset) return null;
  const storage = await getStorage();
  return storage.get(asset.storagePath);
}

/* ---------------------------------- video clips ---------------------------------- */

const UPLOAD_PATH = (workspaceId: string) => new RegExp(`^${workspaceId.replace(/[^A-Za-z0-9_-]/g, "")}/uploads/[0-9a-f-]{36}\\.(mp4|mov|webm)$`);

/** Where the browser should send a video: the file goes straight to storage, not through the app. */
export async function createVideoUploadTarget(workspaceId: string, contentType: VideoMimeType, bytes: number): Promise<{ target: UploadTarget; path: string; maxBytes: number }> {
  if (bytes > MAX_VIDEO_UPLOAD_BYTES) throw new UploadError(`Videos must be ${MAX_VIDEO_UPLOAD_BYTES / 1024 / 1024} MB or smaller.`);
  const path = `${workspaceId}/uploads/${randomUUID()}.${VIDEO_EXTENSIONS[contentType]}`;
  return { target: await (await getStorage()).createUploadTarget(path), path, maxBytes: MAX_VIDEO_UPLOAD_BYTES };
}

/**
 * Turns a finished direct upload into an Asset: checks the object is there and not too big, reads
 * its length and size (ffprobe when installed, else what the browser measured), saves a poster
 * frame, and creates the row. A rejected or failed upload leaves nothing behind.
 */
export async function completeVideoUpload(
  workspaceId: string,
  input: { path: string; contentType: VideoMimeType; description: string; tags: string[]; client?: ClientVideoMeta },
): Promise<Asset> {
  if (!UPLOAD_PATH(workspaceId).test(input.path)) throw new UploadError("That upload does not belong to this workspace.");
  const storage = await getStorage();
  const stored = await storage.stat(input.path);
  if (!stored) throw new UploadError("The video was not uploaded. Try again.");
  const posterPath = input.path.replace(/\.[a-z0-9]+$/, "-poster.jpg");
  const discard = () => Promise.all([storage.delete(input.path), storage.delete(posterPath)]).catch(() => undefined);

  try {
    if (stored.bytes > MAX_VIDEO_UPLOAD_BYTES) throw new UploadError(`Videos must be ${MAX_VIDEO_UPLOAD_BYTES / 1024 / 1024} MB or smaller.`);
    let meta: { width: number; height: number; durationSec: number };
    let poster: Uint8Array | null = null;
    const source = (await hasFfprobe()) ? await storage.mediaSource(input.path, 600) : null;
    if (source) {
      try {
        meta = await probeVideo(source);
      } catch (err) {
        throw new UploadError(err instanceof Error ? err.message : "This file could not be read as a video.");
      }
      validateVideoMeta(meta);
      poster = await extractPoster(source, Math.min(1, meta.durationSec / 2)).catch(() => null);
    } else {
      if (!input.client) throw new UploadError("The video's details could not be read; try a different browser.");
      meta = input.client;
      validateVideoMeta(meta);
    }
    if (!poster && input.client?.posterBase64) {
      const bytes = new Uint8Array(Buffer.from(input.client.posterBase64, "base64"));
      if (bytes[0] === 0xff && bytes[1] === 0xd8) poster = bytes;
    }
    if (poster) await storage.put(posterPath, poster, "image/jpeg");

    const repo = await getRepository();
    return await repo.createAsset(workspaceId, {
      type: "video",
      source: "upload",
      storagePath: input.path,
      mimeType: input.contentType,
      width: meta.width,
      height: meta.height,
      bytes: stored.bytes,
      durationSec: Math.round(meta.durationSec * 100) / 100,
      posterPath: poster ? posterPath : null,
      description: input.description,
      tags: input.tags,
      attribution: null,
    });
  } catch (err) {
    await discard();
    throw err;
  }
}

/** A video asset's poster frame, or null when it has none. */
export async function readAssetPoster(workspaceId: string, assetId: string): Promise<Uint8Array | null> {
  const repo = await getRepository();
  const asset = await repo.getAsset(workspaceId, assetId);
  if (!asset?.posterPath) return null;
  return (await getStorage()).get(asset.posterPath);
}
