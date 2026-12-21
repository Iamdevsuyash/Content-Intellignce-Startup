import { NextResponse } from "next/server";
import { getUsageAdmin } from "@/lib/usage/access";
import { loadUsageReport } from "@/lib/usage/load";
import { parseUsageQuery, shapeUsage } from "@/lib/usage/query";
import { usageCsv } from "@/lib/usage/report";

export const dynamic = "force-dynamic";

/** CSV of the partner usage report (same filters as /usage: ?asof=YYYY-MM-DD&anon=1&noemail=1&all=1). Admin only; 404 for everyone else. */
export async function GET(req: Request) {
  if (!(await getUsageAdmin())) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const q = parseUsageQuery(Object.fromEntries(new URL(req.url).searchParams));
  const report = await loadUsageReport(q.asOf);
  if (!report) return NextResponse.json({ error: "No database is configured." }, { status: 503 });
  const stamp = q.asOf.toISOString().slice(0, 10);
  return new NextResponse(usageCsv(shapeUsage(report, q)), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="sitare-usage-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
