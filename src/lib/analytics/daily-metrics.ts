/**
 * Turns what a publishing provider reports about an account, platform by platform, into the
 * `DailyMetric` rows the dashboard reads (one per workspace per day). Pure: no I/O.
 *
 * `DailyMetric` has no platform column, so a day's row is the total across the workspace's
 * platforms (followers are added up too). Re-running over the same days gives the same rows, which
 * is what lets the sync upsert them every few hours and lets a backfill be repeated safely.
 */
import type { AccountDay } from "@/lib/publish/types";
import type { DailyMetric } from "@/lib/types";

/** Account insights are only kept by the platforms for about this long, so no snapshot reaches further back. */
export const SNAPSHOT_MAX_DAYS = 90;
const DAY_MS = 24 * 3600_000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` (UTC) of a moment. */
export const utcDate = (d: Date) => d.toISOString().slice(0, 10);

/** The earliest date a snapshot may carry when today is `today` and at most `maxDays` days (today included) are kept. */
export function earliestSnapshotDate(today: string, maxDays = SNAPSHOT_MAX_DAYS): string {
  return utcDate(new Date(Date.parse(`${today}T00:00:00Z`) - (maxDays - 1) * DAY_MS));
}

interface Total {
  reach: number | null;
  impressions: number | null;
  engagement: number | null;
  followers: number | null;
  profileVisits: number | null;
}
const add = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : a + b);

/**
 * Builds the rows to write. `perPlatform` is one list of days per platform (as returned by the
 * provider); `existing` is what is already stored, used to carry followers over for a day that has
 * none and to recompute each written day's `followerDelta` against the day before it. Days outside
 * `[today - maxDays + 1, today]` and days with no numbers at all are dropped, so a backfill is capped
 * to what the provider returned and never invents history. `postCounts` maps a date to the number of
 * posts published that day. Also returns the neighbour of a written day when its delta changes.
 */
export function buildDailyMetrics(input: { perPlatform: AccountDay[][]; existing: DailyMetric[]; postCounts?: Map<string, number>; today: string; maxDays?: number }): DailyMetric[] {
  const { perPlatform, existing, today } = input;
  const earliest = earliestSnapshotDate(today, input.maxDays);
  const totals = new Map<string, Total>();
  for (const list of perPlatform) {
    for (const d of list) {
      if (!DATE.test(d.date) || d.date > today || d.date < earliest) continue;
      const t = totals.get(d.date) ?? { reach: null, impressions: null, engagement: null, followers: null, profileVisits: null };
      t.reach = add(t.reach, d.reach);
      t.impressions = add(t.impressions, d.impressions);
      t.engagement = add(t.engagement, d.engagement);
      t.followers = add(t.followers, d.followers);
      t.profileVisits = add(t.profileVisits, d.profileVisits);
      totals.set(d.date, t);
    }
  }

  const stored = [...existing].sort((a, b) => (a.date < b.date ? -1 : 1));
  const followersBefore = (date: string) => [...stored].reverse().find((m) => m.date <= date)?.followers ?? 0;
  const fresh = new Map<string, DailyMetric>();
  for (const [date, t] of totals) {
    if (Object.values(t).every((v) => v == null)) continue;
    const reach = Math.max(0, Math.round(t.reach ?? 0));
    fresh.set(date, {
      date,
      reach,
      impressions: Math.max(0, Math.round(t.impressions ?? reach)),
      engagement: Math.max(0, Math.round(t.engagement ?? 0)),
      followers: Math.max(0, Math.round(t.followers ?? followersBefore(date))),
      followerDelta: 0,
      posts: input.postCounts?.get(date) ?? 0,
      profileVisits: Math.max(0, Math.round(t.profileVisits ?? 0)),
    });
  }

  // Each written day's follower change is against the day before it, whether that one is new or already stored.
  const all = new Map(stored.map((m) => [m.date, m]));
  for (const [date, row] of fresh) all.set(date, row);
  const days = [...all.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  const out: DailyMetric[] = [];
  days.forEach((row, i) => {
    const prev = days[i - 1];
    const isFresh = fresh.has(row.date);
    if (!isFresh && !(prev && fresh.has(prev.date))) return;
    out.push({ ...row, followerDelta: prev ? row.followers - prev.followers : isFresh ? 0 : row.followerDelta });
  });
  return out;
}
