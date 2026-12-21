import { anonymize, type WorkspaceUsage } from "./report";

export interface UsageQuery {
  /** The report is computed as of the end of this day, India time (default: now). */
  asOf: Date;
  /** The `asof` text as typed, for the form. */
  asOfText: string;
  /** Replace names and emails with "Partner A, B, ..." for screenshots. */
  anon: boolean;
  /** Keep names, cities and all figures but drop the owner emails (for screenshots). */
  noEmail: boolean;
  /** Include the demo workspace and team-owned test workspaces. */
  all: boolean;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads `?asof=YYYY-MM-DD&anon=1&noemail=1&all=1`. A bad or future date falls back to now. */
export function parseUsageQuery(params: Record<string, string | string[] | undefined>, now: Date = new Date()): UsageQuery {
  const text = first(params.asof).trim();
  let asOf = now;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const end = new Date(`${text}T23:59:59+05:30`);
    if (!Number.isNaN(end.getTime()) && end.getTime() < now.getTime()) asOf = end;
  }
  return { asOf, asOfText: asOf === now ? "" : text, anon: first(params.anon) === "1", noEmail: first(params.noemail) === "1", all: first(params.all) === "1" };
}

/** Partners only unless `all`, then anonymised (`anon`) or just stripped of owner emails (`noEmail`) when asked. */
export function shapeUsage(report: WorkspaceUsage[], q: Pick<UsageQuery, "anon" | "all"> & { noEmail?: boolean }): WorkspaceUsage[] {
  const shown = q.all ? report : report.filter((w) => !w.internal);
  if (q.anon) return anonymize(shown);
  return q.noEmail ? shown.map((w) => ({ ...w, ownerEmail: null })) : shown;
}
