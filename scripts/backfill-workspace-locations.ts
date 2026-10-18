/**
 * One-time backfill: gives every existing workspace an unconfirmed `WorkspaceLocation` derived
 * from its free-text location, so city-level trends work before owners confirm their area in
 * Settings. Re-runnable: workspaces
 * that already have a location are skipped.
 *
 *   npm run trends:backfill-locations
 */
import "dotenv/config";
import { getRepository } from "../src/lib/data";
import { locationFromFreeText } from "../src/lib/trends/location/workspace-location";

async function main() {
  const repo = await getRepository();
  if (repo.kind !== "prisma") {
    console.log("No database configured: workspaces are in memory. Nothing to backfill.");
    return;
  }
  const workspaces = await repo.listAllWorkspaces();
  let created = 0;
  let skipped = 0;
  let unresolved = 0;
  for (const w of workspaces) {
    if (await repo.getWorkspaceLocation(w.id)) {
      skipped++;
      continue;
    }
    const input = locationFromFreeText(w.location);
    if (!input) {
      unresolved++;
      console.log(`  ? ${w.name}: could not place "${w.location}"`);
      continue;
    }
    await repo.saveWorkspaceLocation(w.id, input);
    created++;
  }
  console.log(`Backfill done: ${created} created, ${skipped} already had a location, ${unresolved} need a manual area.`);
}

main().catch((e) => (console.error(e), process.exit(1)));
