import type { SupabaseClient } from "@supabase/supabase-js";
import { assertSafePath, type StorageBackend } from "./types";

/**
 * Supabase Storage backed by a private bucket, accessed with the service-role client (server only).
 * Access control happens in the app before any call reaches this class. The bucket is created on
 * first use if it does not exist.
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
    await this.ensureBucket();
    const { error } = await this.client.storage.from(this.bucket).upload(key, data, { contentType, upsert: false });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
  }

  async get(key: string) {
    assertSafePath(key);
    const { data, error } = await this.client.storage.from(this.bucket).download(key);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  }

  async delete(key: string) {
    assertSafePath(key);
    const { error } = await this.client.storage.from(this.bucket).remove([key]);
    if (error) throw new Error(`Storage delete failed: ${error.message}`);
  }

  async signedUrl(key: string, expiresInSeconds: number) {
    assertSafePath(key);
    const { data, error } = await this.client.storage.from(this.bucket).createSignedUrl(key, expiresInSeconds);
    return error || !data ? null : data.signedUrl;
  }
}
