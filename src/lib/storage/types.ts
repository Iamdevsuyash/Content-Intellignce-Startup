/**
 * Object storage for asset files (uploads and, later, generated images). Paths are opaque keys
 * like `<workspaceId>/<uuid>.png`; callers never build public URLs themselves — files are served
 * through `/api/assets/[id]/file`, which checks workspace access first.
 */
export interface StorageBackend {
  readonly kind: "local" | "supabase";
  put(path: string, data: Uint8Array, contentType: string): Promise<void>;
  /** Returns null when the object does not exist. */
  get(path: string): Promise<Uint8Array | null>;
  /** Deleting a missing object is not an error. */
  delete(path: string): Promise<void>;
  /** Short-lived direct download URL, or null when the backend can only stream through the app. */
  signedUrl(path: string, expiresInSeconds: number): Promise<string | null>;
}

const SAFE_PATH = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)*$/;

/** Rejects absolute paths, `..` segments and unexpected characters before touching a backend. */
export function assertSafePath(path: string): void {
  if (!SAFE_PATH.test(path) || path.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error(`Invalid storage path: ${path}`);
  }
}
