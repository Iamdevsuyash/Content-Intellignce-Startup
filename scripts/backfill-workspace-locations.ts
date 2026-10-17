/**
 * One-time backfill: gives every existing workspace an unconfirmed `WorkspaceLocation` derived
 * from its free-text location, so hyper-local targeting works before owners confirm their area
 * (the Trends page shows a "Confirm your area" banner until they do). Re-runnable: workspaces
 * that already have a location are skipped.
 *
 *   npm run trends:backfill-locations
 */
import "dotenv/config";
import { getTrendStore } from "../src/lib/trend-intel/store";
import { locationFromFreeText } from "../src/lib/trend-intel/workspace-location";

async function main() {
  const store = await getTrendStore();
  if (store.kind === "memory") {
    console.log("No database configured: workspaces are in memory and are handled on first use. Nothing to backfill.");
    return;
  }
  const { getPrismaClient } = await import("../src/lib/data/prisma-client");
  const db = getPrismaClient();
  const workspaces = await db.workspace.findMany({ select: { id: true, name: true, location: true } });
  let created = 0;
  let skipped = 0;
  let unresolved = 0;
  for (const w of workspaces) {
    if (await store.getPrimaryLocation(w.id)) {
      skipped++;
      continue;
    }
    const input = locationFromFreeText(w.location);
    if (!input) {
      unresolved++;
      console.log(`  ? ${w.name}: could not place "${w.location}"`);
      continue;
    }
    await store.upsertPrimaryLocation(w.id, input);
    created++;
  }
  console.log(`Backfill done: ${created} created, ${skipped} already had a location, ${unresolved} need a manual area.`);
}

main().catch((e) => (console.error(e), process.exit(1)));
