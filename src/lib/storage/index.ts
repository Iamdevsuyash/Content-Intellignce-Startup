import "server-only";
import path from "node:path";
import { LocalStorage } from "./local";
import type { StorageBackend } from "./types";

export type { StorageBackend, UploadTarget } from "./types";

let storage: StorageBackend | null = null;

/**
 * Returns the configured storage backend, cached per process.
 * `STORAGE_DRIVER=supabase|local`; when unset, Supabase is used if the service-role key is
 * configured, otherwise the local filesystem (`STORAGE_LOCAL_DIR`, default `.data/storage`).
 */
export async function getStorage(): Promise<StorageBackend> {
  if (storage) return storage;
  const driver =
    process.env.STORAGE_DRIVER ??
    (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY ? "supabase" : "local");

  if (driver === "supabase") {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { SupabaseStorage } = await import("./supabase");
    storage = new SupabaseStorage(createAdminClient(), process.env.SUPABASE_STORAGE_BUCKET || "assets");
  } else if (driver === "local") {
    storage = new LocalStorage(path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_LOCAL_DIR || ".data/storage"));
  } else {
    throw new Error(`Unknown STORAGE_DRIVER "${driver}" (expected "supabase" or "local")`);
  }
  return storage;
}
