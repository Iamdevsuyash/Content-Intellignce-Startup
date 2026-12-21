import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getUsageAdmin } from "@/lib/usage/access";
import { loadUsageReport } from "@/lib/usage/load";
import { parseUsageQuery, shapeUsage } from "@/lib/usage/query";
import { RUBRIC_WEEKS_NEEDED, RUBRIC_WINDOW_WEEKS, USAGE_WEEKS } from "@/lib/usage/report";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Partner usage", robots: { index: false, follow: false } };

const date = (iso: string | null) => (iso ? iso.slice(0, 10) : "never");

export default async function UsagePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (!(await getUsageAdmin())) notFound();
  const q = parseUsageQuery(await searchParams);
  const report = await loadUsageReport(q.asOf);
  const rows = report ? shapeUsage(report, q) : [];
  const qs = new URLSearchParams();
  if (q.asOfText) qs.set("asof", q.asOfText);
  if (q.anon) qs.set("anon", "1");
  if (q.noEmail) qs.set("noemail", "1");
  if (q.all) qs.set("all", "1");
  const link = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(qs);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const s = next.toString();
    return s ? `?${s}` : "?";
  };
  const exportHref = `/api/usage/export${qs.toString() ? `?${qs}` : ""}`;

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Partner usage</h1>
        <p className="text-sm text-muted-foreground">
          As of {q.asOf.toISOString().slice(0, 16).replace("T", " ")} UTC. Read-only. &ldquo;Active&rdquo; means the business created something
          (a post, a photo, a customer, a follow-up, a campaign); sign-ins and page views are not recorded here.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <a className="rounded-md border px-3 py-1.5 hover:bg-muted" href={link({ anon: q.anon ? null : "1" })}>
          {q.anon ? "Show names" : "Hide names and emails (for screenshots)"}
        </a>
        {q.anon ? null : (
          <a className="rounded-md border px-3 py-1.5 hover:bg-muted" href={link({ noemail: q.noEmail ? null : "1" })}>
            {q.noEmail ? "Show emails" : "Hide emails only"}
          </a>
        )}
        <a className="rounded-md border px-3 py-1.5 hover:bg-muted" href={link({ all: q.all ? null : "1" })}>
          {q.all ? "Partners only" : "Include demo and team accounts"}
        </a>
        <a className="rounded-md border px-3 py-1.5 hover:bg-muted" href={exportHref}>
          Download CSV
        </a>
        <form className="ml-auto flex items-center gap-2" method="get">
          {q.anon ? <input type="hidden" name="anon" value="1" /> : null}
          {q.noEmail ? <input type="hidden" name="noemail" value="1" /> : null}
          {q.all ? <input type="hidden" name="all" value="1" /> : null}
          <label htmlFor="asof" className="text-muted-foreground">
            As of end of day
          </label>
          <input id="asof" name="asof" type="date" defaultValue={q.asOfText} max={new Date().toISOString().slice(0, 10)} className="rounded-md border bg-background px-2 py-1" />
          <button type="submit" className="rounded-md border px-3 py-1.5 hover:bg-muted">
            Apply
          </button>
        </form>
      </div>

      {!report ? (
        <p className="rounded-md border p-4 text-sm">No database is configured (the app is in demo mode), so there is no usage to show.</p>
      ) : rows.length === 0 ? (
        <p className="rounded-md border p-4 text-sm">No partner workspaces yet{q.all ? "" : " (demo and team accounts are hidden)"}.</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Business</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Members</TableHead>
                <TableHead className="text-right" title="Distinct people who made a post or campaign in the last 28 days">
                  Active people
                </TableHead>
                {rows[0].weeks.map((w) => (
                  <TableHead key={w.label} className="text-right">
                    {w.label}
                  </TableHead>
                ))}
                <TableHead className="text-right">Posts</TableHead>
                <TableHead className="text-right">Photos</TableHead>
                <TableHead className="text-right">Customers</TableHead>
                <TableHead className="text-right">Follow-ups</TableHead>
                <TableHead className="text-right">Campaigns</TableHead>
                <TableHead>Last active</TableHead>
                <TableHead>
                  {RUBRIC_WEEKS_NEEDED} of last {RUBRIC_WINDOW_WEEKS} weeks
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => (
                <TableRow key={w.id}>
                  <TableCell>
                    <div className="font-medium">{w.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {[w.industry, w.location].filter(Boolean).join(" · ")}
                      {w.ownerEmail ? ` · ${w.ownerEmail}` : ""}
                    </div>
                    {w.internal ? <Badge variant="outline">demo or team</Badge> : null}
                  </TableCell>
                  <TableCell>{date(w.createdAt)}</TableCell>
                  <TableCell className="text-right">{w.members}</TableCell>
                  <TableCell className="text-right">{w.activeUsers28d}</TableCell>
                  {w.weeks.map((wk) => (
                    <TableCell key={wk.label} className="text-right">
                      {wk.total}
                    </TableCell>
                  ))}
                  <TableCell className="text-right">
                    {w.totals.postDone}
                    <span className="text-muted-foreground">/{w.totals.post}</span>
                  </TableCell>
                  <TableCell className="text-right">{w.totals.asset}</TableCell>
                  <TableCell className="text-right">{w.totals.contact}</TableCell>
                  <TableCell className="text-right">{w.totals.outreach}</TableCell>
                  <TableCell className="text-right">{w.totals.campaign}</TableCell>
                  <TableCell>{date(w.lastActiveAt)}</TableCell>
                  <TableCell>
                    <Badge variant={w.meetsRubric ? "default" : "secondary"}>
                      {w.activeWeeksOfLast3} of {RUBRIC_WINDOW_WEEKS}
                      {w.meetsRubric ? " ✓" : ""}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Week columns count every action in that {USAGE_WEEKS}-week window, oldest on the left. Posts shows finished/started (new posts only; edits are
        not counted there). Photos are uploads by the business, not generated pictures.
      </p>
    </main>
  );
}
