import { anonymize, type WorkspaceUsage } from "./report";

export interface UsageQuery {
  /** The report is computed as of the end of this day, India time (default: now). */
  asOf: Date;
  /** The `asof` text as typed, for the form. */
  asOfText: string;
  /** Replace names and emails with "Partner A, B, ..." for screenshots. */
  anon: boolean;
  /** Include the demo workspace and team-owned test workspaces. */
  all: boolean;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Reads `?asof=YYYY-MM-DD&anon=1&all=1`. A bad or future date falls back to now. */
export function parseUsageQuery(params: Record<string, string | string[] | undefined>, now: Date = new Date()): UsageQuery {
  const text = first(params.asof).trim();
  let asOf = now;
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const end = new Date(`${text}T23:59:59+05:30`);
    if (!Number.isNaN(end.getTime()) && end.getTime() < now.getTime()) asOf = end;
  }
  return { asOf, asOfText: asOf === now ? "" : text, anon: first(params.anon) === "1", all: first(params.all) === "1" };
}

/** Partners only unless `all`, then anonymised when asked. */
export function shapeUsage(report: WorkspaceUsage[], q: Pick<UsageQuery, "anon" | "all">): WorkspaceUsage[] {
  const shown = q.all ? report : report.filter((w) => !w.internal);
  return q.anon ? anonymize(shown) : shown;
}
