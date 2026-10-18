import { Lock } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FEATURES, hasFeature, moduleEnabled, PLANS, requiredPlan, segmentOf, type FeatureKey } from "@/lib/plans";
import type { Workspace } from "@/lib/types";

/** Renders children when the workspace's plan includes `feature`, otherwise an upgrade card; 404 while its module is off. */
export function FeatureGate({ workspace, feature, children }: { workspace: Workspace; feature: FeatureKey; children: ReactNode }) {
  if (!moduleEnabled(feature)) notFound();
  if (hasFeature(workspace, feature)) return <>{children}</>;
  const plan = requiredPlan(workspace.industry, feature);
  const def = FEATURES[feature];
  return (
    <Card className="mx-auto mt-6 max-w-lg items-center gap-4 p-8 text-center">
      <span className="bg-primary/10 text-primary flex size-12 items-center justify-center rounded-full">
        <Lock className="size-5" />
      </span>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{def.label}</h2>
        <p className="text-muted-foreground text-sm">{def.pitch[segmentOf(workspace.industry)]}</p>
      </div>
      {plan ? (
        <Button asChild>
          <Link href={`/plan?feature=${feature}`}>
            Unlock with {PLANS[plan].name} · ₹{PLANS[plan].priceInr.toLocaleString("en-IN")}/mo
          </Link>
        </Button>
      ) : (
        <p className="text-muted-foreground text-sm">Not available for this type of business.</p>
      )}
    </Card>
  );
}
