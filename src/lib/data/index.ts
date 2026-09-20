import "server-only";
import { StaticRepository } from "./static-repository";
import type { Repository } from "./repository";

export { DEMO_WORKSPACE_ID } from "@/lib/demo/seed";
export type { Repository } from "./repository";

let repo: Repository | null = null;
let prismaFailed = false;

/**
 * Returns the active repository. Uses PostgreSQL via Prisma when DATABASE_URL is set and the
 * client is generated; otherwise the in-memory demo dataset. The choice is cached per process.
 */
export async function getRepository(): Promise<Repository> {
  if (repo) return repo;
  if (process.env.DATABASE_URL && !prismaFailed && process.env.SITARE_FORCE_STATIC !== "true") {
    try {
      const { getPrismaClient } = await import("./prisma-client");
      const { PrismaRepository } = await import("./prisma-repository");
      const client = getPrismaClient();
      // Fast connectivity check
      await client.$queryRaw`SELECT 1`;
      repo = new PrismaRepository(client);
      return repo;
    } catch (err) {
      prismaFailed = true;
      console.warn("[sitare/data] DATABASE_URL set but Prisma unavailable, using demo dataset:", err instanceof Error ? err.message : err);
    }
  }
  repo = new StaticRepository();
  return repo;
}
