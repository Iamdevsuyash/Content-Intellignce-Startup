import "server-only";
import { randomUUID } from "node:crypto";
import { getRepository } from "@/lib/data";
import { getStorage } from "@/lib/storage";
import type { Asset } from "@/lib/types";
import { FILE_EXTENSIONS, validateImageUpload, type AssetMetadata } from "./upload";

/**
 * Stores an uploaded image and creates its Asset row. The file is written first; if the row
 * cannot be created the file is removed again so storage never holds unreferenced uploads.
 */
export async function uploadImageAsset(workspaceId: string, bytes: Uint8Array, metadata: AssetMetadata): Promise<Asset> {
  const info = validateImageUpload(bytes);
  const storagePath = `${workspaceId}/${randomUUID()}.${FILE_EXTENSIONS[info.mimeType]}`;
  const storage = await getStorage();
  await storage.put(storagePath, bytes, info.mimeType);

  try {
    const repo = await getRepository();
    return await repo.createAsset(workspaceId, {
      type: metadata.type,
      source: "upload",
      storagePath,
      mimeType: info.mimeType,
      width: info.width,
      height: info.height,
      bytes: bytes.length,
      description: metadata.description,
      tags: metadata.tags,
      attribution: null,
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
  await storage.delete(asset.storagePath).catch((err) => console.warn("[sitare/assets] failed to delete file", asset.storagePath, err));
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
    return await repo.createAsset(workspaceId, {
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
