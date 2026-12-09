import "server-only";
import { DEMO_WORKSPACE_ID, getRepository } from "@/lib/data";
import { MemoryBillingStore } from "./memory-store";
import type { BillingStore } from "./store";

export { DuplicateReferenceError, type BillingStore } from "./store";

const g = globalThis as unknown as { __sitareBillingMemory?: MemoryBillingStore };

async function prismaStore(): Promise<BillingStore> {
  const { getPrismaClient } = await import("@/lib/data/prisma-client");
  const { PrismaBillingStore } = await import("./prisma-store");
  return new PrismaBillingStore(getPrismaClient());
}

/** The store for a workspace: PostgreSQL when the main repository is, else in-process (demo, no database). */
export async function getBillingStore(workspaceId: string): Promise<BillingStore> {
  const repo = await getRepository();
  if (repo.kind === "prisma" && workspaceId !== DEMO_WORKSPACE_ID) return prismaStore();
  return (g.__sitareBillingMemory ??= new MemoryBillingStore());
}

/** The store for callers that work across workspaces: billing admins and the expiry cron. */
export async function getBillingStoreForSystem(): Promise<BillingStore> {
  const repo = await getRepository();
  if (repo.kind === "prisma") return prismaStore();
  return (g.__sitareBillingMemory ??= new MemoryBillingStore());
}
