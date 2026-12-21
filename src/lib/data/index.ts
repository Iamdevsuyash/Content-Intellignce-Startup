import "server-only";
import { StaticRepository } from "./static-repository";
import type { Repository } from "./repository";

export { DEMO_WORKSPACE_ID } from "@/lib/demo/seed";
export type { Repository } from "./repository";

/*
 * Cached on globalThis: Next.js bundles route handlers and server components separately, so a
 * module-level variable would give each its own in-memory dataset (e.g. a plan switched through
 * the API would not show on pages in demo mode).
 */
const g = globalThis as unknown as { __sitareRepo?: Repository | null; __sitarePrismaFailed?: boolean };

/**
 * Returns the active repository. Uses PostgreSQL via Prisma when DATABASE_URL is set and the
 * client is generated; otherwise the in-memory demo dataset. The choice is cached per process.
 *
 * In development an unreachable database falls back to the in-memory dataset so the app still
 * runs. In production it does not: the request fails and the next one tries again. Falling back
 * there would serve every signed-in business the demo data and keep their writes (posts,
 * contacts, payments) only in memory, lost on the next restart, until the process was replaced.
 */
export async function getRepository(): Promise<Repository> {
  if (g.__sitareRepo) return g.__sitareRepo;
  if (process.env.DATABASE_URL && !g.__sitarePrismaFailed && process.env.SITARE_FORCE_STATIC !== "true") {
    try {
      const { getPrismaClient } = await import("./prisma-client");
      const { PrismaRepository } = await import("./prisma-repository");
      const client = getPrismaClient();
      // Fast connectivity check
      await client.$queryRaw`SELECT 1`;
      g.__sitareRepo = new PrismaRepository(client);
      return g.__sitareRepo;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      if (process.env.NODE_ENV === "production") {
        console.error("[sitare/data] Database unreachable; failing this request, the next one retries:", reason);
        throw new Error("The database is unavailable. Please try again in a moment.");
      }
      g.__sitarePrismaFailed = true;
      console.warn("[sitare/data] DATABASE_URL set but Prisma unavailable, using demo dataset:", reason);
    }
  }
  g.__sitareRepo = new StaticRepository();
  return g.__sitareRepo;
}
