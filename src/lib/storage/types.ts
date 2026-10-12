/**
 * Where a browser can send a large file directly, so it never passes through the app server (whose
 * request body limit is a few MB). `supabase`: upload to the bucket with the one-time token;
 * `local` (development only): PUT the raw bytes to the app's local upload route.
 */
export type UploadTarget = { kind: "supabase"; bucket: string; path: string; token: string } | { kind: "local"; path: string };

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
  /** A target for a client-side upload of `path`; the object appears once the client has sent it. */
  createUploadTarget(path: string): Promise<UploadTarget>;
  /** Size of a stored object without reading it, or null when it does not exist. */
  stat(path: string): Promise<{ bytes: number } | null>;
  /**
   * Something ffmpeg and ffprobe can open without the file being loaded into memory: a local file
   * path, or a short-lived signed URL. Null when the object cannot be reached that way.
   */
  mediaSource(path: string, expiresInSeconds: number): Promise<string | null>;
}

const SAFE_PATH = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_.-]+)*$/;

/** Rejects absolute paths, `..` segments and unexpected characters before touching a backend. */
export function assertSafePath(path: string): void {
  if (!SAFE_PATH.test(path) || path.split("/").some((segment) => segment === "." || segment === "..")) {
    throw new Error(`Invalid storage path: ${path}`);
  }
}
