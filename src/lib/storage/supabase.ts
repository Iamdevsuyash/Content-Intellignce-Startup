import type { SupabaseClient } from "@supabase/supabase-js";
import { retryOnNetworkError } from "@/lib/errors";
import { assertSafePath, type StorageBackend, type UploadTarget } from "./types";

/**
 * Supabase Storage backed by a private bucket, accessed with the service-role client (server only).
 * Access control happens in the app before any call reaches this class. The bucket is created on
 * first use if it does not exist. Calls that fail on the network are retried (`retryOnNetworkError`).
 */
export class SupabaseStorage implements StorageBackend {
  readonly kind = "supabase" as const;
  private bucketReady: Promise<void> | null = null;

  constructor(
    private readonly client: SupabaseClient,
    private readonly bucket: string,
  ) {}

  private ensureBucket() {
    this.bucketReady ??= (async () => {
      const { error } = await this.client.storage.getBucket(this.bucket);
      if (!error) return;
      const created = await this.client.storage.createBucket(this.bucket, { public: false });
      if (created.error && !/already exists/i.test(created.error.message)) throw created.error;
    })().catch((err) => {
      this.bucketReady = null;
      throw err;
    });
    return this.bucketReady;
  }

  async put(key: string, data: Uint8Array, contentType: string) {
    assertSafePath(key);
    let attempt = 0;
    await retryOnNetworkError(async () => {
      await this.ensureBucket();
      // A retry overwrites: the first attempt may have landed before the connection dropped.
      const { error } = await this.client.storage.from(this.bucket).upload(key, data, { contentType, upsert: attempt++ > 0 });
      if (error) throw storageError("upload", error);
    });
  }

  async get(key: string) {
    assertSafePath(key);
    try {
      return await retryOnNetworkError(async () => {
        const { data, error } = await this.client.storage.from(this.bucket).download(key);
        if (error) throw storageError("download", error);
        return data ? new Uint8Array(await data.arrayBuffer()) : null;
      });
    } catch {
      return null;
    }
  }

  async delete(key: string) {
    assertSafePath(key);
    await retryOnNetworkError(async () => {
      const { error } = await this.client.storage.from(this.bucket).remove([key]);
      if (error) throw storageError("delete", error);
    });
  }

  async signedUrl(key: string, expiresInSeconds: number) {
    assertSafePath(key);
    const { data, error } = await this.client.storage.from(this.bucket).createSignedUrl(key, expiresInSeconds);
    return error || !data ? null : data.signedUrl;
  }

  async createUploadTarget(key: string): Promise<UploadTarget> {
    assertSafePath(key);
    return retryOnNetworkError(async () => {
      await this.ensureBucket();
      const { data, error } = await this.client.storage.from(this.bucket).createSignedUploadUrl(key);
      if (error || !data) throw storageError("create an upload URL", error ?? new Error("no data"));
      return { kind: "supabase" as const, bucket: this.bucket, path: key, token: data.token };
    });
  }

  async stat(key: string) {
    assertSafePath(key);
    const slash = key.lastIndexOf("/");
    const { data, error } = await this.client.storage.from(this.bucket).list(key.slice(0, slash), { search: key.slice(slash + 1), limit: 5 });
    if (error) throw storageError("look up", error);
    const entry = data?.find((o) => o.name === key.slice(slash + 1));
    const size = (entry?.metadata as { size?: number } | null | undefined)?.size;
    return entry ? { bytes: typeof size === "number" ? size : 0 } : null;
  }

  async mediaSource(key: string, expiresInSeconds: number) {
    return this.signedUrl(key, expiresInSeconds);
  }
}

/**
 * storage-js returns a network failure as a `StorageUnknownError` holding the fetch error; its cause
 * (e.g. ECONNRESET) is kept so logs say what happened.
 */
function storageError(op: string, error: Error & { originalError?: unknown }): Error {
  const cause = (error.originalError as { cause?: unknown } | undefined)?.cause;
  return new Error(`Storage ${op} failed: ${error.message}`, cause ? { cause } : undefined);
}
