import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { assertSafePath, type StorageBackend, type UploadTarget } from "./types";

/** Filesystem storage for local development. Not suitable for multi-instance or serverless hosts. */
export class LocalStorage implements StorageBackend {
  readonly kind = "local" as const;

  constructor(private readonly root: string) {}

  private resolve(key: string) {
    assertSafePath(key);
    return path.join(this.root, key);
  }

  async put(key: string, data: Uint8Array) {
    const file = this.resolve(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, data);
  }

  async get(key: string) {
    try {
      return new Uint8Array(await readFile(this.resolve(key)));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async delete(key: string) {
    await rm(this.resolve(key), { force: true });
  }

  async signedUrl() {
    return null;
  }

  async createUploadTarget(key: string): Promise<UploadTarget> {
    assertSafePath(key);
    return { kind: "local", path: key };
  }

  async stat(key: string) {
    try {
      return { bytes: (await stat(this.resolve(key))).size };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw err;
    }
  }

  async mediaSource(key: string) {
    return (await this.stat(key)) ? this.resolve(key) : null;
  }
}
