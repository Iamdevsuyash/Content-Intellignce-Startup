import type { Metadata } from "next";
import { BillingPanel } from "@/components/settings/billing-panel";
import { PlanPicker } from "@/components/settings/plan-picker";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { loadBillingOverview } from "@/lib/billing/server";
import { FEATURES, normalizePlan, PLAN_IDS, PLANS, planFeatures, segmentOf, type FeatureKey, type PlanId } from "@/lib/plans";
import { FEATURES as MODULES } from "@/lib/features";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Plan" };

export default async function PlanPage({ searchParams }: { searchParams: Promise<{ feature?: string }> }) {
  if (!MODULES.plans) notFound();
  const ctx = await requireWorkspace();
  const workspace = ctx.workspace!;
  const segment = segmentOf(workspace.industry);
  const { feature } = await searchParams;
  const highlight = feature && feature in FEATURES ? (feature as FeatureKey) : null;
  // With billing on, a real workspace's plan changes only through a confirmed payment (src/lib/billing).
  const billing = MODULES.billing;
  const billingData = billing ? await loadBillingOverview(workspace.id) : null;
  const canChange = ctx.mode === "demo" || (!billing && ctx.role === "OWNER");

  const plans = PLAN_IDS.map((id) => ({
    ...PLANS[id],
    tagline: PLANS[id].tagline[segment],
    features: planFeatures(segment, id).map((f) => ({ key: f.key, label: f.label, pitch: f.pitch[segment] })),
  }));

  return (
    <>
      <PageHeader
        title="Plan"
        description={segment === "clinic" ? "Pick what your clinic needs. Change any time." : "Pick what your business needs. Change any time."}
      />
      <PlanPicker plans={plans} current={normalizePlan(workspace.plan)} highlight={highlight} canChange={canChange} billing={billing} />
      {billingData && (
        <div className="mt-6">
          <BillingPanel
            data={billingData}
            planNames={Object.fromEntries(PLAN_IDS.map((id) => [id, PLANS[id].name])) as Record<PlanId, string>}
            initialPlan={highlight ? PLAN_IDS.find((id) => planFeatures(segment, id).some((f) => f.key === highlight)) ?? normalizePlan(workspace.plan) : normalizePlan(workspace.plan)}
            canPay={ctx.mode === "authenticated" && ctx.role === "OWNER"}
          />
        </div>
      )}
    </>
  );
}
