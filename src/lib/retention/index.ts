import "server-only";
import { DEMO_WORKSPACE_ID, getRepository } from "@/lib/data";
import { seedDemoContacts } from "./demo";
import { MemoryRetentionStore } from "./memory-store";
import type { RetentionStore } from "./store";

export { DuplicateContactError, type RetentionStore } from "./store";

const globalForRetention = globalThis as unknown as { __sitareRetentionMemory?: MemoryRetentionStore; __sitareRetentionDemo?: Promise<void> };

/**
 * The store for a workspace. The demo workspace and database-less runs use an in-process store
 * (the demo is seeded with sample patients); otherwise PostgreSQL through the shared Prisma client.
 * The choice follows the main repository so both always agree.
 */
export async function getRetentionStore(workspaceId: string, timeZone = "Asia/Kolkata"): Promise<RetentionStore> {
  const repo = await getRepository();
  if (repo.kind === "prisma" && workspaceId !== DEMO_WORKSPACE_ID) {
    const { getPrismaClient } = await import("@/lib/data/prisma-client");
    const { PrismaRetentionStore } = await import("./prisma-store");
    return new PrismaRetentionStore(getPrismaClient());
  }
  const memory = (globalForRetention.__sitareRetentionMemory ??= new MemoryRetentionStore());
  if (workspaceId === DEMO_WORKSPACE_ID) {
    globalForRetention.__sitareRetentionDemo ??= seedDemoContacts(memory, DEMO_WORKSPACE_ID, timeZone);
    await globalForRetention.__sitareRetentionDemo;
  }
  return memory;
}
