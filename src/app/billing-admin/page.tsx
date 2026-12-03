import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PaymentReview } from "@/components/settings/payment-review";
import { getRepository } from "@/lib/data";
import { billingConfig } from "@/lib/billing/config";
import { billingDeps, billingEnabled, getBillingAdmin } from "@/lib/billing/server";
import { toPublicPayment } from "@/lib/billing/service";
import { PLAN_IDS, PLANS, type PlanId } from "@/lib/plans";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payments to confirm", robots: { index: false, follow: false } };

/** Billing admins: check each pending UPI payment against the bank statement, then approve or reject it. */
export default async function BillingAdminPage() {
  if (!billingEnabled() || !(await getBillingAdmin())) notFound();
  const { store } = await billingDeps();
  const repo = await getRepository();
  const [pending, approved, rejected] = await Promise.all([
    store.listPaymentsByStatus("pending", 200),
    store.listPaymentsByStatus("approved", 30),
    store.listPaymentsByStatus("rejected", 30),
  ]);
  const names = new Map<string, string>();
  for (const id of new Set([...pending, ...approved, ...rejected].map((p) => p.workspaceId))) names.set(id, (await repo.getWorkspace(id))?.name ?? "(deleted)");
  const rows = (list: typeof pending) => list.map((p) => ({ ...toPublicPayment(p), workspaceName: names.get(p.workspaceId) ?? "" }));
  const cfg = billingConfig();

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Payments to confirm</h1>
        <p className="text-muted-foreground text-sm">
          Find each UTR in the statement of {cfg.upiId || "the receiving account"} and check the amount before approving. Approving starts or renews the
          plan straight away; rejecting shows your reason to the business.
        </p>
      </header>
      <PaymentReview
        pending={rows(pending)}
        recent={rows([...approved, ...rejected].sort((a, b) => (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? "")).slice(0, 30))}
        planNames={Object.fromEntries(PLAN_IDS.map((id) => [id, PLANS[id].name])) as Record<PlanId, string>}
      />
    </main>
  );
}
