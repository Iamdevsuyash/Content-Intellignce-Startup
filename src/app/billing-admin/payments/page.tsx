import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getRepository } from "@/lib/data";
import { billingConfig } from "@/lib/billing/config";
import { formatDay, summarizeLedger } from "@/lib/billing/ledger";
import { formatInr } from "@/lib/billing/rules";
import { billingDeps, billingEnabled, getBillingAdmin } from "@/lib/billing/server";
import { toPublicPayment } from "@/lib/billing/service";
import { METHOD_LABEL, type PaymentMethod } from "@/lib/billing/types";
import { PLANS, type PlanId } from "@/lib/plans";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "All payments", robots: { index: false, follow: false } };

const LIMIT = 2000;

/** Billing admins: every payment with totals, for reviews and reports. Read-only; decisions are on /billing-admin. */
export default async function PaymentsLedgerPage() {
  if (!billingEnabled() || !(await getBillingAdmin())) notFound();
  const { store } = await billingDeps();
  const cfg = billingConfig();
  const [records, workspaces] = await Promise.all([store.listAllPayments(LIMIT), (await getRepository()).listAllWorkspaces()]);
  const names = new Map(workspaces.map((w) => [w.id, w.name]));
  const rows = records.map((r) => ({ ...toPublicPayment(r), workspaceName: names.get(r.workspaceId) ?? "(deleted)" }));
  const s = summarizeLedger(rows, new Date(), { graceDays: cfg.graceDays, reminderDays: cfg.reminderDays });

  const tiles: [string, string, string][] = [
    ["Received (all time)", formatInr(s.receivedPaise), `${s.approvedCount} approved payments`],
    ["Received this month", formatInr(s.receivedThisMonthPaise), "by the day the money arrived"],
    ["Paying now", String(s.payingNow), s.inGrace ? `${s.inGrace} more in grace days` : "businesses whose paid period covers today"],
    ["Monthly recurring", formatInr(s.monthlyRecurringPaise), "each paying business's current payment spread over its months"],
    ["Waiting for approval", String(s.pendingCount), s.pendingCount ? formatInr(s.pendingPaise) : "nothing to confirm"],
  ];

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 p-4 sm:p-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">All payments</h1>
        <p className="text-muted-foreground text-sm">
          Every payment ever entered, newest first. Totals count approved payments only, as recorded{cfg.gstPercent ? ` (GST at ${cfg.gstPercent}% is included in amounts charged by QR)` : ""}.
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <a className="hover:bg-muted rounded-md border px-3 py-1.5" href="/api/billing/admin/export">
          Download CSV
        </a>
        <Link className="hover:bg-muted rounded-md border px-3 py-1.5" href="/billing-admin">
          ← Payments to confirm
        </Link>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {tiles.map(([label, value, hint]) => (
          <div key={label} className="rounded-lg border p-3">
            <div className="text-muted-foreground text-xs">{label}</div>
            <div className="text-2xl font-semibold">{value}</div>
            <div className="text-muted-foreground text-xs">{hint}</div>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-md border p-4 text-sm">No payments yet.</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Paid on</TableHead>
                <TableHead>Business</TableHead>
                <TableHead>Plan × months</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>How</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead>Paid by</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Period</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.paidOn.slice(0, 10)}</TableCell>
                  <TableCell className="font-medium">{p.workspaceName}</TableCell>
                  <TableCell>
                    {PLANS[p.plan as PlanId]?.name ?? p.plan} × {p.months}
                  </TableCell>
                  <TableCell className="text-right">{formatInr(p.amountPaise)}</TableCell>
                  <TableCell className="text-xs">{METHOD_LABEL[p.method as PaymentMethod] ?? p.method}</TableCell>
                  <TableCell className="font-mono text-xs">{p.reference}</TableCell>
                  <TableCell>{p.payerName}</TableCell>
                  <TableCell>
                    <Badge variant={p.status === "approved" ? "default" : p.status === "pending" ? "secondary" : "destructive"}>{p.status}</Badge>
                    {p.reviewNote ? <span className="text-muted-foreground block text-xs">{p.reviewNote}</span> : null}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{p.periodStart && p.periodEnd ? `${formatDay(p.periodStart)} → ${formatDay(p.periodEnd)}` : "–"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {records.length === LIMIT ? <p className="text-muted-foreground text-xs">Showing the latest {LIMIT}. The CSV has up to 5000.</p> : null}
    </main>
  );
}
