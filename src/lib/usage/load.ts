import "server-only";
import { Prisma } from "@prisma/client";
import { DEMO_WORKSPACE_ID } from "@/lib/data";
import { getPrismaClient } from "@/lib/data/prisma-client";
import { usageAdminEmails } from "./admins";
import { buildUsageReport, type UsageRow, type WorkspaceUsage } from "./report";

const WEEK_SECONDS = 7 * 24 * 3600;

/**
 * Reads every workspace's activity from the database, read-only (SELECTs only; nothing is written).
 * It reads across tenants through the server's own database connection, so callers must have passed
 * `getUsageAdmin()`. Returns null when the app runs without a database (demo mode).
 *
 * What counts as activity (each row is a creation time):
 * - post / postDone / regen: ContentGeneration, fresh posts (no parent), those that finished, and new versions
 * - asset: photos and videos the business uploaded (not generated pictures)
 * - contact / outreach: Customer Follow-ups list entries, and messages opened from the daily list
 * - campaign: WhatsApp campaigns created
 * Nothing here records sign-ins or page views; "active" means the business created something.
 */
export async function loadUsageReport(asOf: Date = new Date()): Promise<WorkspaceUsage[] | null> {
  if (!process.env.DATABASE_URL) return null;
  const db = getPrismaClient();
  const asOfIso = asOf.toISOString();
  const since28 = new Date(asOf.getTime() - 28 * 24 * 3600 * 1000).toISOString();

  const [workspaces, rawRows, rawActive] = await Promise.all([
    db.workspace.findMany({
      where: { createdAt: { lte: asOf } },
      select: {
        id: true,
        name: true,
        industry: true,
        location: true,
        createdAt: true,
        memberships: { select: { role: true, user: { select: { email: true } } } },
      },
    }),
    db.$queryRaw<{ ws: string; kind: string; wk: number; n: number; last: Date | null }[]>(Prisma.sql`
      WITH ev AS (
        SELECT "workspaceId" AS ws, CASE WHEN "parentId" IS NULL THEN 'post' ELSE 'regen' END AS kind, "createdAt" AS at
          FROM "ContentGeneration"
        UNION ALL SELECT "workspaceId", 'postDone', "createdAt" FROM "ContentGeneration" WHERE "parentId" IS NULL AND status = 'completed'
        UNION ALL SELECT "workspaceId", 'asset', "createdAt" FROM "Asset" WHERE source = 'upload'
        UNION ALL SELECT "workspaceId", 'contact', "createdAt" FROM "RetentionContact"
        UNION ALL SELECT "workspaceId", 'outreach', "createdAt" FROM "RetentionOutreach"
        UNION ALL SELECT "workspaceId", 'campaign', "createdAt" FROM "WaCampaign"
      )
      SELECT ws, kind,
             LEAST(FLOOR(EXTRACT(EPOCH FROM (${asOfIso}::timestamp - at)) / ${Prisma.raw(String(WEEK_SECONDS))}), 4)::int AS wk,
             COUNT(*)::int AS n,
             MAX(at) AS last
        FROM ev
       WHERE at <= ${asOfIso}::timestamp
       GROUP BY ws, kind, wk`),
    db.$queryRaw<{ ws: string; n: number }[]>(Prisma.sql`
      SELECT ws, COUNT(DISTINCT uid)::int AS n
        FROM (
          SELECT "workspaceId" AS ws, "createdById" AS uid FROM "ContentGeneration"
           WHERE "createdById" IS NOT NULL AND "createdAt" >= ${since28}::timestamp AND "createdAt" <= ${asOfIso}::timestamp
          UNION ALL
          SELECT "workspaceId", "createdById" FROM "WaCampaign"
           WHERE "createdById" IS NOT NULL AND "createdAt" >= ${since28}::timestamp AND "createdAt" <= ${asOfIso}::timestamp
        ) t
       GROUP BY ws`),
  ]);

  const rows: UsageRow[] = rawRows.map((r) => ({ workspaceId: r.ws, kind: r.kind, week: Number(r.wk), count: Number(r.n), last: r.last }));
  const activeUsers = Object.fromEntries(rawActive.map((r) => [r.ws, Number(r.n)]));

  return buildUsageReport({
    asOf,
    workspaces: workspaces.map((w) => ({
      id: w.id,
      name: w.name,
      industry: w.industry,
      location: w.location,
      createdAt: w.createdAt,
      ownerEmail: w.memberships.find((m) => m.role === "OWNER")?.user.email ?? null,
      members: w.memberships.length,
    })),
    rows,
    activeUsers,
    demoWorkspaceId: DEMO_WORKSPACE_ID,
    teamEmails: usageAdminEmails(),
  });
}
