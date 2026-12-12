import type { WaLink, WaLinkCreate } from "./types";

/** A link with this code, or for this post, already exists. */
export class DuplicateWaLinkError extends Error {
  constructor() {
    super("This WhatsApp link already exists");
  }
}

/** Persistence for tracking links. Reads by workspace are scoped; the public link looks up by code alone. */
export interface WaLinkStore {
  findByGeneration(workspaceId: string, generationId: string): Promise<WaLink | null>;
  /** Not scoped: the public `/w/<code>` route has no workspace. Codes are unique across workspaces. */
  findByCode(code: string): Promise<WaLink | null>;
  /** Throws DuplicateWaLinkError when the code or the post's link already exists. */
  create(data: WaLinkCreate): Promise<WaLink>;
  /** Adds one tap, atomically. */
  recordClick(code: string, at: Date): Promise<void>;
  /** Newest first. */
  list(workspaceId: string, limit?: number): Promise<WaLink[]>;
}
