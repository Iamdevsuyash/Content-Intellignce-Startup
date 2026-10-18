import type { Metadata } from "next";
import { PlanPicker } from "@/components/settings/plan-picker";
import { PageHeader } from "@/components/shared/page-header";
import { requireWorkspace } from "@/lib/auth/session";
import { FEATURES, normalizePlan, PLAN_IDS, PLANS, planFeatures, segmentOf, type FeatureKey } from "@/lib/plans";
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
  const canChange = ctx.mode === "demo" || ctx.role === "OWNER";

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
      <PlanPicker plans={plans} current={normalizePlan(workspace.plan)} highlight={highlight} canChange={canChange} />
    </>
  );
}
