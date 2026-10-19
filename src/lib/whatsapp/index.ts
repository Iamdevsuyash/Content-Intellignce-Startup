import "server-only";
import { DEMO_WORKSPACE_ID, getRepository } from "@/lib/data";
import { MemoryWaStore } from "./memory-store";
import type { WaStore } from "./store";

export { DuplicateContactError, PhoneNumberInUseError, type WaStore } from "./store";

const globalForWa = globalThis as unknown as { __sitareWaMemory?: MemoryWaStore };

/**
 * The store for a workspace. The demo workspace and database-less runs use an in-process store;
 * otherwise PostgreSQL through the shared Prisma client. The choice follows the main repository so both agree.
 */
export async function getWaStore(workspaceId: string): Promise<WaStore> {
  const repo = await getRepository();
  if (repo.kind === "prisma" && workspaceId !== DEMO_WORKSPACE_ID) {
    const { getPrismaClient } = await import("@/lib/data/prisma-client");
    const { PrismaWaStore } = await import("./prisma-store");
    return new PrismaWaStore(getPrismaClient());
  }
  return (globalForWa.__sitareWaMemory ??= new MemoryWaStore());
}

/**
 * The store for callers with no workspace (the webhook and cron). They look rows up by provider ids and
 * claim due work across tenants; every write after that is still scoped to the row's own workspace.
 */
export async function getWaStoreForSystem(): Promise<WaStore> {
  const repo = await getRepository();
  if (repo.kind === "prisma") {
    const { getPrismaClient } = await import("@/lib/data/prisma-client");
    const { PrismaWaStore } = await import("./prisma-store");
    return new PrismaWaStore(getPrismaClient());
  }
  return (globalForWa.__sitareWaMemory ??= new MemoryWaStore());
}
