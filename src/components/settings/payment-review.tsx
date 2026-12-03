"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInr } from "@/lib/billing/rules";
import type { Payment } from "@/lib/billing/types";
import type { PlanId } from "@/lib/plans";

type Row = Payment & { workspaceName: string };

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

/** The billing admin's list: approve or reject each pending payment, and see the latest decisions. */
export function PaymentReview({ pending, recent, planNames }: { pending: Row[]; recent: Row[]; planNames: Record<PlanId, string> }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const decide = async (p: Row, decision: "approve" | "reject") => {
    if (decision === "approve" && !window.confirm(`Approve ${formatInr(p.amountPaise)} from ${p.payerName} (UTR ${p.reference})? Only if it is in the bank statement.`)) return;
    setBusy(p.id);
    try {
      const res = await fetch(`/api/billing/admin/payments/${p.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ decision, note: notes[p.id] ?? "" }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not save the decision");
      toast.success(decision === "approve" ? "Approved: the plan is on" : "Rejected");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save the decision");
    } finally {
      setBusy(null);
    }
  };

  const details = (p: Row) => (
    <>
      <TableCell>
        {p.workspaceName}
        <span className="text-muted-foreground block font-mono text-xs">{p.workspaceId}</span>
      </TableCell>
      <TableCell>
        {planNames[p.plan]} × {p.months}
      </TableCell>
      <TableCell className="font-semibold">{formatInr(p.amountPaise)}</TableCell>
      <TableCell className="font-mono">{p.reference}</TableCell>
      <TableCell>
        {p.payerName}
        {p.payerVpa && <span className="text-muted-foreground block text-xs">{p.payerVpa}</span>}
      </TableCell>
      <TableCell>{day(p.paidOn)}</TableCell>
      <TableCell>
        {p.hasProof ? (
          <a className="underline" href={`/api/billing/payments/${p.id}/proof`} target="_blank" rel="noreferrer">
            View
          </a>
        ) : (
          <span className="text-muted-foreground">none</span>
        )}
      </TableCell>
    </>
  );

  const head = (
    <>
      <TableHead>Business</TableHead>
      <TableHead>Plan × months</TableHead>
      <TableHead>Amount</TableHead>
      <TableHead>UTR</TableHead>
      <TableHead>Paid by</TableHead>
      <TableHead>Paid on</TableHead>
      <TableHead>Screenshot</TableHead>
    </>
  );

  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h2 className="font-semibold">Waiting ({pending.length})</h2>
        {pending.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nothing to confirm.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {head}
                <TableHead>Decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pending.map((p) => (
                <TableRow key={p.id}>
                  {details(p)}
                  <TableCell className="min-w-64 space-y-2">
                    <Input placeholder="Reason (needed to reject)" value={notes[p.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))} />
                    <div className="flex gap-2">
                      <Button size="sm" disabled={busy !== null} onClick={() => decide(p, "approve")}>
                        {busy === p.id && <Loader2 className="size-4 animate-spin" />} Approve
                      </Button>
                      <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => decide(p, "reject")}>
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold">Recently decided</h2>
        <Table>
          <TableHeader>
            <TableRow>
              {head}
              <TableHead>Decision</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recent.map((p) => (
              <TableRow key={p.id}>
                {details(p)}
                <TableCell>
                  <Badge variant={p.status === "approved" ? "default" : "destructive"}>{p.status}</Badge>
                  <span className="text-muted-foreground block text-xs">
                    {day(p.reviewedAt)}
                    {p.status === "approved" && p.periodEnd && ` · until ${day(p.periodEnd)}`}
                    {p.reviewNote && ` · ${p.reviewNote}`}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
