"use client";

import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { PlanId } from "@/lib/plans";
import { cn } from "@/lib/utils";

interface PlanCard {
  id: PlanId;
  name: string;
  priceInr: number;
  tagline: string;
  features: { key: string; label: string; pitch: string }[];
}

export function PlanPicker({ plans, current, highlight, canChange, billing = false }: { plans: PlanCard[]; current: PlanId; highlight: string | null; canChange: boolean; billing?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<PlanId | null>(null);

  const choose = async (plan: PlanId) => {
    setBusy(plan);
    try {
      const res = await fetch("/api/plan", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ plan }) });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not change plan");
      toast.success(`You're on ${plans.find((p) => p.id === plan)?.name} now`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not change plan");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {plans.map((p) => {
        const isCurrent = p.id === current;
        const unlocks = highlight && p.features.some((f) => f.key === highlight);
        const firstUnlocking = highlight && unlocks && !plans.slice(0, plans.indexOf(p)).some((q) => q.features.some((f) => f.key === highlight));
        return (
          <Card key={p.id} className={cn("gap-4 p-5", isCurrent && "border-primary", firstUnlocking && !isCurrent && "ring-primary ring-2")}>
            <div className="flex items-center justify-between">
              <span className="text-lg font-semibold">{p.name}</span>
              {isCurrent ? <Badge>Current</Badge> : firstUnlocking ? <Badge variant="secondary">Unlocks this</Badge> : null}
            </div>
            <div>
              <span className="text-3xl font-semibold">₹{p.priceInr.toLocaleString("en-IN")}</span>
              <span className="text-muted-foreground text-sm"> /month</span>
            </div>
            <p className="text-muted-foreground text-sm">{p.tagline}</p>
            <ul className="flex-1 space-y-2">
              {p.features.map((f) => (
                <li key={f.key} className={cn("flex gap-2 text-sm", f.key === highlight && "font-medium")}>
                  <Check className="text-primary mt-0.5 size-4 shrink-0" />
                  <span>
                    {f.label}
                    <span className="text-muted-foreground block text-xs font-normal">{f.pitch}</span>
                  </span>
                </li>
              ))}
            </ul>
            {canChange && !isCurrent && (
              <Button onClick={() => choose(p.id)} disabled={busy !== null} variant={firstUnlocking ? "default" : "outline"}>
                {busy === p.id && <Loader2 className="size-4 animate-spin" />} Switch to {p.name}
              </Button>
            )}
          </Card>
        );
      })}
      <p className="text-muted-foreground text-xs md:col-span-3">
        {billing
          ? "Pay for a plan by UPI below; it starts when we confirm your payment."
          : "Prices exclude GST. Online payment is not connected yet: switching here changes the plan immediately."}
      </p>
    </div>
  );
}
