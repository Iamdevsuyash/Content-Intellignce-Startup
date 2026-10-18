/**
 * Loads the bundled festival calendar (data/local-events/<year>.json) into the LocalEvent table so
 * it can be edited and extended without a deploy. Safe to re-run: rows are upserted by id.
 *
 *   npm run trends:seed-events
 *
 * Without DATABASE_URL it only validates the bundled files (the app reads them directly anyway).
 */
import "dotenv/config";
import { getRepository } from "../src/lib/data";
import { BUNDLED_EVENTS, eventEndMs, eventStartMs } from "../src/lib/trends/events";
import type { LocalEvent } from "../src/lib/types";

export function validateEvents(events: LocalEvent[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const e of events) {
    if (ids.has(e.id)) problems.push(`${e.id}: duplicate id`);
    ids.add(e.id);
    if (!(eventStartMs(e) <= eventEndMs(e))) problems.push(`${e.id}: endDate before startDate`);
    if (!Number.isFinite(eventStartMs(e))) problems.push(`${e.id}: bad startDate ${e.startDate}`);
    if (e.peakDays >= e.leadDays) problems.push(`${e.id}: peakDays must be below leadDays`);
    if (e.year !== Number(e.startDate.slice(0, 4))) problems.push(`${e.id}: year does not match startDate`);
  }
  return problems;
}

async function main() {
  const problems = validateEvents(BUNDLED_EVENTS);
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  const repo = await getRepository();
  if (repo.kind !== "prisma") {
    console.log(`Validated ${BUNDLED_EVENTS.length} bundled events. No database configured, nothing to seed.`);
    return;
  }
  await repo.saveLocalEvents(BUNDLED_EVENTS);
  console.log(`Seeded ${BUNDLED_EVENTS.length} events into LocalEvent.`);
}

if (process.argv[1]?.includes("seed-local-events")) main().catch((e) => (console.error(e), process.exit(1)));
