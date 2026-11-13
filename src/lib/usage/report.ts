/**
 * Partner usage report: pure aggregation over event counts, so it is testable without a database.
 * The loader (`load.ts`) runs one read-only SQL query and hands the rows here.
 *
 * "Week" 0 is the 7 days ending at `asOf`, week 1 the 7 days before that, and so on. Rows older than
 * four weeks arrive as week 4 and only feed the lifetime totals and "last active".
 */

export const USAGE_KINDS = ["post", "postDone", "regen", "asset", "contact", "outreach", "campaign"] as const;
export type UsageKind = (typeof USAGE_KINDS)[number];

/** Weeks shown in the table and CSV, oldest first. */
export const USAGE_WEEKS = 4;
/** The Phase 2 rule: used the product in at least this many of the last 3 weeks. */
export const RUBRIC_WEEKS_NEEDED = 2;
export const RUBRIC_WINDOW_WEEKS = 3;

export interface UsageRow {
  workspaceId: string;
  kind: string;
  /** 0 = last 7 days ... 3 = 22 to 28 days ago, 4 = older. */
  week: number;
  count: number;
  last: Date | string | null;
}

export interface UsageWorkspaceInfo {
  id: string;
  name: string;
  industry: string;
  location: string;
  createdAt: Date | string;
  ownerEmail: string | null;
  members: number;
}

export interface UsageInput {
  asOf: Date;
  workspaces: UsageWorkspaceInfo[];
  rows: UsageRow[];
  /** Distinct people who made a post or campaign in the last 28 days, per workspace. */
  activeUsers: Record<string, number>;
  /** Workspaces to flag as the public demo, never as a partner. */
  demoWorkspaceId?: string;
  /** Owner emails that belong to the team (flagged internal, so test accounts do not look like partners). */
  teamEmails?: string[];
}

export interface WeekUsage {
  /** "Last 7 days", "8 to 14 days ago", ... */
  label: string;
  /** Actions that week: every kind except postDone, which is already inside post. */
  total: number;
  byKind: Record<UsageKind, number>;
}

export interface WorkspaceUsage {
  id: string;
  name: string;
  industry: string;
  location: string;
  createdAt: string;
  ownerEmail: string | null;
  members: number;
  activeUsers28d: number;
  /** Oldest first: 22 to 28 days ago ... last 7 days. */
  weeks: WeekUsage[];
  /** Lifetime counts per kind. */
  totals: Record<UsageKind, number>;
  lastActiveAt: string | null;
  /** How many of the last 3 weeks had any activity. */
  activeWeeksOfLast3: number;
  /** True when activeWeeksOfLast3 meets the Phase 2 rule. */
  meetsRubric: boolean;
  /** The public demo workspace or a team-owned test workspace: not a design partner. */
  internal: boolean;
}

const emptyKinds = (): Record<UsageKind, number> => ({ post: 0, postDone: 0, regen: 0, asset: 0, contact: 0, outreach: 0, campaign: 0 });
const isKind = (k: string): k is UsageKind => (USAGE_KINDS as readonly string[]).includes(k);
const iso = (d: Date | string) => (d instanceof Date ? d : new Date(d)).toISOString();

export function weekLabel(weeksAgo: number): string {
  return weeksAgo === 0 ? "Last 7 days" : `${weeksAgo * 7 + 1} to ${weeksAgo * 7 + 7} days ago`;
}

/** One entry per workspace, most recently active first (never-active last). */
export function buildUsageReport(input: UsageInput): WorkspaceUsage[] {
  const team = new Set((input.teamEmails ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean));
  const byWorkspace = new Map<string, UsageRow[]>();
  for (const r of input.rows) {
    const list = byWorkspace.get(r.workspaceId) ?? [];
    list.push(r);
    byWorkspace.set(r.workspaceId, list);
  }

  const report = input.workspaces.map((w): WorkspaceUsage => {
    const weeks: WeekUsage[] = Array.from({ length: USAGE_WEEKS }, (_, i) => ({
      label: weekLabel(USAGE_WEEKS - 1 - i),
      total: 0,
      byKind: emptyKinds(),
    }));
    const totals = emptyKinds();
    let lastMs = -Infinity;

    for (const r of byWorkspace.get(w.id) ?? []) {
      if (!isKind(r.kind) || r.count <= 0) continue;
      totals[r.kind] += r.count;
      if (r.last) lastMs = Math.max(lastMs, new Date(r.last).getTime());
      if (r.week >= 0 && r.week < USAGE_WEEKS) {
        const slot = weeks[USAGE_WEEKS - 1 - r.week];
        slot.byKind[r.kind] += r.count;
        // postDone is a subset of post (the ones that finished), so counting it again would double the week.
        if (r.kind !== "postDone") slot.total += r.count;
      }
    }

    // The newest three weeks are the last three entries.
    const activeWeeksOfLast3 = weeks.slice(USAGE_WEEKS - RUBRIC_WINDOW_WEEKS).filter((wk) => wk.total > 0).length;
    const owner = w.ownerEmail?.trim().toLowerCase() ?? null;
    return {
      id: w.id,
      name: w.name,
      industry: w.industry,
      location: w.location,
      createdAt: iso(w.createdAt),
      ownerEmail: w.ownerEmail,
      members: w.members,
      activeUsers28d: input.activeUsers[w.id] ?? 0,
      weeks,
      totals,
      lastActiveAt: Number.isFinite(lastMs) ? new Date(lastMs).toISOString() : null,
      activeWeeksOfLast3,
      meetsRubric: activeWeeksOfLast3 >= RUBRIC_WEEKS_NEEDED,
      internal: w.id === input.demoWorkspaceId || (owner !== null && team.has(owner)),
    };
  });

  return report.sort((a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? "") || a.name.localeCompare(b.name));
}

/** "Partner A", "Partner B", ... Names and emails are dropped so a screenshot hides personal data. */
export function anonymize(report: WorkspaceUsage[]): WorkspaceUsage[] {
  return report.map((w, i) => ({ ...w, name: `Partner ${partnerLetter(i)}`, ownerEmail: null, location: "" }));
}

function partnerLetter(i: number): string {
  let s = "";
  let n = i;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** A cell that a spreadsheet would run as a formula gets a leading quote; commas, quotes and newlines are escaped. */
export function csvCell(value: string | number | boolean | null | undefined): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const USAGE_CSV_HEADER = [
  "Business",
  "Industry",
  "City",
  "Account created",
  "Members",
  "People who made content (28 days)",
  ...Array.from({ length: USAGE_WEEKS }, (_, i) => `Actions: ${weekLabel(USAGE_WEEKS - 1 - i)}`),
  "Posts and videos made",
  "Finished",
  "Edits and new versions",
  "Photos uploaded",
  "Customers added",
  "Follow-ups opened",
  "WhatsApp campaigns",
  "Last active",
  "Active weeks of last 3",
  "Meets 2-of-3 rule",
];

export function usageCsv(report: WorkspaceUsage[]): string {
  const lines = [USAGE_CSV_HEADER.map(csvCell).join(",")];
  for (const w of report) {
    lines.push(
      [
        w.name,
        w.industry,
        w.location,
        w.createdAt.slice(0, 10),
        w.members,
        w.activeUsers28d,
        ...w.weeks.map((wk) => wk.total),
        w.totals.post,
        w.totals.postDone,
        w.totals.regen,
        w.totals.asset,
        w.totals.contact,
        w.totals.outreach,
        w.totals.campaign,
        w.lastActiveAt ? w.lastActiveAt.slice(0, 10) : "",
        w.activeWeeksOfLast3,
        w.meetsRubric ? "yes" : "no",
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}
