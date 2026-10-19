import type { ReactNode } from "react";
import { FeatureGate } from "@/components/shared/feature-gate";
import { requireWorkspace } from "@/lib/auth/session";

/** Plan gate for /appointments (see src/lib/plans.ts). */
export default async function Layout({ children }: { children: ReactNode }) {
  const { workspace } = await requireWorkspace();
  return (
    <FeatureGate workspace={workspace!} feature="appointments">
      {children}
    </FeatureGate>
  );
}
