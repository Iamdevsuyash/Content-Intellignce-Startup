import "server-only";
import { DEMO_WORKSPACE_ID, getRepository } from "@/lib/data";
import { MemoryWaLinkStore } from "./memory-store";
import type { WaLinkStore } from "./store";

export type { WaLinkStore } from "./store";
export type { WaLink } from "./types";

const g = globalThis as unknown as { __sitareWaLinkMemory?: MemoryWaLinkStore };

/**
 * The store: PostgreSQL when the main repository is, else in-process (demo, no database). Pass the
 * workspace when there is one; the public link has none and gets the database whenever there is one.
 */
export async function getWaLinkStore(workspaceId?: string): Promise<WaLinkStore> {
  const repo = await getRepository();
  if (repo.kind === "prisma" && workspaceId !== DEMO_WORKSPACE_ID) {
    const { getPrismaClient } = await import("@/lib/data/prisma-client");
    const { PrismaWaLinkStore } = await import("./prisma-store");
    return new PrismaWaLinkStore(getPrismaClient());
  }
  return (g.__sitareWaLinkMemory ??= new MemoryWaLinkStore());
}

/** The business's number for the chat: its WhatsApp number, or else its phone. */
export async function businessWhatsApp(workspaceId: string): Promise<string | null> {
  const workspace = await (await getRepository()).getWorkspace(workspaceId);
  if (!workspace) return null;
  const { whatsapp, phone } = workspace.details.contact;
  return whatsapp.trim() || phone.trim() || null;
}

/** Absolute base URL for links people tap outside the app. */
export function publicOrigin(req: Request): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") || new URL(req.url).origin;
}
