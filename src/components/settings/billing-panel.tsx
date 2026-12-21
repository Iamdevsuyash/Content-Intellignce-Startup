"use client";

import { Loader2, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatInr } from "@/lib/billing/rules";
import type { BillingOverview } from "@/lib/billing/server";
import type { Payment } from "@/lib/billing/types";
import type { PlanId } from "@/lib/plans";
import { cn } from "@/lib/utils";

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "");
const today = () => new Date().toLocaleDateString("en-CA");

const STATUS_TEXT: Record<Payment["status"], string> = { pending: "Waiting for confirmation", approved: "Confirmed", rejected: "Not confirmed" };

/** Pay for a plan by UPI QR and see past payments. `canPay` is false for demo visitors and non-owners. */
export function BillingPanel({ data, planNames, initialPlan, canPay }: { data: BillingOverview; planNames: Record<PlanId, string>; initialPlan: PlanId; canPay: boolean }) {
  const router = useRouter();
  const [plan, setPlan] = useState<PlanId>(initialPlan);
  const [months, setMonths] = useState(1);
  const [busy, setBusy] = useState(false);

  const { subscription: sub, payments, payTo } = data;
  const price = data.prices.find((p) => p.plan === plan)!;
  const option = price.options.find((o) => o.months === months) ?? price.options[0];
  const pending = payments.find((p) => p.status === "pending");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("plan", plan);
    form.set("months", String(months));
    setBusy(true);
    try {
      const res = await fetch("/api/billing/payments", { method: "POST", body: form });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not send the payment details");
      toast.success("Thanks! We'll confirm your payment shortly.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send the payment details");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="gap-2 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">Subscription</span>
          {sub.status === "active" && <Badge>Active</Badge>}
          {sub.status === "grace" && <Badge variant="destructive">Payment due</Badge>}
          {sub.status === "lapsed" && <Badge variant="secondary">Ended</Badge>}
          {sub.status === "none" && <Badge variant="secondary">Not paid yet</Badge>}
        </div>
        <p className="text-muted-foreground text-sm">
          {sub.status === "none" && "Pay for a plan below. It starts as soon as we confirm your payment."}
          {sub.status === "active" && `${planNames[sub.plan!]} is paid until ${day(sub.periodEnd)}${sub.renewalDue ? ". Pay for the next month to keep it running." : "."}`}
          {sub.status === "grace" && `${planNames[sub.plan!]} ended on ${day(sub.periodEnd)}. Pay within ${payTo.graceDays} days of that to keep it.`}
          {sub.status === "lapsed" && `${planNames[sub.plan!]} ended on ${day(sub.periodEnd)}. Pay again to turn it back on.`}
        </p>
      </Card>

      {!payTo.ready ? (
        <Alert><AlertDescription>Online payment isn&apos;t set up yet. Please contact us to change your plan.</AlertDescription></Alert>
      ) : pending ? (
        <Alert>
          <AlertDescription>
            Your payment of {formatInr(pending.amountPaise)} for {planNames[pending.plan]} (UTR {pending.reference}) is waiting for confirmation. This usually takes less than a day.
          </AlertDescription>
        </Alert>
      ) : canPay ? (
        <Card className="gap-4 p-5">
          <span className="font-semibold">Pay by UPI</span>
          <div className="flex flex-wrap gap-2">
            {data.prices.map((p) => (
              <Button key={p.plan} type="button" size="sm" variant={p.plan === plan ? "default" : "outline"} onClick={() => setPlan(p.plan)}>
                {planNames[p.plan]}
              </Button>
            ))}
            <span className="w-2" />
            {price.options.map((o) => (
              <Button key={o.months} type="button" size="sm" variant={o.months === months ? "default" : "outline"} onClick={() => setMonths(o.months)}>
                {o.months === 1 ? "1 month" : `${o.months} months`}
              </Button>
            ))}
          </div>

          <div className="grid gap-6 md:grid-cols-[auto_1fr]">
            <div className="flex flex-col items-center gap-2">
              {payTo.qrImage && (
                // eslint-disable-next-line @next/next/no-img-element -- a fixed image from config; next/image needs remote hosts configured
                <img src={payTo.qrImage} alt={`UPI QR code to pay ${payTo.payeeName}`} className="size-56 rounded-md border bg-white object-contain p-2" />
              )}
              <span className="text-2xl font-semibold">{formatInr(option.amountPaise)}</span>
              <span className="text-muted-foreground text-xs">{payTo.gstPercent ? `incl. ${payTo.gstPercent}% GST` : "Pay exactly this amount"}</span>
              {payTo.upiId && <span className="text-sm">UPI id: <span className="font-mono">{payTo.upiId}</span></span>}
              {option.upiLink && (
                <Button asChild size="sm" variant="outline" className="md:hidden">
                  <a href={option.upiLink}>
                    <Smartphone className="size-4" /> Pay with a UPI app
                  </a>
                </Button>
              )}
              <span className="text-muted-foreground max-w-56 text-center text-xs">Add the note &ldquo;{price.note}&rdquo; if your app allows it.</span>
            </div>

            <form className="space-y-3" onSubmit={submit}>
              <p className="text-muted-foreground text-sm">After paying, enter the details from your payment app so we can confirm it.</p>
              <div className="space-y-1">
                <Label htmlFor="reference">UTR / UPI reference number (12 digits)</Label>
                <Input id="reference" name="reference" inputMode="numeric" autoComplete="off" required placeholder="412345678901" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="payerName">Paid by (name on the account)</Label>
                <Input id="payerName" name="payerName" required maxLength={80} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="payerVpa">Your UPI id (optional)</Label>
                <Input id="payerVpa" name="payerVpa" placeholder="name@bank" autoComplete="off" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="paidOn">Date paid</Label>
                <Input id="paidOn" name="paidOn" type="date" required defaultValue={today()} max={today()} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="proof">Payment screenshot (optional)</Label>
                <Input id="proof" name="proof" type="file" accept="image/png,image/jpeg,image/webp" />
              </div>
              <Button type="submit" disabled={busy}>
                {busy && <Loader2 className="size-4 animate-spin" />} I&apos;ve paid {formatInr(option.amountPaise)}
              </Button>
            </form>
          </div>
        </Card>
      ) : (
        <Alert><AlertDescription>Only the workspace owner, signed in, can pay for the plan.</AlertDescription></Alert>
      )}

      {payments.length > 0 && (
        <Card className="gap-2 p-5">
          <span className="font-semibold">Payments</span>
          <ul className="divide-y text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {day(p.paidOn)} · {planNames[p.plan]} · {p.months === 1 ? "1 month" : `${p.months} months`} · {formatInr(p.amountPaise)}
                  <span className="text-muted-foreground block text-xs">
                    UTR {p.reference}
                    {p.status === "approved" && p.periodEnd && ` · covers ${day(p.periodStart)} to ${day(p.periodEnd)}`}
                    {p.status === "rejected" && p.reviewNote && ` · ${p.reviewNote}`}
                  </span>
                </span>
                <Badge variant={p.status === "approved" ? "default" : p.status === "rejected" ? "destructive" : "secondary"} className={cn(p.status === "pending" && "animate-pulse")}>
                  {STATUS_TEXT[p.status]}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
