"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatInr } from "@/lib/billing/rules";
import { ADMIN_RECORD_METHODS, METHOD_LABEL, type AdminRecordMethod } from "@/lib/billing/types";
import { PLAN_IDS, PLANS, type PlanId } from "@/lib/plans";

const today = () => new Date().toLocaleDateString("en-CA");
const select = "border-input bg-background h-9 w-full rounded-md border px-2 text-sm";

/**
 * A billing admin records money that arrived outside the owner's QR flow (UPI to the admin, bank transfer,
 * cash). It is saved already approved and starts or renews the plan, so it asks to confirm first.
 */
export function RecordPaymentForm({ workspaces, gstPercent }: { workspaces: { id: string; name: string; plan: string }[]; gstPercent: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<PlanId>("starter");
  const [months, setMonths] = useState(1);
  const [method, setMethod] = useState<AdminRecordMethod>("upi_direct");
  const priceFor = (p: PlanId, m: number) => Math.round(PLANS[p].priceInr * m * (1 + gstPercent / 100));
  const [amount, setAmount] = useState(() => String(priceFor("starter", 1)));
  const [amountTouched, setAmountTouched] = useState(false);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ws = workspaces.find((w) => w.id === f.get("workspaceId"));
    const body = {
      workspaceId: String(f.get("workspaceId") ?? ""),
      plan,
      months,
      method,
      amountInr: Number(amount),
      reference: String(f.get("reference") ?? ""),
      payerName: String(f.get("payerName") ?? ""),
      paidOn: String(f.get("paidOn") ?? ""),
      note: String(f.get("note") ?? ""),
    };
    const sure = window.confirm(
      `Record ${formatInr(body.amountInr * 100)} received from ${body.payerName} for ${ws?.name ?? "this business"}: ${PLANS[plan].name} for ${months} ${months === 1 ? "month" : "months"}?\n\nIt is approved at once and the plan starts or renews. Only record money that has actually arrived. This cannot be undone here.`,
    );
    if (!sure) return;
    setBusy(true);
    try {
      const res = await fetch("/api/billing/admin/record", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not record the payment");
      toast.success("Recorded: the plan is on");
      (e.target as HTMLFormElement).reset();
      setAmountTouched(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the payment");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="space-y-1 lg:col-span-2">
        <Label htmlFor="rec-ws">Business</Label>
        <select id="rec-ws" name="workspaceId" required defaultValue="" className={select}>
          <option value="" disabled>
            Choose…
          </option>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} · now {PLANS[w.plan as PlanId]?.name ?? w.plan}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="rec-plan">Plan bought</Label>
        <select
          id="rec-plan"
          value={plan}
          className={select}
          onChange={(e) => {
            const p = e.target.value as PlanId;
            setPlan(p);
            if (!amountTouched) setAmount(String(priceFor(p, months)));
          }}
        >
          {PLAN_IDS.map((id) => (
            <option key={id} value={id}>
              {PLANS[id].name} · ₹{PLANS[id].priceInr.toLocaleString("en-IN")}/month
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="rec-months">Months paid for</Label>
        <Input
          id="rec-months"
          type="number"
          min={1}
          max={12}
          value={months}
          onChange={(e) => {
            const m = Math.max(1, Math.min(12, Number(e.target.value) || 1));
            setMonths(m);
            if (!amountTouched) setAmount(String(priceFor(plan, m)));
          }}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="rec-method">How it was paid</Label>
        <select id="rec-method" value={method} className={select} onChange={(e) => setMethod(e.target.value as AdminRecordMethod)}>
          {ADMIN_RECORD_METHODS.map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="rec-amount">Amount received (₹)</Label>
        <Input
          id="rec-amount"
          type="number"
          min={1}
          step={1}
          required
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setAmountTouched(true);
          }}
        />
        <p className="text-muted-foreground text-xs">List price is ₹{priceFor(plan, months).toLocaleString("en-IN")}. Type what actually arrived.</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="rec-ref">{method === "upi_direct" ? "UTR (12 digits)" : "Bank reference or receipt no."}</Label>
        <Input id="rec-ref" name="reference" required maxLength={40} autoComplete="off" placeholder={method === "upi_direct" ? "412345678901" : "e.g. NEFT ref or receipt 014"} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="rec-payer">Paid by</Label>
        <Input id="rec-payer" name="payerName" required maxLength={80} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="rec-date">Money arrived on</Label>
        <Input id="rec-date" name="paidOn" type="date" required defaultValue={today()} max={today()} />
      </div>
      <div className="space-y-1 lg:col-span-3">
        <Label htmlFor="rec-note">Note (optional)</Label>
        <Input id="rec-note" name="note" maxLength={500} placeholder="e.g. paid at the clinic, screenshot saved" />
      </div>
      <div className="flex items-end">
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" />} Record payment
        </Button>
      </div>
    </form>
  );
}
