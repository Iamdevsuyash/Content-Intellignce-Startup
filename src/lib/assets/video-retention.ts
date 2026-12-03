import "server-only";
import { getRepository } from "@/lib/data";
import type { Asset } from "@/lib/types";
import { deleteAssetAndFile } from "./service";

/**
 * Keeps a free storage plan from filling up with finished videos (Supabase free holds 1 GB).
 *
 * `VIDEO_KEEP_LAST` is how many generated videos each workspace keeps; the older ones are deleted,
 * file and row, right after a new video is saved. Unset (or not a number) keeps everything.
 * Uploaded videos are never touched, and neither is a video with a publication, which may still
 * need its file.
 */
export function videoKeepLast(env: Record<string, string | undefined> = process.env): number | null {
  const text = env.VIDEO_KEEP_LAST?.trim();
  return text && /^\d+$/.test(text) && Number(text) > 0 ? Number(text) : null;
}

/** The generated videos beyond the newest `keep`, oldest last. Pure so the rule can be tested. */
export function videosToPrune(assets: Asset[], keep: number, published: ReadonlySet<string> = new Set()): Asset[] {
  return assets
    .filter((a) => a.source === "generated" && a.mimeType.startsWith("video/"))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(keep)
    .filter((a) => !published.has(a.id));
}

/** Deletes this workspace's generated videos older than the newest `VIDEO_KEEP_LAST`. Returns how many went. */
export async function pruneOldVideos(workspaceId: string, keep = videoKeepLast()): Promise<number> {
  if (keep === null) return 0;
  const repo = await getRepository();
  const publications = await repo.listPublications(workspaceId, { limit: 500 });
  const stale = videosToPrune(await repo.listAssets(workspaceId), keep, new Set(publications.map((p) => p.assetId)));
  let removed = 0;
  for (const asset of stale) {
    if (await deleteAssetAndFile(workspaceId, asset.id).catch(() => false)) removed++;
  }
  return removed;
}
